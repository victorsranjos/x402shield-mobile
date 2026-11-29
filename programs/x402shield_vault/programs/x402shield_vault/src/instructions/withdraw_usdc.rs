use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    error::PolicyViolation,
    events::VaultWithdrawn,
    instructions::helpers::cpi_transfer_checked_from_vault,
    state::PolicyVault,
};

#[derive(Accounts)]
pub struct WithdrawUsdc<'info> {
    pub owner: Signer<'info>,
    #[account(
        has_one = owner,
        has_one = mint,
        has_one = vault_token_account
    )]
    pub policy_vault: Account<'info, PolicyVault>,
    #[account(mut)]
    pub vault_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        constraint = user_token_account.mint == policy_vault.mint @ PolicyViolation::InvalidTokenAccount,
        constraint = user_token_account.owner == owner.key() @ PolicyViolation::InvalidTokenAccount
    )]
    pub user_token_account: Account<'info, TokenAccount>,
    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_withdraw_usdc(ctx: Context<WithdrawUsdc>, amount: u64) -> Result<()> {
    require!(amount > 0, PolicyViolation::InvalidAmount);
    require!(
        ctx.accounts.vault_token_account.amount >= amount,
        PolicyViolation::InsufficientVaultBalance
    );

    let vault = &ctx.accounts.policy_vault;
    cpi_transfer_checked_from_vault(
        ctx.accounts.token_program.key(),
        ctx.accounts.vault_token_account.to_account_info(),
        ctx.accounts.mint.to_account_info(),
        ctx.accounts.user_token_account.to_account_info(),
        vault.to_account_info(),
        vault.owner,
        vault.bump,
        amount,
    )?;

    emit!(VaultWithdrawn {
        vault: vault.key(),
        owner: ctx.accounts.owner.key(),
        amount,
    });

    Ok(())
}
