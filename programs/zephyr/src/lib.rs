#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;
declare_id!("3vz7ARNEp7k6GdEi9mpcLbfuJRRhyhJEK2BiRjpQi9CN");


#[account]
pub struct Note {
    pub author: Pubkey, // 32 bytes
    pub content: String // 4 bytes prefix 
}

#[derive(Accounts)]
#[instruction(content: String)]
pub struct CreateNote<'info> {
    // PDA derivative: seeds are "note" + "users's public key"
    #[account(
        init,
        payer = user,
        space = 8 + 32 + 4 + content.len(),
        seeds = [b"note", user.key().as_ref()],
        bump
    )]
    pub note: Account<'info, Note>,
    #[account(mut)]
    pub user: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(new_content: String)]
pub struct UpdateNote<'info> {
    // re-alloc: allow the account size to grow/shrink based on new text
    #[account(
        mut,
        seeds = [b"note", user.key().as_ref()],
        bump,
        realloc = 8 + 32 + 4+ new_content.len(),
        realloc::payer = user,
        realloc::zero = false,
    )]
    pub note: Account<'info, Note>,
    #[account(mut)]
    pub user: Signer<'info>,
    pub system_program: Program<'info, System>
}

#[program]
pub mod zephyr {
    use super::*;

    // Create a Note
    pub fn create_note(ctx: Context<CreateNote>, content: String) -> Result<()> {
        let note: &mut Account<'_, Note> = &mut ctx.accounts.note;
        note.author = *ctx.accounts.user.key;
        note.content = content;
        msg!("note created");
        Ok(())
    }

    // 2. update note (with resizing if it gets longer)
    pub fn update_note(ctx: Context<UpdateNote>, new_content: String) -> Result<()> {
        let note = &mut ctx.accounts.note;
        note.content = new_content;
        msg!("Note Updated");
        Ok(())
    }
}
