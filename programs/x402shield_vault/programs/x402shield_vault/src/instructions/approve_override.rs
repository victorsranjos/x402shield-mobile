use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    constants::{
        ESCALATION_STATUS_APPROVED_EXECUTED, ESCALATION_STATUS_PENDING, REASON_V12_EXPLOIT,
        V12_NONE,
    },
    error::PolicyViolation,
    events::OverrideApproved,
    instructions::helpers::{
        apply_hourly_window_rollover, cpi_transfer_checked_from_vault,
        verify_active_session, verify_agent_delegate_and_zero_dust,
    },
    state::{EscalationRequest, PolicyVault, SessionKey},
};

#[derive(Accounts)]
pub struct ApproveOverride<'info> {
    pub owner: Signer<'info>,
    #[account(
        mut,
        has_one = owner,
        has_one = mint,
        has_one = vault_token_account
    )]
    pub policy_vault: Account<'info, PolicyVault>,
    #[account(
        mut,
        constraint = session_key.vault == policy_vault.key() @ PolicyViolation::SessionRevoked
    )]
    pub session_key: Account<'info, SessionKey>,
    #[account(
        mut,
        constraint = escalation_request.session_key == session_key.key() @ PolicyViolation::EscalationNotPending,
        constraint = escalation_request.vault == policy_vault.key() @ PolicyViolation::EscalationNotPending
    )]
    pub escalation_request: Account<'info, EscalationRequest>,
    #[account(mut)]
    pub vault_token_account: Account<'info, TokenAccount>,
    /// CHECK: Verified manually against session_key.agent_token_account, SPL delegate, and zero dust.
    #[account(
        mut,
        constraint = agent_token_account.key() == session_key.agent_token_account @ PolicyViolation::InvalidTokenAccount
    )]
    pub agent_token_account: UncheckedAccount<'info>,
    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_approve_override(ctx: Context<ApproveOverride>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    verify_active_session(&ctx.accounts.policy_vault, &ctx.accounts.session_key, now)?;

    let escalation = &mut ctx.accounts.escalation_request;
    require!(
        escalation.status == ESCALATION_STATUS_PENDING,
        PolicyViolation::EscalationNotPending
    );
    require!(
        escalation.v12_exploit == V12_NONE && escalation.reason_code != REASON_V12_EXPLOIT,
        PolicyViolation::V12OverrideForbidden
    );
    require!(
        now <= escalation.expires_at,
        PolicyViolation::EscalationExpired
    );

    let amount = escalation.amount;
    let pay_to = escalation.pay_to;

    verify_agent_delegate_and_zero_dust(
        &ctx.accounts.agent_token_account.to_account_info(),
        &ctx.accounts.token_program.key(),
        ctx.accounts.policy_vault.key(),
        ctx.accounts.policy_vault.mint,
        ctx.accounts.session_key.session_pubkey,
        amount,
    )?;

    require!(
        ctx.accounts.vault_token_account.amount >= amount,
        PolicyViolation::InsufficientVaultBalance
    );

    // Atomic state transition: Pending -> ApprovedExecuted.
    // Intentionally bypasses per_tx_cap, hourly_cap, and allowlist (MerchantNotAllowlisted / MerchantPaused).
    escalation.status = ESCALATION_STATUS_APPROVED_EXECUTED;
    let escalation_key = escalation.key();

    let vault = &mut ctx.accounts.policy_vault;
    apply_hourly_window_rollover(vault, now);
    vault.hourly_spent = vault
        .hourly_spent
        .checked_add(amount)
        .ok_or(PolicyViolation::MathOverflow)?;
    let vault_key = vault.key();
    let vault_owner = vault.owner;
    let vault_bump = vault.bump;

    let session = &mut ctx.accounts.session_key;
    session.session_spent = session
        .session_spent
        .checked_add(amount)
        .ok_or(PolicyViolation::MathOverflow)?;
    let session_key_pubkey = session.key();

    cpi_transfer_checked_from_vault(
        ctx.accounts.token_program.key(),
        ctx.accounts.vault_token_account.to_account_info(),
        ctx.accounts.mint.to_account_info(),
        ctx.accounts.agent_token_account.to_account_info(),
        ctx.accounts.policy_vault.to_account_info(),
        vault_owner,
        vault_bump,
        amount,
    )?;

    emit!(OverrideApproved {
        vault: vault_key,
        session_key: session_key_pubkey,
        escalation: escalation_key,
        amount,
        pay_to,
    });

    Ok(())
}
