use anchor_lang::prelude::*;

#[constant]
pub const POLICY_VAULT_SEED: &[u8] = b"policy_vault";

#[constant]
pub const SESSION_KEY_SEED: &[u8] = b"session_key";

#[constant]
pub const ESCALATION_SEED: &[u8] = b"escalation";

#[constant]
pub const DEVNET_USDC_MINT_STR: &str = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

pub const DEVNET_USDC_MINT: Pubkey = pubkey!("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");

#[constant]
pub const USDC_DECIMALS: u8 = 6;

#[constant]
pub const DEFAULT_PER_TX_CAP: u64 = 500_000;

#[constant]
pub const DEFAULT_HOURLY_CAP: u64 = 5_000_000;

#[constant]
pub const WINDOW_SECONDS: i64 = 3_600;

#[constant]
pub const ESCALATION_TTL_SECONDS: i64 = 195;

#[constant]
pub const MAX_ALLOWLIST_SLOTS: u8 = 8;

pub const MAX_ALLOWLIST_LEN: usize = 8;

pub const ESCALATION_STATUS_PENDING: u8 = 0;
pub const ESCALATION_STATUS_APPROVED_EXECUTED: u8 = 1;
pub const ESCALATION_STATUS_REJECTED: u8 = 2;
pub const ESCALATION_STATUS_EXPIRED: u8 = 3;

pub const REASON_EXCEEDS_PER_TX_CAP: u8 = 0;
pub const REASON_EXCEEDS_HOURLY_CAP: u8 = 1;
pub const REASON_MERCHANT_NOT_ALLOWLISTED: u8 = 2;
pub const REASON_MERCHANT_PAUSED: u8 = 3;
pub const REASON_V12_EXPLOIT: u8 = 4;

pub const V12_NONE: u8 = 0;
pub const V12_SIWX_ORIGIN_MISMATCH: u8 = 1;
pub const V12_APPROVE_CHECKED_SPOOF: u8 = 2;
