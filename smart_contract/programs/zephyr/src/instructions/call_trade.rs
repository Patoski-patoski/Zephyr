// smart_contract/prpgrams/zephyr/src/instructions/call_trade.rs

use anchor_lang::prelude::*;
use crate::state::master_vault::{ MasterExecutionVault };
use crate::errors::VaultError;

/// Master trader calls a trade through their Master Execution Vault
/// This is the ONLY way to execute trades that copiers will mirror
#[derive(Accounts)]
pub struct CallTrade<'info> {
    /// The master trader (must sign to authorize trade)
    #[account(mut)]
    pub master: Signer<'info>,

    /// 1. THE GLOBAL RULES (Singleton)
    /// We use b"config" to find the ONE global settings file.
    #[account(
        seeds = [crate::state::Config::SEED],
        bump = config.bump,
    )]  

    pub config: Account<'info, crate::state::Config>,

    /// 2. THE USER'S DESK (Unique)
    /// We use the master's key to find THEIR specific vault.
    /// The Master Execution Vault that will execute the trade
    #[account(
        mut,
        seeds = [
            b"master_vault",
            master.key().as_ref(),
        ],
        bump = master_vault.bump,
        constraint = master_vault.master_wallet == master.key() @ VaultError::UnauthorizedMaster,
        // GLOBAL CIRCUIT BREAKER: Fails here if the whoke vault is paused
        constraint = !master_vault.is_paused @ VaultError::MasterVaultPaused
    )]

    pub master_vault: Account<'info, MasterExecutionVault>,

    // Jupiter/swap program accounts will be added here for actual trading
    // for now, this is a placeholder for the trade intent system
}

/// Trade parameters
#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct TradeParams {
    pub token_in: Pubkey,    // Token to sell
    pub token_out: Pubkey,   // Token to buy
    pub amount_in: u64,      // Amount to sell
    pub min_amount_out: u64  // Minimum amount to receive (slippage protection)
}

/// Emitted when a trade is executed on a master vault
#[event]
pub struct TradeExecutedEvent {
    pub master_vault: Pubkey,
    pub master_wallet: Pubkey,
    pub token_in: Pubkey,
    pub token_out: Pubkey,
    pub amount_in: u64,
    pub min_amount_out: u64,
    pub timestamp: i64,
}

/// Handle for call_trade instruction
/// 
/// Flow:
/// 1. Master wallet signs trade intent
/// 2. Validate master owns the vault
/// 3. Master Execution Vault executes trade via CPI (Jupiter)
/// 4. Emit event that copiers will listen to
/// 5. Update vault stats
pub fn handler(
    ctx: Context<CallTrade>,
    trade_params: TradeParams,
) -> Result<()> {
    let master_vault: &mut Account<'_, MasterExecutionVault> = &mut ctx.accounts.master_vault;
    let clock: Clock = Clock::get()?;

    // 1. Validate trade params
    require_gt!(trade_params.amount_in, 0, VaultError::InvalidTradeAmount);
    require_gt!(trade_params.min_amount_out, 0, VaultError::InvalidTradeAmount);
    require_neq!(trade_params.token_in, trade_params.token_out, VaultError::InvalidTokenPair);

    // TODO: Implement actual Jupiter swap in Milestone 2
    // For now, just update stats and emit event
    // this will be implemented in the next phase with full jupiter integration

    // 2. Update master vault stats
    master_vault.total_trades = master_vault
    .total_trades
    .checked_add(1)
    .ok_or(VaultError::MathOverflow)?;

    // 3. 🎯 EMIT EVENT 
    // This event is the pulse of the protocol.
    // The IndexerService.ts will pick this up and trigger the mirror trades.
    emit!(TradeExecutedEvent {
        master_vault: master_vault.key(),
        master_wallet: master_vault.master_wallet,
        token_in: trade_params.token_in,
        token_out: trade_params.token_out,
        amount_in: trade_params.amount_in,
        min_amount_out: trade_params.min_amount_out,
        timestamp: clock.unix_timestamp,
    });

    msg!("Master Trade Executed. Event emitted for indexers.");
    Ok(())
}

