pub mod constants;
pub mod error;
pub mod events;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use error::*;
pub use events::*;
pub use instructions::*;
pub use state::*;

declare_id!("8nfon4oqQ1EfKV8oGqTfyHRvQuuMQEBB6XdoDjoaoL1p");

#[program]
pub mod x402shield_vault {
    use super::*;

    pub fn init_vault(
        ctx: Context<InitVault>,
        per_tx_cap: u64,
        hourly_cap: u64,
        initial_allowlist: Vec<MerchantEntry>,
    ) -> Result<()> {
        crate::instructions::init_vault::handle_init_vault(
            ctx,
            per_tx_cap,
            hourly_cap,
            initial_allowlist,
        )
    }

    pub fn deposit_usdc(ctx: Context<DepositUsdc>, amount: u64) -> Result<()> {
        crate::instructions::deposit_usdc::handle_deposit_usdc(ctx, amount)
    }

    pub fn withdraw_usdc(ctx: Context<WithdrawUsdc>, amount: u64) -> Result<()> {
        crate::instructions::withdraw_usdc::handle_withdraw_usdc(ctx, amount)
    }

    pub fn update_policy(
        ctx: Context<UpdatePolicy>,
        per_tx_cap: u64,
        hourly_cap: u64,
        allowlist: Vec<MerchantEntry>,
    ) -> Result<()> {
        crate::instructions::update_policy::handle_update_policy(
            ctx,
            per_tx_cap,
            hourly_cap,
            allowlist,
        )
    }

    pub fn register_session(
        ctx: Context<RegisterSession>,
        session_pubkey: Pubkey,
        ttl_seconds: i64,
    ) -> Result<()> {
        crate::instructions::register_session::handle_register_session(
            ctx,
            session_pubkey,
            ttl_seconds,
        )
    }

    pub fn set_session_paused(ctx: Context<SetSessionPaused>, paused: bool) -> Result<()> {
        crate::instructions::set_session_paused::handle_set_session_paused(ctx, paused)
    }

    pub fn drip_exact(ctx: Context<DripExact>, amount: u64, pay_to: Pubkey) -> Result<()> {
        crate::instructions::drip_exact::handle_drip_exact(ctx, amount, pay_to)
    }

    pub fn request_escalation(
        ctx: Context<RequestEscalation>,
        amount: u64,
        pay_to: Pubkey,
        reason_code: u8,
        v12_exploit: u8,
    ) -> Result<()> {
        crate::instructions::request_escalation::handle_request_escalation(
            ctx,
            amount,
            pay_to,
            reason_code,
            v12_exploit,
        )
    }

    pub fn approve_override(ctx: Context<ApproveOverride>) -> Result<()> {
        crate::instructions::approve_override::handle_approve_override(ctx)
    }

    pub fn kill_session(ctx: Context<KillSession>) -> Result<()> {
        crate::instructions::kill_session::handle_kill_session(ctx)
    }
}
