# x402Shield Mobile — Product, Architecture & UI/UX Prototype Context

> **Source Web Prototype:** `/home/victor/antigravity/Untitled` (React 19 + TypeScript + Vite + Tailwind CSS v4)  
> **Original Stitch Design Artifact:** `/home/victor/antigravity/Untitled/design/Vault_Overview___Live_x402_Activity.html`

## 1. Product Summary
**x402Shield** is a non-custodial Solana Mobile payment firewall and biometric 2FA signer for autonomous AI agents making HTTP `402 Payment Required` (`x402`) API payments on Solana Devnet.

### Core Problem
Under HTTP x402, AI agents automatically pay APIs inline when receiving `HTTP 402`. Client-side spend caps inside an untrusted LLM runtime can be bypassed by prompt injections on scraped webpages, while wrapping payments inside custom smart-wallet CPIs breaks compatibility with unmodified `@x402/svm` facilitators.

### Core Architecture: Zero-Balance Ephemeral Drip + SPL Delegate Kill Switch
- **Zero Balance at Rest (USDC & SOL):** Treasury USDC (e.g., `50.00 USDC`) stays locked in an Anchor `PolicyVault` PDA controlled by the user's Solana Mobile Wallet Adapter (MWA) wallet. The agent's ephemeral hot keypair holds `0.00 USDC` and `0.00 SOL` at rest. The local `x402Shield` proxy sponsors `drip_exact` fees, and the `@x402/svm` facilitator acts as fee payer for merchant `TransferChecked` settlement.
- **Strict Trust Boundary:** The ephemeral hot keypair lives in the deterministic local proxy, never inside the LLM runtime.
- **On-Chain Pubkey Allowlist + Off-Chain Domain Mapping:** `PolicyVault` stores allowlisted merchant `payTo` Solana Base58 pubkeys (ATAs); the proxy and mobile app map them to human-readable merchant names/domains (e.g., `firecrawl-devnet.x402`).
- **In-Policy Fast Path (`$0.01 USDC` Firecrawl Scrape):**
  1. Agent hits Firecrawl x402 wrapper and receives `HTTP 402` (`$0.01 USDC`).
  2. Local proxy runs locked V12 static checks: strict SPL `TransferChecked` framing (blocking `ApproveChecked` spoofing), payload schema integrity, and `SIWx` origin binding.
  3. Proxy calls `vault::drip_exact(amount, pay_to_pubkey)` on Solana Devnet. Anchor validates per-tx cap (`$0.50`), rolling 1h velocity cap (`$5.00`), session active status, and `payTo` pubkey allowlist, then transfers `$0.01` to the agent ATA.
  4. Proxy signs a standard `@x402/svm` `TransferChecked` header, settles with the merchant, returns `200 OK` to the agent, and the agent ATA returns to `0.00 USDC`.
- **Attack Escalation Path (`$25.00 USDC` Prompt-Injection Attack):**
  1. Scraped page (`https://untrusted-blog.io/solana-yield-guide`) injects instructions redirecting the agent to `https://rogue-api.xyz/exfil` demanding `$25.00 USDC` with a `SIWx` origin mismatch.
  2. Pre-flight simulation fails on-chain with `PolicyViolation::ExceedsPerTxCap` (zero funds move). Proxy logs escalation via Supabase Realtime and holds the HTTP 402 retry loop for a **90-second** biometric window.
  3. Companion app presents a high-contrast **Review Payment / Transaction State Diff Card** with three MWA actions:
     - **Deny Payment (Safe Default):** Aborts the blocked request while keeping the agent session alive.
     - **`vault::kill_session` (Biometric On-Chain):** Sets `is_active = false` on `SessionKey` PDA and uses the `PolicyVault` PDA's SPL Token delegate authority to sweep any residual mid-flight dust back to the vault.
     - **`vault::approve_override` (Guarded Biometric On-Chain):** Releases a single one-time drip. **Hard-disabled whenever a V12 exploit (`ApproveChecked` spoof or `SIWx` origin mismatch) is detected**—permitted only for pure spend-cap or unallowlisted-merchant escalations.

### Solana Smart Contract Instructions (Rust / Anchor)
- PDAs: `PolicyVault`, `SessionKey`, `EscalationRequest`
- Instructions: `init_vault`, `update_policy`, `register_session`, `drip_exact`, `request_escalation`, `approve_override`, `kill_session`

---

## 2. Visual System & Strict Exclusions
- **Aesthetic:** Surgical security ops ("Linear meets a hardware wallet").
- **Color Tokens:**
  - Canvas: `#090B0E` (Obsidian)
  - Card Surface: `#12161C` with `1px solid #232A35` borders
  - Safe / Primary Accent: `#10B981` (Emerald)
  - Warning / Override: `#F59E0B` (Amber)
  - Threat / Blocked: `#EF4444` (Crimson) / `#991B1B` high-contrast banner with crisp `#FFFFFF` text
- **Typography:** `Plus Jakarta Sans` for UI labels & prose; `JetBrains Mono` (`tabular-nums`) for USDC amounts, Base58 Solana addresses/signatures, HTTP codes, and Anchor error names.
- **Strict Exclusions:** No Ethereum `0x` hex hashes, no Bitcoin UTXO terminology, no fabricated hardware attestation claims, no neon gradients, no decorative charts, no voice/audio features.

---

## 3. Screens & Implemented UX Enhancements (from Prototype)

### Dual Display Mode (`developerMode` toggle)
- **Simple View (Default):** Plain-language labels (`Protected Treasury`, `Agent Wallet · Always empty at rest`, `Trusted Services`, `Suspicious Charge Stopped`, `Blocked: Likely Prompt-Injection Attack`), with `?` inline help popovers explaining why the treasury is safe and why the agent wallet stays at `$0.00`.
- **Developer View:** Protocol terminology (`PolicyVault PDA`, `Agent Hot Key · ZERO AT REST`, `Allowlisted Merchant payTo Pubkeys`, `PolicyViolation::ExceedsPerTxCap`, raw HTTP `PAYMENT-REQUIRED` headers, Base58 PDAs).

### Screen 1: Vault Overview & Live Activity (`Vault` tab — `src/components/VaultScreen.tsx`)
- **Top Bar (`Header.tsx`):** `x402Shield` shield brand, desktop nav (`Vault`, `Alerts` with pending badge, `Policy`), and `Devnet · MWA` / `Mainnet · MWA` wallet drawer trigger.
- **Welcome Quick-Start Banner:** Dismissible prompt with a **30s Interactive Tour** (`WalkthroughModal`: 3 steps explaining vault custody, $0.01 auto-drip, and $25 attack blocking, ending with direct jump into inspecting the blocked attack).
- **Balance Pair:**
  - `Protected Treasury` / `PolicyVault PDA` (`$49.98 USDC`, limit `$0.50` per request)
  - `Agent Wallet` / `Agent Hot Key` (`$0.00 USDC`, `0.00 SOL`, `Always empty at rest` / `Mid-payment · Sweepable` when dust is in flight)
- **Quick Actions Row (below Treasury Balance):**
  - `Deposit` -> opens `VaultTransferModal` (`$5`, `$10`, `$25`, `$50` presets + custom USDC input)
  - `Withdraw` -> opens `VaultTransferModal` (`$5`, `$10`, `$25`, `Max` presets + balance check)
  - `Sync Vault` -> refreshes & verifies vault balance on active Solana cluster
- **Agent Status Strip:**
  - Shows `AI Agent #04 · Active | Paused | Revoked` + copyable Base58 session key (`7xKp...9mQz`).
  - **Pause / Resume** button (temporarily freezes agent spending without revoking the key) + **Kill** button (opens `KillSessionModal` confirming permanent revocation + SPL delegate dust sweep).
- **Pending Escalation Banner:** High-contrast alert card tapping straight into Screen 2 (`Review Blocked Payment`).
- **Demo / Simulator Trigger:** Opens `SimulatorDrawerModal` with 4 scenarios (`Normal API Payment $0.01`, `Prompt-Injection Attack $25.00`, `Legitimate Over-Limit Request $0.85`, `Mid-Payment Stall $0.01` to test dust sweeping).
- **Searchable Activity Feed:** Filter pills (`All`, `Paid`, `Blocked`), live text search across service names/websites/amounts, `Live` / `Paused` stream toggle, and tap-to-open `TransactionDetailModal` with expandable Solana & x402 technical details.

### Screen 2: Threat Escalation Diff Card (`ThreatEscalationModal.tsx`, fullscreen, no bottom nav)
- **Smart Hold Timer Header:** `Review Blocked Payment`, `$0.00 Left Your Wallet` / `HALTED ON-CHAIN`, countdown timer (`01:30` default) that **only ticks while reviewing**, plus **Pause/Resume** and **`+30s` extend** buttons.
- **2-Second Plain-English Threat Summary Banner:** High-contrast `#991B1B` card explaining *why* it was blocked (e.g., *"This request asked for $25.00 USDC (50x over your $0.50 limit) and tried to pay rogue-api.xyz, an unrecognized site with a spoofed identity signature."*) alongside `PolicyViolation::ExceedsPerTxCap` and `V12 Origin Mismatch`.
- **Agent Context Strip:** Active Task + Referring Webpage URL (`https://untrusted-blog.io/solana-yield-guide`).
- **Payment Details / Transaction State Diff:** `Vault Delta`, `Origin URL`, `Destination payTo ATA`, `Facilitator` (`@x402/svm · Devnet`), and `Base58 Session Ref`.
- **Collapsible Technical & Payload Details:** Captured prompt-injection vector + raw HTTP 402 `PAYMENT-REQUIRED` header.
- **Safe-Hierarchy Sticky Footer:**
  - Primary: `Deny Payment (Safe Default)` (`#10B981`)
  - Secondary: `Kill Agent & Revoke Key` (`#991B1B`)
  - Bottom: `Approve One-Time Payment` (`#F59E0B`, **visibly locked/disabled** when `v12Exploit !== 'none'`; opens `OverrideConfirmModal` for pure cap breaches).

### Screen 3: Session Killed & On-Chain Proof (`SessionKilledScreen.tsx`, fullscreen, no bottom nav)
- Confirms `REVOKED · is_active = false` (`Agent Stopped · Funds Safe`).
- 3-Step Execution Trace (`01 Threat Blocked` -> `02 Key Revoked` -> `03 Treasury Safe`).
- Summary rows: `Protected Treasury ($49.98 USDC Safe)`, `Funds Swept Back (+0.00 or +0.01 USDC)`, `Revoked Agent Key (7xKp...9mQz)`, and copyable Base58 `Solscan Devnet Tx` (`5nRt8...xQ2p`).
- Expandable Solana Devnet instruction log (`vault::kill_session`).
- Bottom actions: `Start Fresh AI Agent Session` (generates new Base58 ephemeral keypair) and `Return to Vault`.

### Screen 4: Policy Guardrails & V12 Firewall (`PolicyScreen.tsx`)
- **One-Tap Security Presets:**
  - `Strict` (`$0.25 / req`, `$2 / hr`)
  - `Balanced` (`$0.50 / req`, `$5 / hr`)
  - `Power Agent` (`$2.00 / req`, `$25 / hr`)
- **On-Chain Vault Rules (MWA Signature Required):** Per-request cap slider, rolling 1h velocity cap progress bar & buttons, plus a **sticky "Save & Sign via Wallet" bar** whenever limits have unsaved edits.
- **Trusted Services (Allowlisted Merchant `payTo` Pubkeys):** Active toggle (`Allowed` / `Paused`), remove button, **Quick-Add Verified Services** picker (`Pyth Price Feeds`, `Perplexity Search API`, `Birdeye Token Analytics`, `Switchboard Oracles`), and collapsible custom domain/Base58 pubkey form.
- **Built-In Scam & Exploit Shield (V12 Protocol Firewall):** Locked-on indicators for `Block ApproveChecked Spoofing` and `SIWx Origin Binding`.
- **Collapsible Advanced & Local Proxy Settings:** `Approval Wait Time` (`45s` / `90s` / `120s`) and pitch-only `Demo Red-Team Mode` toggle.

---

## 4. Core TypeScript Data Models (`src/types/x402.ts`)
- `SessionStatus = 'active' | 'paused' | 'killed'`
- `AlertStatus = 'pending' | 'denied' | 'killed' | 'overridden'`
- `V12ExploitType = 'none' | 'siwx_origin_mismatch' | 'approve_checked_spoof'`
- Key interfaces: `VaultState`, `AgentSession`, `PolicyConfig`, `AllowlistedMerchant`, `X402Transaction`, `EscalationAlert`, `X402PayloadDiff`, `KilledProofState`.
