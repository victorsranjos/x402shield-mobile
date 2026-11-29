use anchor_lang::{
    prelude::*,
    solana_program::program_option::COption,
};
use anchor_spl::token::{
    spl_token::state::AccountState,
    Mint, Token, TokenAccount,
};

use crate::{
    error::PolicyViolation,
    events::SessionKilled,
    instructions::helpers::{cpi_transfer_checked_from_vault, unpack_spl_token_account},
    state::{PolicyVault, SessionKey},
};

#[derive(Accounts)]
pub struct KillSession<'info> {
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
    #[account(mut)]
    pub vault_token_account: Account<'info, TokenAccount>,
    /// CHECK: Non-reverting kill switch inspects SPL TokenAccount bytes manually if initialized.
    #[account(
        mut,
        constraint = agent_token_account.key() == session_key.agent_token_account @ PolicyViolation::InvalidTokenAccount
    )]
    pub agent_token_account: UncheckedAccount<'info>,
    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_kill_session(ctx: Context<KillSession>) -> Result<()> {
    let session = &mut ctx.accounts.session_key;
    require!(session.is_active, PolicyViolation::SessionRevoked);

    let now = Clock::get()?.unix_timestamp;
    session.is_active = false;
    session.is_paused = false;
    session.killed_at = now;

    let vault = &mut ctx.accounts.policy_vault;
    let vault_key = vault.key();
    let vault_mint = vault.mint;
    let vault_owner = vault.owner;
    let vault_bump = vault.bump;
    if vault.active_session == session.key() {
        vault.active_session = Pubkey::default();
    }

    let mut swept_amount: u64 = 0;
    let agent_info = ctx.accounts.agent_token_account.to_account_info();
    let token_program_key = ctx.accounts.token_program.key();

    // Never revert kill_session if agent_token_account is missing, closed, wrong mint, frozen, or revoked delegate.
    let sweep_candidate: Option<u64> =
        unpack_spl_token_account(&agent_info, &token_program_key).and_then(|agent_ata| {
            if agent_ata.mint == vault_mint
                && agent_ata.state == AccountState::Initialized
                && agent_ata.amount > 0
                && agent_ata.delegate == COption::Some(vault_key)
                && agent_ata.delegated_amount > 0
            {
                Some(agent_ata.amount.min(agent_ata.delegated_amount))
            } else {
                None
            }
        });

    if let Some(sweep) = sweep_candidate {
        cpi_transfer_checked_from_vault(
            token_program_key,
            agent_info,
            ctx.accounts.mint.to_account_info(),
            ctx.accounts.vault_token_account.to_account_info(),
            ctx.accounts.policy_vault.to_account_info(),
            vault_owner,
            vault_bump,
            sweep,
        )?;
        swept_amount = sweep;
    }

    ctx.accounts.session_key.swept_on_kill = swept_amount;

    emit!(SessionKilled {
        vault: vault_key,
        session_key: ctx.accounts.session_key.key(),
        session_pubkey: ctx.accounts.session_key.session_pubkey,
        swept_amount,
        killed_at: now,
    });

    Ok(())
}
