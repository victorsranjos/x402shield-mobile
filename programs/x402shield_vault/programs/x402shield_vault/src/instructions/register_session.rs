use anchor_lang::prelude::*;
use anchor_spl::associated_token::get_associated_token_address;

use crate::{
    constants::SESSION_KEY_SEED,
    error::PolicyViolation,
    events::SessionRegistered,
    state::{PolicyVault, SessionKey},
};

#[derive(Accounts)]
#[instruction(session_pubkey: Pubkey)]
pub struct RegisterSession<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one = owner)]
    pub policy_vault: Account<'info, PolicyVault>,
    #[account(
        init,
        payer = owner,
        space = 8 + SessionKey::INIT_SPACE,
        seeds = [SESSION_KEY_SEED, policy_vault.key().as_ref(), session_pubkey.as_ref()],
        bump
    )]
    pub session_key: Account<'info, SessionKey>,
    /// CHECK: Verified deterministically as the ATA for (session_pubkey, policy_vault.mint).
    /// X402SHIELD_PROXY creates and delegates this ATA separately via proxy_fee_payer.
    pub agent_token_account: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handle_register_session(
    ctx: Context<RegisterSession>,
    session_pubkey: Pubkey,
    ttl_seconds: i64,
) -> Result<()> {
    let vault = &mut ctx.accounts.policy_vault;
    require!(
        vault.active_session == Pubkey::default(),
        PolicyViolation::ActiveSessionExists
    );
    require!(
        session_pubkey != Pubkey::default(),
        PolicyViolation::InvalidSessionParams
    );
    require!(ttl_seconds > 0, PolicyViolation::InvalidSessionParams);

    let expected_ata = get_associated_token_address(&session_pubkey, &vault.mint);
    require_keys_eq!(
        ctx.accounts.agent_token_account.key(),
        expected_ata,
        PolicyViolation::InvalidTokenAccount
    );

    let now = Clock::get()?.unix_timestamp;
    let expires_at = now
        .checked_add(ttl_seconds)
        .ok_or(PolicyViolation::MathOverflow)?;

    let session = &mut ctx.accounts.session_key;
    session.vault = vault.key();
    session.session_pubkey = session_pubkey;
    session.agent_token_account = expected_ata;
    session.is_active = true;
    session.is_paused = false;
    session.created_at = now;
    session.expires_at = expires_at;
    session.killed_at = 0;
    session.swept_on_kill = 0;
    session.session_spent = 0;
    session.nonce = 0;
    session.bump = ctx.bumps.session_key;

    vault.active_session = session.key();
    vault.session_counter = vault
        .session_counter
        .checked_add(1)
        .ok_or(PolicyViolation::MathOverflow)?;

    emit!(SessionRegistered {
        vault: vault.key(),
        session_key: session.key(),
        session_pubkey,
        expires_at,
    });

    Ok(())
}
