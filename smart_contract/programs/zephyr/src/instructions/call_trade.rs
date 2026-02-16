// smart_contract/prpgrams/zephyr/src/instructions/call_trade.rs

use anchor_lang::prelude::*;
use crate::state::master_vault::{ MasterExecutionVault };
use crate::state::config::Config;
use crate::state::position_types::{ PositionData, PositionState, TradeType};
use crate::errors::VaultError;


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
    pub min_amount_out: u64,  // Minimum amount to receive (slippage protection)

    
    pub oracle_price: u64,  // oracle price for position tracking
    pub trade_type: TradeType,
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

    // Fields for position tracking
    /// Position ID (for copiers to track which position to mirror)
    pub position_id: u64,

    /// Trade type classification
    pub trade_type: TradeType,

    /// Execution price (oracle price at trade time)
    pub price: u64,

    /// New position state after trade
    pub position_state: PositionState,

    // Entry price for the position
    pub entry_price: u64,

    /// Current position size after trade
    pub position_size: u64,

    /// Realized profit from this trade (0 for buys)
    pub realized_profit: i64,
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

/// Event emitted when position state changes
#[event]
pub struct PositionStateChangedEvent {
    pub vault: Pubkey,
    pub position_id: u64,
    pub asset_mint: Pubkey,
    pub old_state: PositionState,
    pub new_state: PositionState,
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
    let master_key: Pubkey = ctx.accounts.master.key();
    let master_vault_bump: u8 = ctx.accounts.master_vault.bump; // Get bump before mutable borrow
    let master_vault: &mut Account<'_, MasterExecutionVault> = &mut ctx.accounts.master_vault;
    let config: &Account<'_, Config> = &ctx.accounts.config;
    let clock: Clock = Clock::get()?;

    // 1. Validate trade params
    require_gt!(trade_params.amount_in, 0, VaultError::InvalidTradeAmount);
    require_gt!(trade_params.min_amount_out, 0, VaultError::InvalidTradeAmount);
    require_neq!(trade_params.token_in, trade_params.token_out, VaultError::InvalidTokenPair);
    require_gte!(
        config.max_success_fee_bps, master_vault.success_fee_percent,
        VaultError::InvalidFeeConfig
    );
    require_gte!(
        config.max_volume_fee_bps, master_vault.volume_fee_percent,
        VaultError::InvalidFeeConfig
    );

    // TODO: Implement actual Jupiter swap in Milestone 2
    // For now, just update stats and emit event
    // this will be implemented in the next phase with full jupiter integration

    // 2. Position Management
    let old_state: PositionState = master_vault.current_position.state;

    match trade_params.trade_type {
        TradeType::Buy => {
            execute_buy(
                master_vault,
                trade_params.amount_in,
                trade_params.oracle_price,
                clock.unix_timestamp
            )?;
        }
        TradeType::Sell => {
            execute_sell(
                master_vault,
                trade_params.amount_in,
                trade_params.oracle_price
            )?;
        }
        TradeType::PartialSell => {
            execute_partial_sell(
                master_vault,
                trade_params.amount_in,
                trade_params.oracle_price
            )?;
        }
    }
     
    master_vault.current_position.last_updated = clock.unix_timestamp;

    // Emit position state change event if state changed
    let new_state: PositionState = master_vault.current_position.state;

    if old_state != new_state {
        emit!(PositionStateChangedEvent {
            vault: master_vault.key(),
            position_id: master_vault.current_position.position_id,
            asset_mint: trade_params.token_in, // or token_out depending on trade type
            old_state,
            new_state,
            timestamp: clock.unix_timestamp,
        });
    }
        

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

    // 3. Calculate fees (existing logic)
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
    // 4. Collect Fees
    // ==========================================
    
    // Transfer platform fee to FeeConfig.fee_wallet
    if platform_fee > 0 {
        let master_vault_seeds = &[
            b"master_vault",
            master_key.as_ref(),
            &[master_vault_bump], // Use the pre-extracted bump
        ];
        let signer_seeds: &[&[&[u8]]; 1] = &[&master_vault_seeds[..]];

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

    master_vault.total_trades = master_vault.total_trades
        .checked_add(1)
        .ok_or(VaultError::MathOverflow)?;

    master_vault.total_volume = master_vault.total_volume
        .checked_add(trade_volume)
        .ok_or(VaultError::MathOverflow)?;

    master_vault.total_fees_earned = master_vault.total_fees_earned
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

        position_id: master_vault.current_position.position_id,
        trade_type: trade_params.trade_type,
        price: trade_params.oracle_price,
        position_state: master_vault.current_position.state,
        entry_price: master_vault.current_position.entry_price,
        position_size: master_vault.current_position.size,
        realized_profit: master_vault.current_position.realized_profit,
    });

    // Emit fee collection event (for transparency)
    emit!(FeeCollectedEvent {
        master_vault: master_vault.key(),
        trade_signature: "SIMULATED_TRADE".to_string(), // will be real signature in week 6
        total_fee: volume_fee,
        platform_fee,
        trader_fee,
        platform_wallet: config.fee_wallet,
        timestamp: clock.unix_timestamp,
    });

    msg!("✅ Trade executed with position tracking!");
    msg!("  Position ID: {}", master_vault.current_position.position_id);
    msg!("  Position State: {:?}", master_vault.current_position.state);
    msg!("  Entry Price: {}", master_vault.current_position.entry_price);
    msg!("  Position Size: {}", master_vault.current_position.size);

    Ok(())

}

// Position management functions

fn execute_buy (
    vault: &mut MasterExecutionVault,
    amount: u64,
    price: u64,
    timestamp: i64,
) -> Result<()> {
    match vault.current_position.state {
        PositionState::Closed => {
            // Opening a new position
            vault.position_counter += 1;
            vault.current_position = PositionData::new(
                vault.position_counter,
                price,
                amount,
                timestamp
            );
            msg!("New Position #{} opened", vault.position_counter);
        }
        PositionState::Open | PositionState::PartialClosed => {
            // Adding to existing position
            vault.current_position.update_weighted_entry_price(amount, price);
            vault.current_position.state = PositionState::Open;
            msg!("📈 Position increased. New weighted entry: {}", vault.current_position.entry_price);
        }
    }
    Ok(())
}

fn execute_sell(
    vault: &mut MasterExecutionVault,
    _amount: u64,
    price: u64,
) -> Result<()> {
    require!(
        vault.current_position.state != PositionState::Closed,
        VaultError::TradeFromWalletNotAllowed // Using existing error
    );

    let pnl: i64 = calculate_pnl(
        vault.current_position.entry_price,
        price,
        vault.current_position.size,
    );

    vault.current_position.reduce_size(vault.current_position.size, pnl);
    vault.total_realized_profit = vault.total_realized_profit
        .checked_add(pnl)
        .ok_or(VaultError::MathOverflow)?;

    if vault.total_realized_profit > (vault.high_water_mark as i64) {
        vault.high_water_mark = vault.total_realized_profit as u64;
    }

    msg!("📉 Position partially closed. Remaining: {}. P&L: {}", vault.current_position.size, pnl);

    Ok(())
        
}

fn execute_partial_sell(
    vault: &mut MasterExecutionVault,
    amount: u64,
    price: u64,
) -> Result<()> {
    require!(
        vault.current_position.state != PositionState::Closed,
        VaultError::TradeFromWalletNotAllowed
    );
    require_gt!(
        vault.current_position.size, amount,
        VaultError::InvalidTradeAmount
    );

    let pnl: i64 = calculate_pnl(
        vault.current_position.entry_price,
        price,
        amount
    );

    vault.current_position.reduce_size(amount, pnl);
    vault.total_realized_profit = vault.total_realized_profit
        .checked_add(pnl)
        .ok_or(VaultError::MathOverflow)?;

    if vault.total_realized_profit > (vault.high_water_mark as i64) {
        vault.high_water_mark = vault.total_realized_profit as u64;
    }

    msg!("📉 Position partially closed. Remaining: {}. P&L: {}", vault.current_position.size, pnl);
    Ok(())

}

/// Calculate volume fee from trade amount
/// Formula: trade_amount * volume_fee_bps / 1000
fn calculate_volume_fee(trade_amout: u64, volume_fee_bps: u16) -> Result<u64> {
    let fee: u64 = (trade_amout as u128)
        .checked_mul(volume_fee_bps as u128)
        .and_then(|val: u128| -> Option<u128> { val.checked_div(10000) })
        .and_then(|val: u128| -> Option<u64> { u64::try_from(val).ok() })
        .ok_or(VaultError::MathOverflow)?;

    Ok(fee)
}

fn calculate_pnl(entry_price: u64, exit_price: u64, size: u64) -> i64 {
    let entry_value = (entry_price as i128) * (size as i128);
    let exit_value = (exit_price as i128) * (size as i128);
    let pnl = exit_value - entry_value;
    (pnl / 1_000_000) as i64 // Scale down by precision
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
