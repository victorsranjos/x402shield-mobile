use anchor_lang::prelude::*;

use crate::{
    events::PolicyUpdated,
    instructions::helpers::validate_policy_params,
    state::{MerchantEntry, PolicyVault},
};

#[derive(Accounts)]
pub struct UpdatePolicy<'info> {
    pub owner: Signer<'info>,
    #[account(mut, has_one = owner)]
    pub policy_vault: Account<'info, PolicyVault>,
}

pub fn handle_update_policy(
    ctx: Context<UpdatePolicy>,
    per_tx_cap: u64,
    hourly_cap: u64,
    allowlist: Vec<MerchantEntry>,
) -> Result<()> {
    let entries = validate_policy_params(per_tx_cap, hourly_cap, &allowlist)?;
    let vault = &mut ctx.accounts.policy_vault;
    vault.per_tx_cap = per_tx_cap;
    vault.hourly_cap = hourly_cap;
    vault.allowlist = entries;
    vault.allowlist_len = allowlist.len() as u8;

    emit!(PolicyUpdated {
        vault: vault.key(),
        per_tx_cap,
        hourly_cap,
        allowlist_len: vault.allowlist_len,
    });

    Ok(())
}
