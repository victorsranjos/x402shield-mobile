use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount, TransferChecked};

use crate::{
    constants::USDC_DECIMALS,
    error::PolicyViolation,
    events::VaultDeposited,
    state::PolicyVault,
};

#[derive(Accounts)]
pub struct DepositUsdc<'info> {
    pub owner: Signer<'info>,
    #[account(
        has_one = owner,
        has_one = mint,
        has_one = vault_token_account
    )]
    pub policy_vault: Account<'info, PolicyVault>,
    #[account(
        mut,
        constraint = user_token_account.mint == policy_vault.mint @ PolicyViolation::InvalidTokenAccount,
        constraint = user_token_account.owner == owner.key() @ PolicyViolation::InvalidTokenAccount
    )]
    pub user_token_account: Account<'info, TokenAccount>,
    #[account(mut)]
    pub vault_token_account: Account<'info, TokenAccount>,
    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_deposit_usdc(ctx: Context<DepositUsdc>, amount: u64) -> Result<()> {
    require!(amount > 0, PolicyViolation::InvalidAmount);

    let cpi_accounts = TransferChecked {
        from: ctx.accounts.user_token_account.to_account_info(),
        mint: ctx.accounts.mint.to_account_info(),
        to: ctx.accounts.vault_token_account.to_account_info(),
        authority: ctx.accounts.owner.to_account_info(),
    };
    let cpi_ctx = CpiContext::new(ctx.accounts.token_program.key(), cpi_accounts);
    anchor_spl::token::transfer_checked(cpi_ctx, amount, USDC_DECIMALS)?;

    emit!(VaultDeposited {
        vault: ctx.accounts.policy_vault.key(),
        owner: ctx.accounts.owner.key(),
        amount,
    });

    Ok(())
}
