use crate::errors::VaultError;
use crate::state::config::Config;
use crate::state::master_vault::MasterExecutionVault;
use crate::state::risk_config::RiskConfig;
use anchor_lang::prelude::*;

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

    #[account(
        mut,
        realloc = 8 + MasterExecutionVault::INIT_SPACE,
        realloc::payer = executor,
        realloc::zero = true,
        seeds = [b"master_vault", master_wallet.key().as_ref()],
        bump = master_vault.bump,
        constraint = !master_vault.is_paused @ VaultError::MasterVaultPaused,
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,

    /// CHECK: seeds derivation validates this is the correct master wallet
    pub master_wallet: UncheckedAccount<'info>,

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
    let vault = &mut ctx.accounts.master_vault;

    // Validate against protocol caps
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

    vault.stop_loss_trigger_bps = stop_loss_trigger_bps;
    vault.stop_loss_sell_bps = stop_loss_sell_bps;
    vault.stop_loss_triggered = false;

    msg!(
        "Master vault stop-loss configured: trigger={} bps, sell={} bps",
        stop_loss_trigger_bps,
        stop_loss_sell_bps,
    );

    Ok(())
}
