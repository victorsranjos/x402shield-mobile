# x402Shield Mobile — Interactive Planning Roadmap

This roadmap is an **agenda of topics and critical questions**, NOT pre-made answers.
Work through one section ID at a time. Never skip comprehension checkpoints, and never lock a section until the user explicitly confirms.

> **Stitch UI Context (Already Scoped)**:
> Stitch Project: `x402Shield Solana Firewall App` (`projects/3219739261131231931`)
> 4 Mobile Screens:
> 1. `Vault Overview & Live x402 Activity`
> 2. `Out-of-Policy Threat Escalation — Transaction Diff Card`
> 3. `Policy Guardrails & V12 Protection`
> 4. `Session Killed & On-Chain Proof`

---

## Module 0 — System Mental Model & Trust Boundaries
*Goal: Make sure both co-builders share a crystal-clear picture of who talks to whom and who is allowed to trust what.*

- **`sec-01-trust-boundaries`**: **Trust Zones & Security Premises**
  - *Topics to explore*: The 4 layers (Untrusted AI Agent Runtime, Deterministic x402Shield Proxy, On-Chain Solana Policy Engine + Mobile MWA Signer, Supabase Realtime Bridge). What happens if the AI agent gets prompt-injected? What can it fake vs. what can it *never* fake?
  - *Concepts to check in on*: Process/trust boundaries, non-custodial vs. custodial, deterministic code vs. LLM reasoning.
  - *Critical questions to ask*: Which fields from the AI agent are display-only metadata vs. security-critical inputs? What is our threat model if Supabase is delayed or unreachable?

- **`sec-02-stack-and-screens-map`**: **Hybrid Stack & 4-Screen Data Map**
  - *Topics to explore*: Mapping each of the 4 Stitch screens to the exact data sources (on-chain RPC vs. Supabase Realtime vs. local MWA wallet state) so the mobile UI never lacks a field or relies on unsafe shortcuts.
  - *Concepts to check in on*: On-chain reads (RPC) vs. off-chain indexed reads (Postgres/Supabase), why blockchains aren't used for high-frequency UI feeds.

---

## Module 1 — Firewall Proxy (`@x402/svm` V2) & Demo Target Servers
*Goal: Define exact HTTP 402 handshakes, proxy endpoints, headers, and the 90-second escalation pause loop.*

- **`sec-03-http-402-protocol`**: **HTTP 402 Challenge & Payment Headers (`@x402/svm` V2)**
  - *Topics to explore*: Exact request/response flow when the agent hits a paywalled demo target server (Express + Firecrawl). Challenge headers, payment signature/payload headers, settlement confirmation headers, and how `@x402/svm` V2 formats Solana USDC payment requirements.
  - *When to invoke `protocol-researcher`*: Verify exact `@x402/svm` V2 header names and payload schema before locking.
  - *Concepts to check in on*: HTTP status codes (`200`, `402`, `403`, `408`/`504`), HTTP headers vs. JSON body, Base64/JSON encoding, USDC atomic units (6 decimals).
  - *Critical questions to ask*: How does the proxy verify that the target server's paywall address & amount haven't been tampered with by the agent?

- **`sec-04-proxy-endpoints`**: **x402Shield Proxy & Demo Server Endpoints**
  - *Topics to explore*: All proxy endpoints (agent-facing outbound proxy route, session status/health endpoints, demo target Express + Firecrawl routes). Request/response JSON shapes and error codes.
  - *Mandatory check*: Explicitly tag **every field and decision** with its trust origin (`UNTRUSTED_AGENT_RUNTIME`, `X402SHIELD_PROXY`, `SUPABASE_BRIDGE`, `SOLANA_ON_CHAIN`, `MOBILE_MWA_SIGNER`).
  - *Critical questions to ask*: How does the agent pass task/referrer context (e.g., why it wants to scrape a URL), and how do we prevent prompt-injected context from fooling the human on the mobile diff card?

- **`sec-05-escalation-pause-loop`**: **90-Second Escalation Pause & Retry State Machine**
  - *Topics to explore*: What happens step-by-step when `drip_exact` preflight simulation fails: creating the escalation, pausing the agent's HTTP request for up to 90 seconds, listening for MWA biometric approve/revoke, resuming payment vs. returning a hard `403`/timeout to the agent.
  - *Concepts to check in on*: Blocking/long-polling HTTP connections, state machines, timeouts, idempotency & race conditions.
  - *Critical questions to ask*: What if the human taps "Approve Override" at second 89 while the proxy times out at second 90? What if the agent fires 5 parallel requests while an escalation is already pending?

---

## Module 2 — On-Chain Policy Engine: Solana / Anchor Accounts & PDAs
*Goal: Nail every on-chain account struct, PDA seed, field type, and SPL Token delegation relationship.*

- **`sec-06-token-and-delegation-model`**: **USDC Vault, Agent ATA & SPL Token Delegate Architecture**
  - *Topics to explore*: Where the user's Devnet USDC actually lives, how the agent's ATA and/or vault token account is structured, how SPL Token `delegate` authority works (or vault PDA token authority), and why the human keeps non-custodial ownership.
  - *Concepts to check in on*: Wallet pubkey vs. Associated Token Account (ATA), SPL Token Mint & decimals, SPL Token `delegate` vs. `owner`, why revoking kills spending immediately.
  - *Critical questions to ask*: Does `PolicyVault` hold USDC directly in a vault ATA, or does a PDA act as an SPL Token delegate over the user's/agent's ATA? What are the security & UX trade-offs for `kill_session`?

- **`sec-07-pda-policy-vault`**: **Account Schema: `PolicyVault` PDA**
  - *Topics to explore*: Exact PDA seeds, bump, owner pubkey, mint pubkey, spending caps (per-tx, daily/windowed), allowlists/merchant constraints, rolling window timestamps, pause/kill flags, Rust types, and byte space calculation.
  - *Concepts to check in on*: Program Derived Addresses (PDAs), deterministic seeds + canonical bump, Rust fixed-size types (`Pubkey`, `u64`, `i64`, `bool`, `u8`), Anchor 8-byte discriminator & rent exemption.

- **`sec-08-pda-session-key`**: **Account Schema: `SessionKey` PDA**
  - *Topics to explore*: Exact PDA seeds, link to `PolicyVault`, ephemeral proxy/session signer pubkey, session-specific limits, expiry timestamp, active/revoked status, nonce/spend counter.
  - *Critical questions to ask*: Can a vault have multiple concurrent sessions or one active session at a time? What happens to an old `SessionKey` PDA after `kill_session` (closed for rent reclaim vs. kept as on-chain proof for Screen 4)?

- **`sec-09-pda-escalation-request`**: **Account Schema: `EscalationRequest` PDA**
  - *Topics to explore*: Exact PDA seeds, unique request ID / hash of the attempted payment (recipient, amount, merchant/endpoint hash), failure reason enum, expiry timestamp (matching or bounding the 90s proxy window), resolution status (`Pending`, `Approved`, `Rejected`, `Expired`), and on-chain linkage so `approve_override` can ONLY approve *that exact* payment.
  - *Critical questions to ask*: How do we prevent a compromised proxy from swapping the recipient address between `request_escalation` and execution after the user signs `approve_override`?

---

## Module 3 — On-Chain Policy Engine: Anchor Instructions & Simulation
*Goal: Specify every instruction's inputs, required accounts, signer checks, state transitions, and error codes.*

- **`sec-10-ix-vault-and-session`**: **Setup & Policy Instructions (`init_vault`, `update_policy`, `register_session`)**
  - *Topics to explore*: Who signs each instruction (human via MWA Seed Vault), input arguments, PDA init/constraints, emitted Anchor events.
  - *Concepts to check in on*: Instruction accounts list (`#[derive(Accounts)]`), `mut` vs. read-only accounts, `Signer<'info>`, Anchor `#[event]`.

- **`sec-11-ix-drip-and-simulation`**: **Autonomous Spend Instruction (`drip_exact`) & Preflight Simulation**
  - *Topics to explore*: Exact inputs, signer (session key held by deterministic proxy — NOT the LLM!), every on-chain guardrail check, exact-amount transfer semantics, how a failed preflight simulation cleanly classifies *why* a payment failed (cap exceeded, unverified merchant, daily limit hit, session revoked) to trigger escalation.
  - *Concepts to check in on*: Transaction simulation (`simulateTransaction`) vs. submitting on-chain, custom Anchor `#[error_code]` values, CPI (Cross-Program Invocation) to SPL Token Program.

- **`sec-12-ix-escalation-and-kill`**: **Human-in-the-Loop Instructions (`request_escalation`, `approve_override`, `kill_session`)**
  - *Topics to explore*: Who can call `request_escalation` (session key / proxy), who can call `approve_override` and `kill_session` (ONLY vault owner via MWA biometric signature), exact checks preventing replay or expired approvals, and how `kill_session` produces the verifiable on-chain proof shown in Stitch Screen 4.
  - *Critical questions to ask*: Does `approve_override` execute the USDC transfer atomically in the same transaction, OR flip a flag that lets the proxy execute `drip_exact` once? (Big architectural trade-off — talk this through carefully!)

---

## Module 4 — Off-Chain Realtime Bridge & Audit Log (Supabase)
*Goal: Design clean relational tables, Realtime channels, JSON event payloads, and safe RLS boundaries.*

- **`sec-13-supabase-tables`**: **Supabase PostgreSQL Schema & Constraints**
  - *Topics to explore*: Tables for vaults/sessions mirror, live x402 payment feed items, agent task/referrer context, escalation diff cards, and immutable audit logs. Primary keys, foreign keys, indexes, status enums, numeric precision (storing USDC raw `bigint` atomic units alongside/instead of floats!).
  - *Concepts to check in on*: Relational tables, primary & foreign keys, why money should NEVER be stored as floating-point (`float`), Row-Level Security (RLS), service-role key (proxy) vs. anon/user client (mobile app).

- **`sec-14-supabase-realtime-events`**: **Realtime Channels & JSON Event Payloads**
  - *Topics to explore*: Exact Supabase Realtime channels (Postgres Changes vs. Broadcast), subscription filters per vault/wallet, exact JSON payloads for: (a) live x402 payment feed row, (b) blocked escalation Transaction Diff Card, (c) session killed confirmation banner.
  - *Critical questions to ask*: What happens if the Android app was backgrounded when an escalation fired — how does it catch up without missing the 90-second window?

---

## Module 5 — End-to-End Flows & Cross-Stack Verification
*Goal: Trace every user journey from first byte to final biometric tap and run a full cross-layer consistency audit.*

- **`sec-15-e2e-flows-and-mwa`**: **End-to-End Sequence Flows & Android MWA Integration**
  - *Topics to explore*: Complete step-by-step data traces for:
    1. Happy-path autonomous x402 payment (`200` + live feed update)
    2. Out-of-policy escalation (`drip_exact` sim fail → `request_escalation` → 90s proxy pause → Supabase Realtime diff card → MWA biometric `approve_override` → resume)
    3. Emergency Kill Switch (`kill_session` via MWA biometric → session & delegate revoked → proxy returns `403` → on-chain proof on Screen 4)
  - *Concepts to check in on*: Solana Mobile Wallet Adapter (MWA) session/auth token, Seed Vault hardware biometric prompt, transaction construction on mobile vs. proxy.
  - *Final Gate*: Invoke `trust-boundary-auditor` for a full-document cross-layer consistency and security sign-off before locking `sec-15-e2e-flows-and-mwa`!
