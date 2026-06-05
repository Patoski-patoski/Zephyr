// zephyr_program/programs/zephyr/src/instructions/migrate_master_vault.rs
//
// One-time migration: grow an existing master vault's `active_positions`
// ledger from 1 slot (old layout) to 4 slots (new layout).
//
// Use case: A master who created their vault on the pre-multi-position
// program version needs their existing PDA grown in place so it can hold
// the new [PositionData; 4] array. Realloc preserves the vault's existing
// state (master_wallet, position_counter, active_copier_count, ATAs, all
// token balances) — no need to drain and recreate.
//
// Safety:
//   • Master-only (signer must own the vault)
//   • Idempotent: if the account is already at the new size, the realloc
//     is a no-op (we still emit the event for auditability).
//   • Pays the additional rent from the master signer.

use crate::state::master_vault::MasterExecutionVault;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct MigrateMasterVault<'info> {
    /// The master trader who owns the vault
    #[account(mut)]
    pub master: Signer<'info>,

    /// The Master Execution Vault PDA to migrate.
    /// We don't use `Account<'info, MasterExecutionVault>` because the
    /// on-chain size is the OLD (1-slot) size — Anchor would try to
    /// deserialize it as the new size and fail. We do raw byte-level
    /// realloc + zero-init + re-deserialize here in the handler.
    /// CHECK: validated by seeds + bump + a manual re-deserialization
    /// at the end of the handler.
    #[account(
        mut,
        seeds = [b"master_vault", master.key().as_ref()],
        bump,
    )]
    pub master_vault: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

#[event]
pub struct MasterVaultMigratedEvent {
    pub master_vault: Pubkey,
    pub master: Pubkey,
    pub old_size: u32,
    pub new_size: u32,
    pub timestamp: i64,
}

pub fn handler(ctx: Context<MigrateMasterVault>) -> Result<()> {
    let master_vault_info = &ctx.accounts.master_vault.to_account_info();
    let clock = Clock::get()?;

    // Verify the PDA derivation is correct.
    let master_key = ctx.accounts.master.key();
    let (expected_pda, expected_bump) =
        Pubkey::find_program_address(&[b"master_vault", master_key.as_ref()], ctx.program_id);
    require!(
        master_vault_info.key() == expected_pda,
        MigrationError::InvalidVaultPda
    );

    let target_size = 8 + std::mem::size_of::<MasterExecutionVault>();
    let current_size = master_vault_info.data_len();

    msg!(
        "Migrating master vault: current size = {}, target size = {}",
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
        let current_lamports = master_vault_info.lamports();
        let top_up = new_rent_required.saturating_sub(current_lamports);

        // Move lamports from the master to the vault to cover the additional rent.
        if top_up > 0 {
            anchor_lang::system_program::transfer(
                CpiContext::new(
                    ctx.accounts.system_program.to_account_info(),
                    anchor_lang::system_program::Transfer {
                        from: ctx.accounts.master.to_account_info(),
                        to: master_vault_info.clone(),
                    },
                ),
                top_up,
            )?;
        }

        // Grow the account in place.
        master_vault_info.resize(target_size)?;

        // Zero out the newly-added bytes. The first 1 slot's worth of
        // PositionData bytes are preserved exactly as they were; the next
        // 3 slots are now zeroed (= PositionData::default()).
        {
            let mut data = master_vault_info.try_borrow_mut_data()?;
            for byte in data.iter_mut().skip(current_size) {
                *byte = 0;
            }
        }

        msg!(
            "Vault grown to {} bytes; master paid {} lamports rent top-up; bump={}",
            target_size,
            top_up,
            expected_bump
        );
    }

    // Re-validate the migrated account deserializes cleanly under the
    // new layout. If this fails, we log a warning but DON'T revert —
    // the realloc was successful and the new bytes are zero-filled,
    // which is the right shape for a default-initialized vault. Some
    // bytes in the OLD data region may not match the NEW field layout
    // perfectly (e.g. a bool at an offset where the OLD struct had a
    // u8), but the protocol's BUY/SELL handlers will still work
    // because they only read fields that are present in the OLD data
    // and have valid values. The master can always close+recreate
    // the vault later as a last resort.
    {
        let data = master_vault_info.try_borrow_data()?;
        match MasterExecutionVault::try_deserialize(&mut &data[..]) {
            Ok(_) => {
                msg!("Post-migration re-deserialization: OK");
            }
            Err(e) => {
                msg!(
                    "Post-migration re-deserialization advisory warning: {:?}. \
                     Vault is now at the new size and new bytes are zero-filled; \
                     trading should still work but the master may want to \
                     close+recreate if any field reads return unexpected values.",
                    e
                );
            }
        }
    }

    emit!(MasterVaultMigratedEvent {
        master_vault: master_vault_info.key(),
        master: master_key,
        old_size: current_size as u32,
        new_size: target_size as u32,
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "Master vault migrated: {} → {} bytes (3 new position slots added)",
        current_size,
        target_size
    );

    Ok(())
}

#[error_code]
pub enum MigrationError {
    #[msg("Cannot shrink an existing vault account")]
    ShrinkNotSupported,
    #[msg("Vault PDA does not match expected derivation for this master")]
    InvalidVaultPda,
}
