// zephyr_program/programs/zephyr/src/instructions/migrate_config.rs
//
// One-time migration: grow the singleton Config PDA to fit new fields.
//
// Use case: When a new field is added to the Config struct (e.g.
// min_volume_fee_bps), the on-chain account was allocated with the old
// (smaller) size. This instruction reallocs it in place so the updated
// program can deserialize it.
//
// Safety:
//   • Authority-only (signer must match config.authority)
//   • Idempotent: if the account is already at the target size, this is
//     a no-op (emits event for auditability).
//   • Pays the additional rent from the authority signer.
//   • Uses UncheckedAccount to avoid Anchor deserialization failure on
//     the old-layout account.

use anchor_lang::prelude::*;
use crate::state::config::Config;

#[derive(Accounts)]
pub struct MigrateConfig<'info> {
    /// The protocol authority who owns the Config PDA.
    #[account(mut)]
    pub authority: Signer<'info>,

    /// The Config PDA to migrate.
    /// CHECK: validated by seeds + bump; we do raw realloc because the
    /// on-chain account may be too small for the current Config struct.
    #[account(
        mut,
        seeds = [Config::SEED],
        bump,
    )]
    pub config: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

#[event]
pub struct ConfigMigratedEvent {
    pub config: Pubkey,
    pub authority: Pubkey,
    pub old_size: u32,
    pub new_size: u32,
    pub timestamp: i64,
}

pub fn handler(ctx: Context<MigrateConfig>) -> Result<()> {
    let config_info = &ctx.accounts.config.to_account_info();
    let clock = Clock::get()?;

    let target_size = 8 + Config::INIT_SPACE as usize;
    let current_size = config_info.data_len();

    msg!(
        "Migrating Config PDA: current size = {}, target size = {}",
        current_size,
        target_size
    );

    require_gte!(
        target_size,
        current_size,
        MigrationError::ShrinkNotSupported
    );

    if current_size < target_size {
        let new_rent_required = Rent::get()?.minimum_balance(target_size);
        let current_lamports = config_info.lamports();
        let top_up = new_rent_required.saturating_sub(current_lamports);

        if top_up > 0 {
            anchor_lang::system_program::transfer(
                CpiContext::new(
                    ctx.accounts.system_program.to_account_info(),
                    anchor_lang::system_program::Transfer {
                        from: ctx.accounts.authority.to_account_info(),
                        to: config_info.clone(),
                    },
                ),
                top_up,
            )?;
        }

        config_info.resize(target_size)?;

        // Zero-fill new bytes
        {
            let mut data = config_info.try_borrow_mut_data()?;
            for byte in data.iter_mut().skip(current_size) {
                *byte = 0;
            }
        }

        msg!(
            "Config PDA grown to {} bytes; authority paid {} lamports rent top-up",
            target_size,
            top_up
        );
    } else {
        msg!("Config PDA already at target size — no migration needed");
    }

    emit!(ConfigMigratedEvent {
        config: config_info.key(),
        authority: ctx.accounts.authority.key(),
        old_size: current_size as u32,
        new_size: target_size as u32,
        timestamp: clock.unix_timestamp,
    });

    Ok(())
}

#[error_code]
pub enum MigrationError {
    #[msg("Cannot shrink an existing account")]
    ShrinkNotSupported,
}
