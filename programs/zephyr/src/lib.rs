use anchor_lang::prelude::*;

declare_id!("DN6u7eiVWzNDNV36fcnwtiATvsd7HrZdiFfVesLJyunM");

#[program]
pub mod zephyr {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        msg!("Greetings from: {:?}", ctx.program_id);
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Initialize {}
