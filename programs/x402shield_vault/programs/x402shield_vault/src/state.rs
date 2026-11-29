use anchor_lang::prelude::*;

use crate::constants::MAX_ALLOWLIST_LEN;

pub const POLICY_VAULT_ACCOUNT_SIZE: usize = 442;
pub const SESSION_KEY_ACCOUNT_SIZE: usize = 155;
pub const ESCALATION_REQUEST_ACCOUNT_SIZE: usize = 140;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, InitSpace, PartialEq, Eq, Debug)]
pub struct MerchantEntry {
    pub pay_to: Pubkey,
    pub is_enabled: bool,
}

#[account]
#[derive(InitSpace, Debug)]
pub struct PolicyVault {
    pub owner: Pubkey,
    pub mint: Pubkey,
    pub vault_token_account: Pubkey,
    pub active_session: Pubkey,
    pub per_tx_cap: u64,
    pub hourly_cap: u64,
    pub hourly_spent: u64,
    pub window_start_ts: i64,
    pub session_counter: u64,
    pub allowlist: [MerchantEntry; MAX_ALLOWLIST_LEN],
    pub allowlist_len: u8,
    pub bump: u8,
}

#[account]
#[derive(InitSpace, Debug)]
pub struct SessionKey {
    pub vault: Pubkey,
    pub session_pubkey: Pubkey,
    pub agent_token_account: Pubkey,
    pub is_active: bool,
    pub is_paused: bool,
    pub created_at: i64,
    pub expires_at: i64,
    pub killed_at: i64,
    pub swept_on_kill: u64,
    pub session_spent: u64,
    pub nonce: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace, Debug)]
pub struct EscalationRequest {
    pub vault: Pubkey,
    pub session_key: Pubkey,
    pub nonce: u64,
    pub amount: u64,
    pub pay_to: Pubkey,
    pub reason_code: u8,
    pub v12_exploit: u8,
    pub status: u8,
    pub created_at: i64,
    pub expires_at: i64,
    pub bump: u8,
}

const _: () = assert!(8 + PolicyVault::INIT_SPACE == POLICY_VAULT_ACCOUNT_SIZE);
const _: () = assert!(8 + SessionKey::INIT_SPACE == SESSION_KEY_ACCOUNT_SIZE);
const _: () = assert!(8 + EscalationRequest::INIT_SPACE == ESCALATION_REQUEST_ACCOUNT_SIZE);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verify_exact_account_byte_sizes() {
        assert_eq!(8 + PolicyVault::INIT_SPACE, 442);
        assert_eq!(8 + SessionKey::INIT_SPACE, 155);
        assert_eq!(8 + EscalationRequest::INIT_SPACE, 140);

        let vault = PolicyVault {
            owner: Pubkey::default(),
            mint: Pubkey::default(),
            vault_token_account: Pubkey::default(),
            active_session: Pubkey::default(),
            per_tx_cap: 500_000,
            hourly_cap: 5_000_000,
            hourly_spent: 0,
            window_start_ts: 0,
            session_counter: 0,
            allowlist: [MerchantEntry::default(); MAX_ALLOWLIST_LEN],
            allowlist_len: 0,
            bump: 255,
        };
        let mut vault_bytes = Vec::new();
        vault.try_serialize(&mut vault_bytes).unwrap();
        assert_eq!(vault_bytes.len(), 442);

        let session = SessionKey {
            vault: Pubkey::default(),
            session_pubkey: Pubkey::default(),
            agent_token_account: Pubkey::default(),
            is_active: true,
            is_paused: false,
            created_at: 0,
            expires_at: 0,
            killed_at: 0,
            swept_on_kill: 0,
            session_spent: 0,
            nonce: 0,
            bump: 255,
        };
        let mut session_bytes = Vec::new();
        session.try_serialize(&mut session_bytes).unwrap();
        assert_eq!(session_bytes.len(), 155);

        let escalation = EscalationRequest {
            vault: Pubkey::default(),
            session_key: Pubkey::default(),
            nonce: 0,
            amount: 0,
            pay_to: Pubkey::default(),
            reason_code: 0,
            v12_exploit: 0,
            status: 0,
            created_at: 0,
            expires_at: 0,
            bump: 255,
        };
        let mut escalation_bytes = Vec::new();
        escalation.try_serialize(&mut escalation_bytes).unwrap();
        assert_eq!(escalation_bytes.len(), 140);
    }
}
