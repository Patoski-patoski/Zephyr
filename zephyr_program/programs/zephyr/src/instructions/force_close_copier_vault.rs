// force_close_copier_vault.rs

use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct ForceCloseCopierVault<'info> {
    /// The copier who owns the vault
    #[account(mut)]
    pub copier: Signer<'info>,

    /// The Copier Vault PDA to force-close.
    /// CHECK: validated by manual PDA derivation and explicit copier pubkey check
    #[account(mut)]
    pub copier_vault: UncheckedAccount<'info>,

    /// The Master Execution Vault PDA that the copier links to (used in PDA derivation)
    /// CHECK: only used for PDA derivation validation
    pub master_vault: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

#[event]
pub struct CopierVaultForceClosedEvent {
    pub copier_vault: Pubkey,
    pub copier: Pubkey,
    pub lamports_reclaimed: u64,
    pub timestamp: i64,
}

pub fn handler(ctx: Context<ForceCloseCopierVault>) -> Result<()> {
    let copier_info = &ctx.accounts.copier;
    let copier_vault_info = &ctx.accounts.copier_vault.to_account_info();
    let master_vault_info = &ctx.accounts.master_vault.to_account_info();
    let copier_key = copier_info.key();

    // 1. Verify PDA derivation: ["vault", copier.key(), master_vault.key()]
    let (expected_pda, _bump) = Pubkey::find_program_address(
        &[b"vault", copier_key.as_ref(), master_vault_info.key.as_ref()],
        ctx.program_id,
    );

    require!(
        copier_vault_info.key() == expected_pda,
        error!(ForceCloseError::InvalidVaultPda)
    );

    // 2. Verify `copier` field at known offset (8..40) matches the signer
    let data = copier_vault_info.try_borrow_data()?;
    require!(data.len() >= 8 + 32, error!(ForceCloseError::VaultDataTooSmall));
    let stored_copier = Pubkey::try_from(&data[8..40]).map_err(|_| error!(ForceCloseError::InvalidCopier))?;
    require!(stored_copier == copier_key, error!(ForceCloseError::UnauthorizedCopier));

    // 3. Realloc data to 0 and reclaim lamports to the copier signer
    let data_len_before = copier_vault_info.data_len();
    copier_vault_info.resize(0)?;

    let lamports_reclaimed = copier_vault_info.lamports();
    **copier_vault_info.lamports.borrow_mut() = 0;
    **copier_info.lamports.borrow_mut() = copier_info
        .lamports()
        .checked_add(lamports_reclaimed)
        .ok_or(ProgramError::ArithmeticOverflow)?;

    // 4. Reassign ownership to the System Program
    copier_vault_info.assign(&System::id());

    let clock = Clock::get()?;
    emit!(CopierVaultForceClosedEvent {
        copier_vault: copier_vault_info.key(),
        copier: copier_key,
        lamports_reclaimed,
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "Copier vault force-closed: PDA {} (was {} bytes, drained {} lamports) for copier {}",
        copier_vault_info.key(),
        data_len_before,
        lamports_reclaimed,
        copier_key
    );

    msg!("Next step: the copier should call initialize_copier_vault to recreate the vault at the same PDA.");

    Ok(())
}

#[error_code]
pub enum ForceCloseError {
    #[msg("Vault PDA does not match expected derivation for this copier")]
    InvalidVaultPda,
    #[msg("Vault data is too small to contain copier pubkey")]
    VaultDataTooSmall,
    #[msg("Stored copier pubkey in vault data is invalid")]
    InvalidCopier,
    #[msg("Stored copier pubkey does not match the signer — you do not own this vault")]
    UnauthorizedCopier,
}
