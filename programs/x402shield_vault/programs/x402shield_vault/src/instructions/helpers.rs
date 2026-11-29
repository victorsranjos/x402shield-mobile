use anchor_lang::{
    prelude::*,
    solana_program::program_option::COption,
};
use anchor_spl::token::{TokenAccount, TransferChecked};

use crate::{
    constants::{MAX_ALLOWLIST_LEN, POLICY_VAULT_SEED, USDC_DECIMALS, WINDOW_SECONDS},
    error::PolicyViolation,
    state::{MerchantEntry, PolicyVault, SessionKey},
};

pub fn validate_policy_params(
    per_tx_cap: u64,
    hourly_cap: u64,
    allowlist: &[MerchantEntry],
) -> Result<[MerchantEntry; MAX_ALLOWLIST_LEN]> {
    require!(
        per_tx_cap > 0 && hourly_cap >= per_tx_cap && allowlist.len() <= MAX_ALLOWLIST_LEN,
        PolicyViolation::InvalidPolicyParams
    );

    let mut out = [MerchantEntry::default(); MAX_ALLOWLIST_LEN];
    for (i, entry) in allowlist.iter().enumerate() {
        require!(
            entry.pay_to != Pubkey::default(),
            PolicyViolation::InvalidPolicyParams
        );
        for prev in &allowlist[..i] {
            require!(
                prev.pay_to != entry.pay_to,
                PolicyViolation::InvalidPolicyParams
            );
        }
        out[i] = *entry;
    }

    Ok(out)
}

pub fn verify_active_session(
    policy_vault: &PolicyVault,
    session_key: &Account<SessionKey>,
    now: i64,
) -> Result<()> {
    require!(
        session_key.is_active && policy_vault.active_session == session_key.key(),
        PolicyViolation::SessionRevoked
    );
    require!(!session_key.is_paused, PolicyViolation::SessionPaused);
    require!(
        now <= session_key.expires_at,
        PolicyViolation::SessionExpired
    );
    Ok(())
}

pub fn unpack_spl_token_account(
    info: &AccountInfo,
    token_program_id: &Pubkey,
) -> Option<TokenAccount> {
    if info.owner != token_program_id || info.data_is_empty() {
        return None;
    }
    let data = info.try_borrow_data().ok()?;
    let mut slice: &[u8] = &data;
    TokenAccount::try_deserialize(&mut slice).ok()
}

pub fn verify_agent_delegate_and_zero_dust(
    agent_info: &AccountInfo,
    token_program_id: &Pubkey,
    policy_vault_key: Pubkey,
    expected_mint: Pubkey,
    session_pubkey: Pubkey,
    amount: u64,
) -> Result<()> {
    let agent_ata = unpack_spl_token_account(agent_info, token_program_id)
        .ok_or(PolicyViolation::MissingOrInsufficientDelegate)?;

    require!(
        agent_ata.mint == expected_mint
            && agent_ata.owner == session_pubkey
            && agent_ata.delegate == COption::Some(policy_vault_key)
            && agent_ata.delegated_amount >= amount,
        PolicyViolation::MissingOrInsufficientDelegate
    );

    require!(agent_ata.amount == 0, PolicyViolation::AgentHasResidualDust);
    Ok(())
}

pub fn apply_hourly_window_rollover(policy_vault: &mut PolicyVault, now: i64) {
    if now.saturating_sub(policy_vault.window_start_ts) >= WINDOW_SECONDS {
        policy_vault.hourly_spent = 0;
        policy_vault.window_start_ts = now;
    }
}

pub fn cpi_transfer_checked_from_vault<'info>(
    token_program_id: Pubkey,
    from: AccountInfo<'info>,
    mint: AccountInfo<'info>,
    to: AccountInfo<'info>,
    policy_vault_authority: AccountInfo<'info>,
    vault_owner: Pubkey,
    vault_bump: u8,
    amount: u64,
) -> Result<()> {
    let signer_seeds: &[&[&[u8]]] =
        &[&[POLICY_VAULT_SEED, vault_owner.as_ref(), &[vault_bump]]];
    let cpi_accounts = TransferChecked {
        from,
        mint,
        to,
        authority: policy_vault_authority,
    };
    let cpi_ctx = CpiContext::new_with_signer(token_program_id, cpi_accounts, signer_seeds);
    anchor_spl::token::transfer_checked(cpi_ctx, amount, USDC_DECIMALS)
}
