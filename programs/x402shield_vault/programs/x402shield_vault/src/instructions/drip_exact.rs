use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    constants::MAX_ALLOWLIST_LEN,
    error::PolicyViolation,
    events::DripExecuted,
    instructions::helpers::{
        apply_hourly_window_rollover, cpi_transfer_checked_from_vault,
        verify_active_session, verify_agent_delegate_and_zero_dust,
    },
    state::{PolicyVault, SessionKey},
};

#[derive(Accounts)]
pub struct DripExact<'info> {
    #[account(
        constraint = session_signer.key() == session_key.session_pubkey @ PolicyViolation::SessionRevoked
    )]
    pub session_signer: Signer<'info>,
    #[account(mut)]
    pub policy_vault: Account<'info, PolicyVault>,
    #[account(
        mut,
        constraint = session_key.vault == policy_vault.key() @ PolicyViolation::SessionRevoked
    )]
    pub session_key: Account<'info, SessionKey>,
    #[account(
        mut,
        constraint = vault_token_account.key() == policy_vault.vault_token_account @ PolicyViolation::InvalidTokenAccount
    )]
    pub vault_token_account: Account<'info, TokenAccount>,
    /// CHECK: Verified manually in Check #5 so Checks #1..#4 always run in deterministic order.
    #[account(
        mut,
        constraint = agent_token_account.key() == session_key.agent_token_account @ PolicyViolation::InvalidTokenAccount
    )]
    pub agent_token_account: UncheckedAccount<'info>,
    #[account(
        constraint = mint.key() == policy_vault.mint @ PolicyViolation::InvalidMint
    )]
    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_drip_exact(ctx: Context<DripExact>, amount: u64, pay_to: Pubkey) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;

    // Checks #1..#3: Active, unpaused, unexpired session
    verify_active_session(&ctx.accounts.policy_vault, &ctx.accounts.session_key, now)?;

    // Check #4: Non-zero drip amount
    require!(amount > 0, PolicyViolation::InvalidAmount);

    // Checks #5 & #6: SPL Delegate == PolicyVault PDA with sufficient allowance, and zero residual dust
    verify_agent_delegate_and_zero_dust(
        &ctx.accounts.agent_token_account.to_account_info(),
        &ctx.accounts.token_program.key(),
        ctx.accounts.policy_vault.key(),
        ctx.accounts.policy_vault.mint,
        ctx.accounts.session_key.session_pubkey,
        amount,
    )?;

    // Check #7: Per-transaction cap
    require!(
        amount <= ctx.accounts.policy_vault.per_tx_cap,
        PolicyViolation::ExceedsPerTxCap
    );

    // Check #8: Rolling 3600s window rollover
    let vault = &mut ctx.accounts.policy_vault;
    apply_hourly_window_rollover(vault, now);

    // Check #9: Rolling 1h velocity cap
    let new_hourly_spent = vault
        .hourly_spent
        .checked_add(amount)
        .ok_or(PolicyViolation::ExceedsHourlyCap)?;
    require!(
        new_hourly_spent <= vault.hourly_cap,
        PolicyViolation::ExceedsHourlyCap
    );

    // Check #10: Merchant allowlist membership and enabled status
    let len = (vault.allowlist_len as usize).min(MAX_ALLOWLIST_LEN);
    let merchant_entry = vault.allowlist[..len]
        .iter()
        .find(|entry| entry.pay_to == pay_to)
        .ok_or(PolicyViolation::MerchantNotAllowlisted)?;
    require!(merchant_entry.is_enabled, PolicyViolation::MerchantPaused);

    // Check #11: Vault treasury balance
    require!(
        ctx.accounts.vault_token_account.amount >= amount,
        PolicyViolation::InsufficientVaultBalance
    );

    // State accounting updates
    vault.hourly_spent = new_hourly_spent;
    let vault_key = vault.key();
    let vault_owner = vault.owner;
    let vault_bump = vault.bump;

    let session = &mut ctx.accounts.session_key;
    session.session_spent = session
        .session_spent
        .checked_add(amount)
        .ok_or(PolicyViolation::MathOverflow)?;
    let session_key_pubkey = session.key();

    // SPL transfer_checked CPI signed by PolicyVault PDA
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

    emit!(DripExecuted {
        vault: vault_key,
        session_key: session_key_pubkey,
        amount,
        pay_to,
        hourly_spent: new_hourly_spent,
    });

    Ok(())
}
