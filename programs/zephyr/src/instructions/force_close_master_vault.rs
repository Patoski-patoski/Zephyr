// zephyr_program/programs/zephyr/src/instructions/force_close_master_vault.rs
//
// Last-resort recovery: force-close a master vault whose data is so corrupted
// that Anchor's `Account<'info, MasterExecutionVault>` wrapper cannot
// deserialize it. This typically happens to vaults that were created on a
// pre-multi-position program version and then realloc'd to the new size by
// `migrate_master_vault` — the OLD data bytes don't align with the NEW
// struct layout at some offset, so every Anchor-based op on the vault
// (BUY, SELL, withdraw, even the normal `close_master_vault`) returns
// `AccountDidNotDeserialize` (3003).
//
// This instruction bypasses deserialization entirely:
//   * Uses `UncheckedAccount` for the vault (no auto-deserialize)
//   * Validates the PDA via the `seeds` constraint + manual re-derivation
//   * Reads only the `master_wallet: Pubkey` field at a known offset
//     (offset 0 of the struct → offset 8 of the account data, after the
//     8-byte Anchor discriminator) and confirms it matches the signer
//   * Closes the account: realloc to 0 → drain lamports → assign owner
//     back to the System Program
//
// After this, the PDA is "fresh" (zero data, zero lamports, System-owned)
// and the master can call `initialize_master_vault` again with the same
// wallet to get a clean vault at the same address.
//
// Safety:
//   * Master-only (signer must own the vault — verified by reading
//     `master_wallet` from the on-chain data and comparing to the signer)
//   * Skips the `active_copier_count == 0` guard from the normal close
//     because the vault is unreadable anyway. Any copiers pointing at
//     this vault are already broken (their own `Account<'info,
//     MasterExecutionVault>` deserializations fail), so closing the
//     vault does not make them worse.

use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct ForceCloseMasterVault<'info> {
    /// The master trader who owns the vault
    #[account(mut)]
    pub master: Signer<'info>,

    /// The Master Execution Vault PDA to force-close.
    /// CHECK: validated by seeds + bump + manual `master_wallet` read
    /// in the handler. We intentionally do NOT use
    /// `Account<'info, MasterExecutionVault>` because the on-chain data
    /// is exactly what the auto-deserializer rejects.
    #[account(
        mut,
        seeds = [b"master_vault", master.key().as_ref()],
        bump,
    )]
    pub master_vault: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

#[event]
pub struct MasterVaultForceClosedEvent {
    pub master_vault: Pubkey,
    pub master: Pubkey,
    pub lamports_reclaimed: u64,
    pub timestamp: i64,
}

pub fn handler(ctx: Context<ForceCloseMasterVault>) -> Result<()> {
    let master_vault_info = &ctx.accounts.master_vault.to_account_info();
    let master_info = &ctx.accounts.master.to_account_info();
    let master_key = ctx.accounts.master.key();
    let clock = Clock::get()?;

    // 1. Verify PDA derivation
    let (expected_pda, _expected_bump) =
        Pubkey::find_program_address(&[b"master_vault", master_key.as_ref()], ctx.program_id);
    require!(
        master_vault_info.key() == expected_pda,
        ForceCloseError::InvalidVaultPda
    );

    // 2. Verify the `master_wallet` field at the known offset.
    //    Struct layout (with #[derive(InitSpace)]):
    //      [0..32]   master_wallet: Pubkey
    //      [32..40]  nav_lamports: u64
    //      ...
    //    Account data layout:
    //      [0..8]    Anchor discriminator
    //      [8..40]   master_wallet: Pubkey  ← we read this
    //      [40..48]  nav_lamports: u64
    //      ...
    {
        let data = master_vault_info.try_borrow_data()?;
        require!(data.len() >= 8 + 32, ForceCloseError::VaultDataTooSmall);
        let stored_master = Pubkey::try_from(&data[8..40])
            .map_err(|_| error!(ForceCloseError::InvalidMasterWallet))?;
        require!(
            stored_master == master_key,
            ForceCloseError::UnauthorizedMaster
        );
    }

    // 3. Realloc data to 0. This is what makes the account truly
    //    "uninitialized" from the System Program's perspective — a
    //    488-byte block of zeros is still 488 bytes of data, and
    //    `system_program::create_account` will refuse to re-initialize
    //    an account that has any data. We need a real zero-length
    //    account so the master can `initialize_master_vault` again
    //    at the same PDA.
    let data_len_before = master_vault_info.data_len();
    master_vault_info.resize(0)?;

    // 4. Transfer all lamports to the master. After this, the account
    //    has 0 data, 0 lamports, owner = zephyr program.
    let lamports_reclaimed = master_vault_info.lamports();
    **master_vault_info.lamports.borrow_mut() = 0;
    **master_info.lamports.borrow_mut() = master_info
        .lamports()
        .checked_add(lamports_reclaimed)
        .ok_or(ProgramError::ArithmeticOverflow)?;

    // 5. Reassign ownership to the System Program. Now the account is
    //    a fresh, uninitialized PDA and `initialize_master_vault` can
    //    be called again at the same address.
    master_vault_info.assign(&System::id());

    emit!(MasterVaultForceClosedEvent {
        master_vault: master_vault_info.key(),
        master: master_key,
        lamports_reclaimed,
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "Master vault force-closed: PDA {} (was {} bytes, drained {} lamports) for master {}",
        master_vault_info.key(),
        data_len_before,
        lamports_reclaimed,
        master_key
    );

    msg!(
        "Next step: call initialize_master_vault with the same wallet to recreate the vault at the same PDA."
    );

    Ok(())
}

#[error_code]
pub enum ForceCloseError {
    #[msg("Vault PDA does not match expected derivation for this master")]
    InvalidVaultPda,
    #[msg("Vault data is too small to contain a master_wallet field")]
    VaultDataTooSmall,
    #[msg("Stored master_wallet pubkey in vault data is invalid")]
    InvalidMasterWallet,
    #[msg("Stored master_wallet does not match the signer — you do not own this vault")]
    UnauthorizedMaster,
}
