use anchor_lang::prelude::*;

use crate::{
    error::PolicyViolation,
    events::SessionPauseToggled,
    state::{PolicyVault, SessionKey},
};

#[derive(Accounts)]
pub struct SetSessionPaused<'info> {
    pub owner: Signer<'info>,
    #[account(has_one = owner)]
    pub policy_vault: Account<'info, PolicyVault>,
    #[account(
        mut,
        constraint = session_key.vault == policy_vault.key() @ PolicyViolation::SessionRevoked
    )]
    pub session_key: Account<'info, SessionKey>,
}

pub fn handle_set_session_paused(ctx: Context<SetSessionPaused>, paused: bool) -> Result<()> {
    let session = &mut ctx.accounts.session_key;
    require!(session.is_active, PolicyViolation::SessionRevoked);

    session.is_paused = paused;

    emit!(SessionPauseToggled {
        vault: ctx.accounts.policy_vault.key(),
        session_key: session.key(),
        is_paused: paused,
    });

    Ok(())
}
