use crate::errors::VaultError;
use crate::state::config::Config;
use crate::state::master_vault::MasterExecutionVault;
use crate::state::risk_config::RiskConfig;
use anchor_lang::prelude::*;
use anchor_lang::system_program;

#[derive(Accounts)]
pub struct ConfigureMasterStopLoss<'info> {
    #[account(
        mut,
        constraint = config.trusted_executor != Pubkey::default()
            @ VaultError::UnauthorizedExecutor,
        constraint = executor.key() == config.trusted_executor
            @ VaultError::UnauthorizedExecutor,
    )]
    pub executor: Signer<'info>,

    /// CHECK: manually handled (realloc + deserialization for legacy accounts)
    #[account(mut)]
    pub master_vault: UncheckedAccount<'info>,

    /// CHECK: seeds derivation validates this is the correct master wallet
    pub master_wallet: UncheckedAccount<'info>,

    /// Payer for the realloc rent increase (any wallet with SOL).
    #[account(mut)]
    pub rent_payer: Signer<'info>,

    pub config: Account<'info, Config>,
    pub risk_config: Account<'info, RiskConfig>,
    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<ConfigureMasterStopLoss>,
    stop_loss_trigger_bps: u16,
    stop_loss_sell_bps: u16,
) -> Result<()> {
    let risk_config = &ctx.accounts.risk_config;
    let vault_info = ctx.accounts.master_vault.to_account_info();
    let vault_key = vault_info.key();
    let master_wallet_key = ctx.accounts.master_wallet.key();
    let program_id = ctx.program_id;

    // 1. Validate the PDA
    let (expected_pda, _bump) =
        Pubkey::find_program_address(&[b"master_vault", master_wallet_key.as_ref()], program_id);
    require_keys_eq!(vault_key, expected_pda, VaultError::InvalidVaultState);

    // 2. Verify account is owned by this program
    require_keys_eq!(
        *vault_info.owner,
        *program_id,
        VaultError::InvalidVaultState
    );

    // 3. Validate params against protocol caps
    if stop_loss_sell_bps > 0 {
        require!(
            stop_loss_sell_bps <= risk_config.max_stop_loss_bps_cap,
            VaultError::RiskParamExceedsCap
        );
    }

    if stop_loss_trigger_bps > 0 {
        require!(
            stop_loss_sell_bps <= risk_config.max_stop_loss_bps_cap,
            VaultError::RiskParamExceedsCap
        );
        require!(
            stop_loss_sell_bps > 0 && stop_loss_sell_bps <= 10_000,
            VaultError::InvalidTakeProfitParameters
        );
    }

    // 4. Realloc to the new size (legacy accounts were smaller)
    let target_size = 8 + MasterExecutionVault::INIT_SPACE;
    let current_size = vault_info.data_len();

    if current_size < target_size {
        let rent = Rent::get()?;
        let old_min = rent.minimum_balance(current_size);
        let new_min = rent.minimum_balance(target_size);

        if new_min > old_min {
            system_program::transfer(
                CpiContext::new(
                    ctx.accounts.system_program.to_account_info(),
                    system_program::Transfer {
                        from: ctx.accounts.rent_payer.to_account_info(),
                        to: vault_info.clone(),
                    },
                ),
                new_min - old_min,
            )?;
        }

        vault_info.resize(target_size)?;
    }

    // 5. Deserialize existing data, modify, serialize back
    let mut data = vault_info.try_borrow_mut_data()?;

    // Check discriminator
    let disc = &data[..8];
    require!(
        disc == MasterExecutionVault::DISCRIMINATOR,
        VaultError::InvalidVaultState
    );

    // Zero any new bytes (from realloc) so borsh doesn't read garbage
    if current_size < target_size {
        data[current_size..target_size].fill(0);
    }

    // Deserialize the full struct (now the data buffer is the correct size)
    let mut vault = MasterExecutionVault::try_deserialize(&mut &data[..])?;

    // Check paused
    require!(!vault.is_paused, VaultError::MasterVaultPaused);

    // Set stop-loss fields
    vault.stop_loss_trigger_bps = stop_loss_trigger_bps;
    vault.stop_loss_sell_bps = stop_loss_sell_bps;
    vault.stop_loss_triggered = false;

    // Serialize back to the account data
    let mut cursor = std::io::Cursor::new(&mut data[..]);
    vault.try_serialize(&mut cursor)?;

    msg!(
        "Master vault stop-loss configured: trigger={} bps, sell={} bps",
        stop_loss_trigger_bps,
        stop_loss_sell_bps,
    );

    Ok(())
}
