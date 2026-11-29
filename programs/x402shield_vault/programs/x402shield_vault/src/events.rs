use anchor_lang::prelude::*;

#[event]
pub struct VaultInitialized {
    pub vault: Pubkey,
    pub owner: Pubkey,
    pub per_tx_cap: u64,
    pub hourly_cap: u64,
}

#[event]
pub struct VaultDeposited {
    pub vault: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
}

#[event]
pub struct VaultWithdrawn {
    pub vault: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
}

#[event]
pub struct PolicyUpdated {
    pub vault: Pubkey,
    pub per_tx_cap: u64,
    pub hourly_cap: u64,
    pub allowlist_len: u8,
}

#[event]
pub struct SessionRegistered {
    pub vault: Pubkey,
    pub session_key: Pubkey,
    pub session_pubkey: Pubkey,
    pub expires_at: i64,
}

#[event]
pub struct SessionPauseToggled {
    pub vault: Pubkey,
    pub session_key: Pubkey,
    pub is_paused: bool,
}

#[event]
pub struct DripExecuted {
    pub vault: Pubkey,
    pub session_key: Pubkey,
    pub amount: u64,
    pub pay_to: Pubkey,
    pub hourly_spent: u64,
}

#[event]
pub struct EscalationRequested {
    pub vault: Pubkey,
    pub session_key: Pubkey,
    pub escalation: Pubkey,
    pub nonce: u64,
    pub amount: u64,
    pub pay_to: Pubkey,
    pub reason_code: u8,
    pub v12_exploit: u8,
    pub expires_at: i64,
}

#[event]
pub struct OverrideApproved {
    pub vault: Pubkey,
    pub session_key: Pubkey,
    pub escalation: Pubkey,
    pub amount: u64,
    pub pay_to: Pubkey,
}

#[event]
pub struct SessionKilled {
    pub vault: Pubkey,
    pub session_key: Pubkey,
    pub session_pubkey: Pubkey,
    pub swept_amount: u64,
    pub killed_at: i64,
}
