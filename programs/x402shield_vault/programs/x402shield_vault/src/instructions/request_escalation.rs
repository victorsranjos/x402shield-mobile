use anchor_lang::prelude::*;

use crate::{
    constants::{
        ESCALATION_SEED, ESCALATION_STATUS_PENDING, ESCALATION_TTL_SECONDS,
        REASON_V12_EXPLOIT, V12_NONE,
    },
    error::PolicyViolation,
    events::EscalationRequested,
    instructions::helpers::verify_active_session,
    state::{EscalationRequest, PolicyVault, SessionKey},
};

#[derive(Accounts)]
pub struct RequestEscalation<'info> {
    #[account(
        constraint = session_signer.key() == session_key.session_pubkey @ PolicyViolation::SessionRevoked
    )]
    pub session_signer: Signer<'info>,
    #[account(mut)]
    pub proxy_fee_payer: Signer<'info>,
    pub policy_vault: Account<'info, PolicyVault>,
    #[account(
        mut,
        constraint = session_key.vault == policy_vault.key() @ PolicyViolation::SessionRevoked
    )]
    pub session_key: Account<'info, SessionKey>,
    #[account(
        init,
        payer = proxy_fee_payer,
        space = 8 + EscalationRequest::INIT_SPACE,
        seeds = [ESCALATION_SEED, session_key.key().as_ref(), &session_key.nonce.to_le_bytes()],
        bump
    )]
    pub escalation_request: Account<'info, EscalationRequest>,
    pub system_program: Program<'info, System>,
}

pub fn handle_request_escalation(
    ctx: Context<RequestEscalation>,
    amount: u64,
    pay_to: Pubkey,
    reason_code: u8,
    v12_exploit: u8,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    verify_active_session(&ctx.accounts.policy_vault, &ctx.accounts.session_key, now)?;

    require!(amount > 0, PolicyViolation::InvalidAmount);
    require!(
        reason_code <= REASON_V12_EXPLOIT
            && v12_exploit <= 2
            && ((reason_code == REASON_V12_EXPLOIT) == (v12_exploit != V12_NONE)),
        PolicyViolation::InvalidEscalationParams
    );

    let nonce = ctx.accounts.session_key.nonce;
    let expires_at = now
        .checked_add(ESCALATION_TTL_SECONDS)
        .ok_or(PolicyViolation::MathOverflow)?;

    let escalation = &mut ctx.accounts.escalation_request;
    escalation.vault = ctx.accounts.policy_vault.key();
    escalation.session_key = ctx.accounts.session_key.key();
    escalation.nonce = nonce;
    escalation.amount = amount;
    escalation.pay_to = pay_to;
    escalation.reason_code = reason_code;
    escalation.v12_exploit = v12_exploit;
    escalation.status = ESCALATION_STATUS_PENDING;
    escalation.created_at = now;
    escalation.expires_at = expires_at;
    escalation.bump = ctx.bumps.escalation_request;

    let session = &mut ctx.accounts.session_key;
    session.nonce = nonce
        .checked_add(1)
        .ok_or(PolicyViolation::MathOverflow)?;

    emit!(EscalationRequested {
        vault: escalation.vault,
        session_key: escalation.session_key,
        escalation: escalation.key(),
        nonce,
        amount,
        pay_to,
        reason_code,
        v12_exploit,
        expires_at,
    });

    Ok(())
}
