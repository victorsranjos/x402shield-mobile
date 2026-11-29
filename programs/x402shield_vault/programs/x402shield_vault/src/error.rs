use anchor_lang::prelude::*;

#[error_code]
pub enum PolicyViolation {
    #[msg("Session key has been permanently revoked or is not the active vault session")]
    SessionRevoked,
    #[msg("Session key is currently paused by the vault owner")]
    SessionPaused,
    #[msg("Session key has expired")]
    SessionExpired,
    #[msg("Amount must be greater than zero")]
    InvalidAmount,
    #[msg("Agent token account is missing PolicyVault SPL delegate or has insufficient delegated allowance")]
    MissingOrInsufficientDelegate,
    #[msg("Agent token account holds residual USDC dust and must be zero before dripping")]
    AgentHasResidualDust,
    #[msg("Requested amount exceeds PolicyVault per-transaction cap")]
    ExceedsPerTxCap,
    #[msg("Requested amount exceeds PolicyVault rolling 1-hour velocity cap")]
    ExceedsHourlyCap,
    #[msg("Merchant payTo wallet is not in the PolicyVault allowlist")]
    MerchantNotAllowlisted,
    #[msg("Merchant payTo wallet is currently paused in the PolicyVault allowlist")]
    MerchantPaused,
    #[msg("PolicyVault USDC balance is insufficient for the requested transfer")]
    InsufficientVaultBalance,
    #[msg("Invalid escalation parameters: reason_code/v12_exploit mismatch or out of range")]
    InvalidEscalationParams,
    #[msg("Escalation request is no longer pending")]
    EscalationNotPending,
    #[msg("Override is strictly forbidden for V12 protocol exploits")]
    V12OverrideForbidden,
    #[msg("Escalation request exceeded its 195-second on-chain approval window")]
    EscalationExpired,
    #[msg("Invalid policy parameters: check caps, allowlist length, default pubkeys, or duplicates")]
    InvalidPolicyParams,
    #[msg("Invalid session parameters: check session pubkey or positive TTL")]
    InvalidSessionParams,
    #[msg("An active session already exists on this PolicyVault; kill it before registering a new one")]
    ActiveSessionExists,
    #[msg("Invalid USDC mint: expected 6 decimals")]
    InvalidMint,
    #[msg("Token account does not match expected mint, owner, or deterministic ATA")]
    InvalidTokenAccount,
    #[msg("Arithmetic overflow")]
    MathOverflow,
}
