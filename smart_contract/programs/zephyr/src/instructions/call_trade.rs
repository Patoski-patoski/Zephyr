// smart_contract/prpgrams/zephyr/src/instructions/call_trade.rs

use anchor_lang::prelude::*;
use crate::state::master_vault::{ MasterExecutionVault };
use crate::errors::VaultError;
use crate::state::config::Config;

/// Master trader calls a trade through their Master Execution Vault
/// This is the ONLY way to execute trades that copiers will mirror
#[derive(Accounts)]
pub struct CallTrade<'info> {
    /// The master trader (must sign to authorize trade)
    #[account(mut)]
    pub master: Signer<'info>,

    /// 1. THE GLOBAL CONFIG (Singleton)
    /// We use b"config" to find the ONE global settings file.
    #[account(
        seeds = [Config::SEED],
        bump = config.bump,
    )]  

    pub config: Account<'info, Config>,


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
        // GLOBAL CIRCUIT BREAKER: Fails here if the whole vault is paused
        constraint = !master_vault.is_paused @ VaultError::MasterVaultPaused
    )]

    pub master_vault: Account<'info, MasterExecutionVault>,

    /// Platform fee wallet (where platform fees go)
    /// CHECK: This is read from Config, so we just verifies it matches
    #[account(
        mut,
        constraint = platform_fee_wallet.key() == config.fee_wallet @ VaultError::InvalidFeeConfig
    )]
    pub platform_fee_wallet: SystemAccount<'info>,

    /// System program for fee transfers
    pub system_program: Program<'info, System>,

    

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

/// Event emitted when fees are collected
#[event]
pub struct FeeCollectedEvent {
    pub master_vault: Pubkey,
    pub trade_signature: String, /// Will be populated in M2 week 6 with real trade
    pub total_fee: u64,
    pub platform_fee: u64,
    pub trader_fee: u64,
    pub platform_wallet: Pubkey,
    pub timestamp: i64,
}

/// Handle for call_trade instruction
/// 
/// Flow:
/// 1. Master wallet signs trade intent
/// 2. Validate master owns the vault
/// 3. Master Execution Vault executes trade via CPI (Jupiter) + Week 6
/// 4. Emit event that copiers will listen to
/// 5. Update vault stats
pub fn handler(
    ctx: Context<CallTrade>,
    trade_params: TradeParams,
) -> Result<()> {
    // Extract master_key and master_vault_bump before the mutable borrow of master_vault
    let master_key = ctx.accounts.master.key();
    let master_vault_bump = ctx.accounts.master_vault.bump; // Get bump before mutable borrow

    let master_vault: &mut Account<'_, MasterExecutionVault> = &mut ctx.accounts.master_vault;
    let config: &Account<'_, Config> = &ctx.accounts.config;
    let clock: Clock = Clock::get()?;

    // 1. Validate trade params
    require_gt!(trade_params.amount_in, 0, VaultError::InvalidTradeAmount);
    require_gt!(trade_params.min_amount_out, 0, VaultError::InvalidTradeAmount);
    require_neq!(trade_params.token_in, trade_params.token_out, VaultError::InvalidTokenPair);

    // TODO: Implement actual Jupiter swap in Milestone 2
    // For now, just update stats and emit event
    // this will be implemented in the next phase with full jupiter integration

    // 2. Update master vault stats

    require!(
        master_vault.success_fee_percent <= config.max_success_fee_bps,
        VaultError::InvalidFeeConfig
    );

    
    require!(
        master_vault.volume_fee_percent <= config.max_volume_fee_bps,
        VaultError::InvalidFeeConfig
    );

    // ==========================================
    // 3. TODO (Week 6): Execute Jupiter swap via CPI
    // ==========================================
    // For now, we simulate a successful trade
    // In Week 6, this will be replaced with actual Jupiter integration
    
    msg!("📊 Trade Parameters:");
    msg!("  Token In: {}", trade_params.token_in);
    msg!("  Token Out: {}", trade_params.token_out);
    msg!("  Amount In: {}", trade_params.amount_in);
    msg!("  Min Amount Out: {}", trade_params.min_amount_out);

    // ==========================================
    // 4. Calculate Fees (Volume-based for now)
    // ==========================================
    // NOTE: In Week 6, we'll also add success fees based on profit

    let trade_volume = trade_params.amount_in;

    // Calculate volume fee (e.g 0.5% of trade volume)
    let volume_fee: u64 = calculate_volume_fee(trade_volume, master_vault.volume_fee_percent)?;

    // Split fee between platform and trader based on Config
    let platform_fee = config.calculate_platform_fee(volume_fee)?;
    let trader_fee = config.calculate_trader_fee(volume_fee)?;

    msg!("💰 Fee Calculation:");
    msg!("  Trade Volume: {} lamports", trade_volume);
    msg!("  Total Volume Fee: {} lamports", volume_fee);
    msg!("  Platform Share ({}%): {} lamports", 
        config.platform_fee_bps as f64 / 100.0,
        platform_fee
    );
    msg!("  Trader Share ({}%): {} lamports", 
        config.trader_fee_bps as f64 / 100.0,
        trader_fee
    );


    // ==========================================
    // 5. Collect Fees
    // ==========================================
    
    // Transfer platform fee to FeeConfig.fee_wallet
    if platform_fee > 0 {
        let master_vault_seeds = &[
            b"master_vault",
            master_key.as_ref(),
            &[master_vault_bump], // Use the pre-extracted bump
        ];
        let signer_seeds = &[&master_vault_seeds[..]];

        msg!("Master vault lamports before transfer: {}", master_vault.to_account_info().lamports());

        anchor_lang::system_program::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.system_program.to_account_info(),
                anchor_lang::system_program::Transfer {
                    from: ctx.accounts.master.to_account_info(),
                    to: ctx.accounts.platform_fee_wallet.to_account_info(),
                },
                signer_seeds,
            ),
            platform_fee,
        )?;
        msg!("✅ Platform fee transferred: {} lamports", platform_fee);
    }

    // Trader fee stays in master vault (will be claimed later)
    // In M3, we'll add a claim_fees instruction for masters
    
    // ==========================================
    // 6. Update vault stats
    // ==========================================

    master_vault.total_trades = master_vault
        .total_trades
        .checked_add(1)
        .ok_or(VaultError::MathOverflow)?;

    master_vault.total_volume = master_vault
        .total_volume
        .checked_add(trade_volume)
        .ok_or(VaultError::MathOverflow)?;

    master_vault.total_fees_earned = master_vault
        .total_fees_earned
        .checked_add(trader_fee) // track fee earned by master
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

    // Emit fee collection event (for transparency)
    emit!(FeeCollectedEvent {
        master_vault: master_vault.key(),
        trade_signature: "SIMULATED_TRADE".to_string(), // will be real signature in week 6
        total_fee: volume_fee,
        platform_fee,
        trader_fee,
        platform_wallet: config.fee_wallet,
        timestamp: clock.unix_timestamp
    });

    msg!("✅ Trade executed successfully!");
    msg!("  Master Vault: {}", master_vault.key());
    msg!("  Total Trades: {}", master_vault.total_trades);
    msg!("  Total Volume: {}", master_vault.total_volume);
    msg!("  Total Fees Earned: {}", master_vault.total_fees_earned);

    Ok(())

}

/// Calculate volume fee from trade amount
/// Formula: trade_amount * volume_fee_bps / 1000
fn calculate_volume_fee(trade_amout: u64, volume_fee_bps: u16) -> Result<u64> {
    let fee: u64 = (trade_amout as u128)
        .checked_mul(volume_fee_bps as u128)
        .and_then(|val| val.checked_div(10000))
        .and_then(|val| u64::try_from(val).ok())
        .ok_or(VaultError::MathOverflow)?;

    Ok(fee)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_volume_fee_calculation() {
        // 1 SOL trade with 0.5% fee (50 bps)
        let trade_amount: u64 = 1_000_000_000; // 1 SOL
        let fee_fbs: u16 = 50; // 0.5%;

        let fee: u64 = calculate_volume_fee(trade_amount, fee_fbs).unwrap();

        assert_eq!(fee, 5_000_000); // 0.005 SOL = 5M lamports
    }

    #[test]
    fn test_volume_fee_edge_cases() {
        // Zero trade
        assert_eq!(calculate_volume_fee(0, 50).unwrap(), 0);

        // Zero fee
        assert_eq!(calculate_volume_fee(1_000_000, 0).unwrap(), 0);

        // Small trade
        assert_eq!(calculate_volume_fee(1000, 50).unwrap(), 0); // ROunds down

        // Large trade (100 SOL)
        let large_trade: u64 = 100_000_000_000;
        assert_eq!(calculate_volume_fee(large_trade, 50).unwrap(), 500_000_000);

    }
}
