# x402Shield Mobile — Front-End Client Planning Roadmap

Use this roadmap as a **guided agenda**, never as pre-made answers.
Work **one item at a time**:
1. Ask clarifying questions first (or confirm none are needed).
2. Explain any new React Native / Solana Mobile concepts in plain English + **calculated pause**.
3. Propose the structured spec + plain-English test cases.
4. Run `frontend-consistency-auditor` when appropriate, show a **Lock Preview**, and wait for explicit user confirmation before handing off to `client-spec-scribe`.

---

## Stitch Project Reference (Already Designed)

- **Stitch Project**: `x402Shield Solana Firewall App` (`projects/3219739261131231931`)
- **Screens**:
  1. `14b9e19041364945a8d90dd87d58dcff` — **Vault Overview & Live x402 Activity** (`Vault` tab)
  2. `de6ee2e72b8141c0a8e11419791b88a4` — **Out-of-Policy Threat Escalation — Transaction Diff Card** (`Review Payment` fullscreen Diff Card modal & `Alerts` pending escalation context)
  3. `39a1bfc6e25c4c10961412e230752138` — **Policy Guardrails & V12 Protection** (`Policy` tab)
  4. `b0465c8cc49544e7ab75de26e2c7cdec` — **Session Killed & On-Chain Proof** (`Session Revoked` fullscreen on-chain proof screen)

Use `stitch-ui-inspector` to read exact visual structure, labels, and controls from any Stitch screen right before planning that screen and its components.

---

## Phase 0 — Visual System, Navigation Architecture & Master Inventory

1. **`fe-01-visual-system`**: **Surgical Security-Ops Design System & Shared Primitives**
   - Color tokens (`#090B0E` obsidian background, `#12161C` cards, `1px solid #232A35` borders, emerald `#10B981`, amber `#F59E0B`, crimson `#EF4444`), typography (`Inter` + `JetBrains Mono` for numbers/addresses/tx hashes), spacing, border radii, Base58 address pills, status badges, and trust-warning badges for `UNTRUSTED_AGENT_RUNTIME` strings.
   - Plain-English concepts to check in on: *Design tokens / theme file*, *reusable primitive components*, *tabular/monospace formatting for money & addresses*.

2. **`fe-02-nav-and-inventory`**: **App Shell, Navigation Tree & Master Screen/Modal Inventory**
   - Decide the exact top-level navigation structure: Bottom Tabs (`Vault`, `Alerts`, `Policy`) vs. Native Stack vs. Fullscreen Modals (`Review Payment` Diff Card, `Session Revoked` on-chain proof) + MWA Wallet Connection / Onboarding / Disconnected / No-Vault states.
   - Produce the **master inventory** of screens, tabs, modals, and shared components so we have a clear checklist to walk through one by one.
   - Plain-English concepts to check in on: *Navigation Stack vs. Tab Navigator vs. Fullscreen Modal*, *Auth/Wallet gate before showing tabs*, *Global Alert Listener*.

---

## Phase 1 — Onboarding & MWA Wallet Connection States

*(Confirm exact screens/states during `fe-02-nav-and-inventory`, then design each one-by-one + its components one-by-one)*

- Wallet Disconnected / Connect via Solana Mobile Wallet Adapter (MWA) screen
- No Active Vault / Initial Setup or Empty State (when user wallet has no `PolicyVault` PDA yet)
- Reconnecting / RPC or Supabase Degraded Banner (global overlay/banner rules)

---

## Phase 2 — `Vault` Tab (`Vault Overview & Live x402 Activity`)

1. **Screen-Level Spec** (`fe-screen-vault`): layout, scroll behavior, pull-to-refresh, data sources (Solana Devnet RPC + Supabase Realtime + local state), loading/empty/error states, plain-English test cases.
2. **Component-by-Component** (exact list confirmed from Stitch `14b9e19041364945a8d90dd87d58dcff` + `fe-02`):
   - Top header / Network badge (`Solana Devnet`) / Wallet pill / `ALERTS` badge or pending-escalation banner
   - Vault & Treasury Balance Card / Agent Ephemeral Key (`0.00 USDC · 0.00 SOL` at rest) + Emergency `Kill` trigger
   - Rolling 1h Spend Velocity & Session Status Card
   - Live x402 Activity Feed (filter/list + individual Feed Row component, status pills, Solscan links, unverified task/referrer tags)
   - `Demo Red-Team Mode` toggle & revealed controls (if present on Vault or shared header — confirm placement!)

---

## Phase 3 — `Alerts` Tab & Fullscreen `Review Payment` Diff Card Modal

1. **`Alerts` Tab Screen-Level Spec** (`fe-screen-alerts`) + its components one-by-one:
   - Pending escalation banner / active queue card vs. calm "Zero Active Threats" empty state + historical blocked/resolved alerts list
   - `ALERTS` tab badge visibility & count logic
2. **Fullscreen `Review Payment` Diff Card Modal** (`fe-modal-review-payment`, Stitch `de6ee2e72b8141c0a8e11419791b88a4`) + its components one-by-one:
   - Modal trigger rules (auto-open via Supabase Realtime when app is foregrounded vs. tap from `Alerts` tab/banner)
   - 90-second `HTTP HOLD` countdown timer & exact expiry behavior
   - Threat / Policy Breach Header + V12 violation callout (`ApproveChecked` spoof or `SIWx` origin mismatch vs. pure spend-cap breach)
   - Transaction Diff Card (verified `X402SHIELD_PROXY` authentic 402 price & `payTo` ATA vs. clearly tagged `UNTRUSTED_AGENT_RUNTIME` `x-agent-task` / `x-agent-referrer` context)
   - Action Bar:
     - `Approve One-Time Override` (MWA biometric `approve_override`, **hard-disabled/locked** on V12 violations!)
     - `Deny Payment` (off-chain abort keeping session alive)
     - `Kill Session & Revoke Key` (MWA biometric `kill_session`)

---

## Phase 4 — Fullscreen `Session Revoked` On-Chain Proof Screen

1. **Screen/Modal Spec** (`fe-modal-session-revoked`, Stitch `b0465c8cc49544e7ab75de26e2c7cdec`):
   - Triggered immediately after confirmed MWA `kill_session` transaction (or viewable for a revoked session)
2. **Component-by-Component**:
   - Revocation Confirmation Header & `is_active = false` status badge
   - Dust Clawback / SPL Delegate Sweep Proof Card (before/after balances, swept amount)
   - On-Chain Transaction Signature Pill & Solscan Devnet deep link
   - Primary CTA: `Provision New Ephemeral Session` (MWA biometric `register_session` flow) / Return to Vault

---

## Phase 5 — `Policy` Tab (`Policy Guardrails & V12 Protection`)

1. **Screen-Level Spec** (`fe-screen-policy`, Stitch `39a1bfc6e25c4c10961412e230752138`):
   - Comparing committed on-chain `PolicyVault` values vs. local unsaved form edits (dirty state tracking!)
2. **Component-by-Component**:
   - Per-Transaction Spend Cap control
   - Rolling 1-Hour Velocity Cap control
   - Verified `payTo` ATA / Merchant Allowlist manager (add/remove/display pills)
   - V12 Protocol Protection toggles/indicators (`TransferChecked`-only, `SIWx` origin binding — clearly noting which rules are immutable on-chain vs. configurable)
   - `Sign Policy Update via MWA` CTA (disabled when clean/invalid, MWA biometric `update_policy` + post-confirmation RPC refresh)
   - `Demo Red-Team Mode` toggle & revealed attack-simulation controls (confirm exact placement & behavior)

---

## Phase 6 — Cross-Screen Sync, Degraded States & End-to-End Test Journeys

1. **`fe-e2e-data-and-sync-lifecycle`**: Global client data-sync & error-handling architecture (Solana RPC refresh after MWA confirm, Supabase Realtime reconnect/catch-up after Android backgrounding, degraded mode UI feedback).
2. **`fe-e2e-test-journeys`**: Plain-English End-to-End Test Plan covering at minimum:
   - **Journey 1**: `$0.01` Firecrawl fast path (autonomous in-policy `drip_exact` → live feed row → Solscan link)
   - **Journey 2**: `$25.00` prompt-injection escalation (90s `HTTP HOLD` → Realtime Diff Card → `Approve One-Time Override` OR `Deny Payment`)
   - **Journey 3**: V12 exploit lockout (`ApproveChecked` spoof or `SIWx` origin mismatch → `Approve One-Time Override` hard-disabled → `Deny` or `Kill`)
   - **Journey 4**: Mid-drip dust clawback (`Kill Session & Revoke Key` → MWA biometric → `is_active = false` + SPL Delegate sweep → `Session Revoked` proof screen → `Provision New Ephemeral Session`)
   - **Journey 5**: Solscan Devnet proof links, 90s timer expiration, and offline/reconnecting edge cases.
