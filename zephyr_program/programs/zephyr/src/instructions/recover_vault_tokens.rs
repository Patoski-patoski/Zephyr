// zephyr_program/programs/zephyr/src/instructions/recover_vault_tokens.rs
//
// One-time (or repeated) recovery: sweep SPL tokens from a master vault's
// token accounts back to the master's personal wallet ATAs.
//
// Use case: a master has stranded tokens in their vault (e.g. from before
// the multi-position migration, or from positions that were manually
// closed off-protocol). The protocol's normal SELL instruction can't help
// here because it requires an open on-chain position; this instruction
// bypasses that and just transfers whatever's in the vault's ATAs.
//
// Safety:
//   * Master-only (signer must own the vault)
//   * Iterates a caller-provided list of mints and transfers the full
//     balance from the vault ATA to the master's ATA.
//   * Skips mints with zero balance (no-op).
//   * Idempotent: re-running with the same mint list is safe.
//
// Accounts pattern: the script caller provides the vault ATAs and the
// master ATAs in `remaining_accounts` (in the order matching `mints`).
// This avoids the Anchor init_if_needed limitation and keeps the
// instruction simple.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, CloseAccount, Token, TokenAccount, Transfer};

#[derive(Accounts)]
pub struct RecoverVaultTokens<'info> {
    /// The master trader who owns the vault
    #[account(mut)]
    pub master: Signer<'info>,

    /// The Master Execution Vault PDA - authority for the token accounts
    /// CHECK: verified by seeds + bump + manual re-deserialization in the
    /// handler. We can't use `AccountLoader` here because the on-chain
    /// layout may be the pre-migration (1-slot) size, which would fail
    /// the deserialization check.
    #[account(
        mut,
        seeds = [b"master_vault", master.key().as_ref()],
        bump,
    )]
    pub master_vault: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,
}

#[event]
pub struct VaultTokensRecoveredEvent {
    pub master_vault: Pubkey,
    pub master: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub timestamp: i64,
}

pub fn handler<'info>(
    ctx: Context<'_, '_, '_, 'info, RecoverVaultTokens<'info>>,
    mints: Vec<Pubkey>,
) -> Result<()> {
    let master_key = ctx.accounts.master.key();
    let master_vault_key = ctx.accounts.master_vault.key();

    // Derive expected PDA and bump
    let (expected_pda, expected_bump) =
        Pubkey::find_program_address(&[b"master_vault", master_key.as_ref()], ctx.program_id);
    require!(
        master_vault_key == expected_pda,
        RecoveryError::InvalidVaultPda
    );

    let bump_arr = [expected_bump];
    let vault_seeds: &[&[u8]] = &[b"master_vault", master_key.as_ref(), bump_arr.as_slice()];
    let signer_seeds: &[&[&[u8]]] = &[vault_seeds];

    let clock = Clock::get()?;

    // Each mint requires TWO remaining accounts (in order):
    //   2i     = vault's ATA for mint[i]
    //   2i + 1 = master's ATA for mint[i] (must be pre-created)
    require_eq!(
        ctx.remaining_accounts.len(),
        mints.len() * 2,
        RecoveryError::InvalidRemainingAccounts
    );

    for (i, mint) in mints.iter().enumerate() {
        // Clone the remaining_accounts entries up-front so we can drop the
        // borrow of `ctx.remaining_accounts` before touching `ctx.accounts`.
        let vault_ata: AccountInfo<'info> = ctx.remaining_accounts[i * 2].clone();
        let master_ata: AccountInfo<'info> = ctx.remaining_accounts[i * 2 + 1].clone();

        // Verify the accounts are ATAs owned by the right parties
        let expected_vault_ata =
            anchor_spl::associated_token::get_associated_token_address(&master_vault_key, mint);
        let expected_master_ata =
            anchor_spl::associated_token::get_associated_token_address(&master_key, mint);
        require!(
            vault_ata.key() == expected_vault_ata,
            RecoveryError::InvalidVaultAta
        );
        require!(
            master_ata.key() == expected_master_ata,
            RecoveryError::InvalidMasterAta
        );

        // Read the vault ATA balance
        let amount = {
            let data = vault_ata.try_borrow_data()?;
            if data.len() < TokenAccount::LEN {
                msg!("Mint {}: vault ATA empty or missing, skipping", mint);
                continue;
            }
            let token_account = TokenAccount::try_deserialize(&mut &data[..])?;
            token_account.amount
        };

        if amount == 0 {
            msg!("Mint {}: zero balance, skipping", mint);
            continue;
        }

        // Hand the sweep off to a helper so the AccountInfo lifetimes from
        // `ctx.accounts` and `ctx.remaining_accounts` are unified under a
        // single helper-level `'info`. Storing the mixed-source
        // AccountInfos as locals in this handler trips the borrow checker
        // because UncheckedAccount and AccountInfo are invariant.
        recover_sweep(
            vault_ata,
            master_ata,
            ctx.accounts.master_vault.to_account_info(),
            ctx.accounts.master.to_account_info(),
            ctx.accounts.token_program.to_account_info(),
            signer_seeds,
            amount,
        )?;

        emit!(VaultTokensRecoveredEvent {
            master_vault: master_vault_key,
            master: master_key,
            mint: *mint,
            amount,
            timestamp: clock.unix_timestamp,
        });

        msg!(
            "Recovered {} raw units of mint {} from vault to master",
            amount,
            mint
        );
    }

    Ok(())
}

fn recover_sweep<'info>(
    vault_ata: AccountInfo<'info>,
    master_ata: AccountInfo<'info>,
    master_vault: AccountInfo<'info>,
    master: AccountInfo<'info>,
    token_program: AccountInfo<'info>,
    signer_seeds: &[&[&[u8]]],
    amount: u64,
) -> Result<()> {
    token::transfer(
        CpiContext::new_with_signer(
            token_program.clone(),
            Transfer {
                from: vault_ata.clone(),
                to: master_ata.clone(),
                authority: master_vault.clone(),
            },
            signer_seeds,
        ),
        amount,
    )?;

    token::close_account(CpiContext::new_with_signer(
        token_program,
        CloseAccount {
            account: vault_ata,
            destination: master,
            authority: master_vault,
        },
        signer_seeds,
    ))?;

    Ok(())
}

#[error_code]
pub enum RecoveryError {
    #[msg("Vault PDA does not match expected derivation for this master")]
    InvalidVaultPda,
    #[msg("Invalid remaining accounts: each mint requires 2 accounts (vault ATA + master ATA)")]
    InvalidRemainingAccounts,
    #[msg("Vault ATA in remaining_accounts is not the correct associated token address")]
    InvalidVaultAta,
    #[msg("Master ATA in remaining_accounts is not the correct associated token address")]
    InvalidMasterAta,
}
