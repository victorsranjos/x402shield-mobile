use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{Mint, Token, TokenAccount},
};

use crate::{
    constants::{POLICY_VAULT_SEED, USDC_DECIMALS},
    error::PolicyViolation,
    events::VaultInitialized,
    instructions::helpers::validate_policy_params,
    state::{MerchantEntry, PolicyVault},
};

#[derive(Accounts)]
pub struct InitVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        init,
        payer = owner,
        space = 8 + PolicyVault::INIT_SPACE,
        seeds = [POLICY_VAULT_SEED, owner.key().as_ref()],
        bump
    )]
    pub policy_vault: Account<'info, PolicyVault>,
    #[account(constraint = mint.decimals == USDC_DECIMALS @ PolicyViolation::InvalidMint)]
    pub mint: Account<'info, Mint>,
    #[account(
        init,
        payer = owner,
        associated_token::mint = mint,
        associated_token::authority = policy_vault,
        associated_token::token_program = token_program
    )]
    pub vault_token_account: Account<'info, TokenAccount>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
}

pub fn handle_init_vault(
    ctx: Context<InitVault>,
    per_tx_cap: u64,
    hourly_cap: u64,
    initial_allowlist: Vec<MerchantEntry>,
) -> Result<()> {
    let allowlist = validate_policy_params(per_tx_cap, hourly_cap, &initial_allowlist)?;
    let now = Clock::get()?.unix_timestamp;

    let vault = &mut ctx.accounts.policy_vault;
    vault.owner = ctx.accounts.owner.key();
    vault.mint = ctx.accounts.mint.key();
    vault.vault_token_account = ctx.accounts.vault_token_account.key();
    vault.active_session = Pubkey::default();
    vault.per_tx_cap = per_tx_cap;
    vault.hourly_cap = hourly_cap;
    vault.hourly_spent = 0;
    vault.window_start_ts = now;
    vault.session_counter = 0;
    vault.allowlist = allowlist;
    vault.allowlist_len = initial_allowlist.len() as u8;
    vault.bump = ctx.bumps.policy_vault;

    emit!(VaultInitialized {
        vault: vault.key(),
        owner: vault.owner,
        per_tx_cap,
        hourly_cap,
    });

    Ok(())
}
