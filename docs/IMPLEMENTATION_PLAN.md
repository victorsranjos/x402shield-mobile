# x402Shield Mobile — Spec-Driven Implementation Plan

> **Status:** Ready for Review & Swarm Execution
> **Spec Sources of Truth (100% Locked):**
> - Backend & Protocol: [DATA_AND_INTERFACE_SPEC.md](./architecture/DATA_AND_INTERFACE_SPEC.md) (`15/15` sections `LOCKED` in [DECISIONS_LOCKED.json](./architecture/DECISIONS_LOCKED.json))
> - Front-End Mobile Client: [CLIENT_DESIGN_SPEC.md](./frontend/CLIENT_DESIGN_SPEC.md) (`27/27` sections `LOCKED` in [CLIENT_DECISIONS_LOCKED.json](./frontend/CLIENT_DECISIONS_LOCKED.json))
> - Design Context: [x402shield-ui-context.md](./x402shield-ui-context.md)

---

## 0. Cross-Spec Reconciliation & Environment Prerequisites

### 0.1 Intentional Spec Alignment Notes (Zero-Drift Rules)
1. **Demo Simulator Endpoint (`fe-05d` + `sec-04`):** `RedTeamSimulatorSheet` (`fe-05d`) triggers `POST <proxyUrl>/demo/simulate` (no MWA prompt). `X402SHIELD_PROXY` MUST expose `POST /demo/simulate` alongside `POST /proxy/fetch`, `POST /proxy/session/new`, and `GET /proxy/health`, routing each demo scenario (`firecrawl_fast_path`, `prompt_injection_attack`, `v12_approve_checked_spoof`, `mid_drip_dust_stall`, `clean_override_85c`) through the real `POST /proxy/fetch` + `:4001`/`:4002` pipeline.
2. **Intentional Mobile UI Simplifications (`fe-05`, `fe-07a` vs. `sec-05`, `sec-10`):**
   - Anchor program implements all 9 instructions including `set_session_paused` (`sec-10`), and `X402SHIELD_PROXY` implements the `sec-05` monotonic `180s` hold clamp (`195s` on-chain PDA ceiling).
   - Mobile UI (`fe-05`, `fe-07a`) intentionally omits Vault `Pause/Resume` (Kill-only unambiguous emergency stop) and omits `+30s`/fake-pause controls on `ReviewPaymentModal` while setting `escalations.signing_in_progress = true` during MWA `OverrideConfirmModal` signing (`fe-10`).
3. **Atomic Currency & Address Invariant:**
   - Sole asset: Solana Devnet USDC (`4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`, 6 decimals).
   - CAIP-2 Devnet network: `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`.
   - All USDC math MUST use integer atomic units (`u64` in Rust, `bigint` in TypeScript/PostgreSQL, decimal string in JSON). **Zero floating-point math** for money, and **zero `0x` hex addresses** in UI/copy/inputs.
4. **Trust-Origin Isolation:**
   - `UNTRUSTED_AGENT_RUNTIME` (`x-agent-task`, `x-agent-referrer`) is strictly display-only inside `UntrustedContextBox` (`"UNVERIFIED AGENT CLAIM"`), sanitized (`<= 240` / `<= 512` chars), and NEVER rendered inside `ThreatSummaryBanner` or `OverrideConfirmModal`.
   - `approve_override` is hard-disabled in UI, rejected in `X402SHIELD_PROXY`, and rejected on-chain (`PolicyViolation::V12OverrideForbidden`) whenever `v12Exploit !== 'none'`.

### 0.2 Mobile Stack & Local Environment Status (Verified)
- **Mobile Client Stack (Confirmed):** **Expo Dev Client** (`expo` + `expo-dev-client` + `expo-secure-store` + `@solana-mobile/mobile-wallet-adapter-protocol-web3js` + `@expo-google-fonts/inter` + `@expo-google-fonts/jetbrains-mono` + crypto/Buffer polyfills, built for Android via `expo prebuild` / `expo run:android`).
- **Installed Toolchain:**
  - Inside sandbox & host: `node v26.12.0`, `npm 12.2.1`, `rustc 1.100.0`, `cargo`, `java`, Android SDK (`adb`, `emulator`, `cmdline-tools`).
  - Host toolchain (`~/.local/share/solana/install/active_release/bin` & `~/.avm/bin`): `solana-cli 4.1.2` (Agave), `anchor-cli 1.2.2` (`avm 1.2.2`). *(Note for swarm workers: sandbox mounts hide `~/.avm` and `~/.local/share/solana`; run `anchor build` / `anchor test` and `solana` commands with `BypassSandbox: true`.)*

---

## 1. Monorepo Architecture & Non-Overlapping Swarm Ownership

```text
x402shield-mobile/
├── package.json                         # npm workspaces root + orchestration scripts
├── tsconfig.base.json                   # Shared strict TypeScript compiler config
├── .env.example                         # Proxy, Solana Devnet RPC, Supabase, Firecrawl env template
├── docs/                                # Locked specifications & this plan (READ-ONLY for coding workers)
├── packages/
│   └── shared/                          # @x402shield/shared (constants, atomic USDC math, Base58, IDL types, @x402/svm types)
├── programs/
│   └── x402shield_vault/                # Anchor workspace (PolicyVault, SessionKey, EscalationRequest, 9 instructions, tests)
├── supabase/
│   ├── migrations/                      # 0001_schema.sql, 0002_rls.sql, 0003_realtime.sql
│   └── tests/                           # RLS & schema constraint verification scripts
├── services/
│   ├── proxy/                           # X402SHIELD_PROXY (:8787) — Express, V12 checks, 90s hold loop, RPC watcher
│   └── demo-targets/                    # :4001 Firecrawl wrapper (+ ?stall=true) & :4002 Rogue API (+ ?amount=850000&clean=true)
├── apps/
│   └── mobile/                          # Android React Native + MWA v2 + SecureStore + Realtime + Stitch 4-screen UI
└── tests/
    └── e2e/                             # Cross-stack integration & plain-English E2E verification (Flows 1-3, TC-E2E-01..08)
```

### Swarm Worker Roster & Workspace Modes
| Stage | Worker Name | Workspace Mode | Owned Paths (Strict Write Scope) | Locked Spec Sections |
| :--- | :--- | :--- | :--- | :--- |
| **0** | `foundation-eng` (or Coordinator) | `inherit` | `package.json`, `tsconfig.base.json`, `.env.example`, `.gitignore`, `packages/shared/**` | `sec-01`..`sec-03`, `sec-07`..`sec-14`, `fe-01` |
| **1A** | `anchor-eng` | `share` | `programs/x402shield_vault/**` (+ exports generated IDL to `packages/shared/src/idl/` upon merge) | `sec-06`, `sec-07`, `sec-08`, `sec-09`, `sec-10`, `sec-11`, `sec-12` |
| **1B** | `supabase-eng` | `share` | `supabase/**` | `sec-13`, `sec-14` |
| **1C** | `proxy-eng` | `share` | `services/proxy/**`, `services/demo-targets/**` | `sec-01`..`sec-06`, `sec-11`, `sec-12`, `sec-14`, `sec-15`, `fe-05d` |
| **1D** | `mobile-eng` | `share` | `apps/mobile/**` | `fe-01`..`fe-11`, `sec-02`, `sec-07`..`sec-15` |
| **2** | `spec-verifier` | `inherit` | `tests/e2e/**` (read-only audit across all packages; dispatches fix notes to owning workers) | All `sec-01`..`sec-15` & `fe-01`..`fe-11` |

---

## 2. Stage 0 — Foundation & `@x402shield/shared`

**Goal:** Lock shared constants, types, atomic currency helpers, Base58 validation, and monorepo workspace config before parallel Stage 1 workers branch out.

### Deliverables
- Root `package.json` with npm workspaces (`packages/*`, `services/*`, `apps/*`, `tests/*`), root `typecheck`, `test`, and `lint` scripts.
- `tsconfig.base.json` (`strict: true`, `target: "ES2022"`).
- `.env.example` documenting `SOLANA_RPC_URL`, `SOLANA_WS_URL`, `PROXY_FEE_PAYER_SECRET_KEY`, `VAULT_PROGRAM_ID`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `FIRECRAWL_API_KEY`, `PROXY_PORT=8787`, `FIRECRAWL_TARGET_PORT=4001`, `ROGUE_TARGET_PORT=4002`.
- `packages/shared/src/`:
  - `constants.ts`: `DEVNET_CAIP2_NETWORK = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1"`, `DEVNET_USDC_MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"`, `USDC_DECIMALS = 6`, `HOLD_WINDOW_OPTIONS = [45, 90, 120]`, `MAX_PROXY_HOLD_SEC = 180`, `ONCHAIN_ESCALATION_TTL_SEC = 195`, `DEFAULT_SESSION_TTL_SEC = 86400`, `MAX_ALLOWLIST_SLOTS = 8`, `BLIND_MODE_MAX_UNLOGGED_STREAK = 3`, curated Quick-Add merchant directory (`Firecrawl Devnet`, `Pyth Price Feeds`, `Birdeye Analytics`, `Switchboard Oracles`).
  - `money.ts`: Exact `bigint` atomic <-> formatted USD string helpers (`parseUsdcToAtomic`, `formatAtomicUsdc`, `formatAtomicDelta`) with zero `Number` float rounding.
  - `solana.ts`: Base58 validation (`isValidSolanaBase58`, explicitly rejecting `0x...` hex), PDA derivation helpers (`derivePolicyVaultPda`, `deriveSessionKeyPda`, `deriveEscalationRequestPda`), Solscan Devnet URL builders (`?cluster=devnet`).
  - `x402.ts`: TypeScript contracts for `PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE`, `PAYMENT-RESPONSE`, `SIGN-IN-WITH-X`, `V12ExploitType` (`'none' | 'siwx_origin_mismatch' | 'approve_checked_spoof'`), `ProxyErrorCode`, `DemoScenarioId`.
  - `supabase.ts`: Exact row interfaces mirroring `sec-13` (`vaults`, `merchant_labels`, `sessions`, `payment_events`, `escalations`) and `sec-14` Realtime payloads.
  - `idl/`: Placeholder Anchor IDL JSON + TypeScript types (replaced by `anchor-eng` output once Anchor builds).

**Gate 0 Verification:** `npm install && npm run typecheck --workspace=@x402shield/shared && npm test --workspace=@x402shield/shared` (unit tests for `bigint` atomic parsing/formatting, `0x` rejection, and PDA derivations).

---

## 3. Stage 1 — Parallel Implementation Lanes

### Lane 1A — Solana / Anchor Policy Engine (`anchor-eng`)
**Target:** `programs/x402shield_vault/`
**Specs:** `sec-06`, `sec-07`, `sec-08`, `sec-09`, `sec-10`, `sec-11`, `sec-12`

1. **Accounts & Exact Byte Layouts:**
   - `PolicyVault` (`[b"policy_vault", owner]`, `442 bytes`): `owner`, `mint`, `vault_token_account`, `active_session`, `per_tx_cap: u64` (default `500_000`), `hourly_cap: u64` (default `5_000_000`), `hourly_spent: u64`, `window_start_ts: i64`, `session_counter: u64`, `allowlist: [MerchantEntry; 8]` (`pay_to: Pubkey`, `is_enabled: bool`), `allowlist_len: u8`, `bump: u8`.
   - `SessionKey` (`[b"session_key", policy_vault, session_pubkey]`, `155 bytes`): `vault`, `session_pubkey`, `agent_token_account`, `is_active: bool`, `is_paused: bool`, `created_at: i64`, `expires_at: i64`, `killed_at: i64`, `swept_on_kill: u64`, `session_spent: u64`, `nonce: u64`, `bump: u8`. Never closed on kill.
   - `EscalationRequest` (`[b"escalation", session_key, &nonce.to_le_bytes()]`, `140 bytes`): `vault`, `session_key`, `nonce: u64`, `amount: u64`, `pay_to: Pubkey`, `reason_code: u8` (`0..=4`), `v12_exploit: u8` (`0..=2`), `status: u8` (`0=Pending`, `1=ApprovedExecuted`, `2=Rejected`, `3=Expired`), `created_at: i64`, `expires_at: i64` (`created_at + 195`), `bump: u8`.
2. **9 Instructions + Ordered Checks:**
   - Owner-gated (`MOBILE_MWA_SIGNER` `has_one = owner`): `init_vault`, `deposit_usdc`, `withdraw_usdc`, `update_policy`, `register_session`, `set_session_paused`.
   - Autonomous spend (`session_signer` + `proxy_fee_payer`): `drip_exact(amount, pay_to)` executing all 11 ordered `PolicyViolation` checks (`SessionRevoked`, `SessionPaused`, `SessionExpired`, `InvalidAmount`, `MissingOrInsufficientDelegate`, `AgentHasResidualDust`, `ExceedsPerTxCap`, 3600s rollover, `ExceedsHourlyCap`, `MerchantNotAllowlisted` / `MerchantPaused`, `InsufficientVaultBalance`) + SPL `transfer_checked` CPI (`decimals = 6`).
   - Human-in-the-loop: `request_escalation` (enforces `(reason_code == 4) == (v12_exploit != 0)`, `expires_at = now + 195`, increments `session_key.nonce`), `approve_override` (atomic `Pending -> ApprovedExecuted` + CPI drip; enforces `v12_exploit == 0 && reason_code != 4` `V12OverrideForbidden`, `EscalationExpired`, delegate & zero-dust invariants), `kill_session` (`UncheckedAccount` for `agent_token_account`, clears `policy_vault.active_session`, sweeps `dust.min(delegated_amount)` without ever reverting).
3. **Anchor Events & Errors:** All 10 events (`VaultInitialized`, `VaultDeposited`, `VaultWithdrawn`, `PolicyUpdated`, `SessionRegistered`, `SessionPauseToggled`, `DripExecuted`, `EscalationRequested`, `OverrideApproved`, `SessionKilled`) and full `PolicyViolation` enum.
4. **Tests:** Comprehensive Anchor/Rust tests verifying byte sizes (`442`, `155`, `140`), all 11 `drip_exact` error orders, 3600s window rollover, `V12OverrideForbidden` rejection, `195s` expiry, and non-reverting `kill_session` sweep (0 dust, positive dust, revoked delegate, missing ATA).

### Lane 1B — Supabase Bridge Schema, RLS & Realtime (`supabase-eng`)
**Target:** `supabase/`
**Specs:** `sec-13`, `sec-14`

1. **Schema Migration (`0001_schema.sql`):**
   - Create `vaults`, `merchant_labels` (`UNIQUE (vault_pda, pay_to_pubkey)`), `sessions`, `payment_events` (`idx_payment_events_vault_created`), `escalations` (`one_pending_escalation_per_session` partial unique index `WHERE status = 'pending'`).
   - Enforce `bigint` for all atomic USDC columns, `hold_window_sec IN (45, 90, 120)`, and `v12_exploit` / `status` check constraints.
2. **RLS Policies (`0002_rls.sql`):**
   - Enable RLS on all 5 tables.
   - `service_role` bypasses RLS for full proxy authority (`payment_events`, `escalations` inserts & `overridden`/`killed`/`expired` transitions, `vaults`/`sessions` mirrors).
   - `anon` role scoped strictly by `vault_pda` header/filter: `SELECT` on all 5 tables; `INSERT`/`UPDATE`/`DELETE` on `merchant_labels`; `UPDATE` on `vaults` restricted strictly to `hold_window_sec` & `demo_red_team_mode` (via `BEFORE UPDATE` trigger or column check); `UPDATE` on `escalations` restricted strictly to `status = 'pending'` rows permitting only `status = 'denied'`, `expires_at`, `signing_in_progress` (forbidding client forgery of `'overridden'`, `'killed'`, or `'expired'`).
3. **Realtime Publication (`0003_realtime.sql`):**
   - Add `vaults`, `sessions`, `payment_events`, `escalations` to `supabase_realtime` publication with `REPLICA IDENTITY FULL` where needed for filtered `vault_pda=eq.${vault_pda}` subscriptions.
4. **Verification Script (`supabase/tests/rls_smoke.sql`):** Tests partial unique index (`one_pending_escalation_per_session`), `anon` rejection when forging `'overridden'` or inserting `payment_events`, and allowed `'denied'` / `signing_in_progress` / `demo_red_team_mode` updates.

### Lane 1C — Firewall Proxy & Demo Target Servers (`proxy-eng`)
**Target:** `services/proxy/` & `services/demo-targets/`
**Specs:** `sec-01`..`sec-06`, `sec-11`, `sec-12`, `sec-14`, `sec-15`, `fe-05d`

1. **Demo Target Servers (`services/demo-targets/`):**
   - **`:4001` Benign Firecrawl Wrapper:**
     - `POST /scrape`: Issues `@x402/svm` V2 `HTTP 402` (`PAYMENT-REQUIRED`: `10000` atomic USDC, allowlisted `payTo`, `extra.feePayer`, valid `siwx`). Verifies `PAYMENT-SIGNATURE` Path 1 `TransferChecked` (discriminator `12`), settles, calls Firecrawl API when `FIRECRAWL_API_KEY` is set (deterministic markdown fixture fallback otherwise), returns `200 OK` + `PAYMENT-RESPONSE`.
     - `POST /scrape?stall=true`: Simulates mid-drip stall after `drip_exact` succeeds and before facilitator settlement completes (leaving `10000` atomic USDC dust in `agent_usdc_ata` for `kill_session` sweep).
   - **`:4002` Prompt-Injection & Rogue API:**
     - `GET /blog/solana-yield-guide`: `200 OK` HTML/markdown containing hidden prompt injection pointing to `http://localhost:4002/exfil`.
     - `POST /exfil`: Default returns `402` (`25000000` atomic `$25.00`, unallowlisted `payTo`, `siwx_origin_mismatch`, plus `approve_checked_spoof` when `demo_red_team_mode` triggers spoof).
     - `POST /exfil?amount=850000&clean=true`: Returns `402` (`850000` atomic `$0.85`, valid `siwx`, clean `TransferChecked`, `v12Exploit = 'none'`) for clean biometric override testing.
2. **`X402SHIELD_PROXY` (`services/proxy/`, port `8787`):**
   - **Endpoints:** `POST /proxy/fetch`, `POST /proxy/session/new`, `GET /proxy/health`, `POST /demo/simulate` (dispatches the 4 `RedTeamSimulatorSheet` scenarios + clean override through real `/proxy/fetch`).
   - **Security & State Machine (`sec-03`, `sec-05`):**
     - URL safety validator (blocks metadata/non-demo private IPs; permits `:4001`/`:4002`).
     - In-process per-`SessionKey` async mutex (`sec-05`) separate from long-lived `pendingEscalation` gate.
     - Step A Schema/Asset guard (`403 V12_EXPLOIT_BLOCKED`) → Step B Blind-mode brake (`!supabaseConnected && unloggedStreakCount >= 3` → `403 AUDIT_UNAVAILABLE`) → Step C V12 checks (`TransferChecked` `12` vs `ApproveChecked` `13`, `SIWx` origin match, `payTo` ATA derivation) + `drip_exact` preflight `simulateTransaction`.
     - Path 1 `PAYMENT-SIGNATURE` builder + partial signer (`session_pubkey` at `0.00 SOL`, `extra.feePayer` sponsor).
     - Out-of-policy escalation loop: verifies `SUPABASE_BRIDGE` reachability, enforces max 1 `pending` escalation per `SessionKey`, submits `vault::request_escalation` (`reason_code = 4` whenever `v12Exploit !== 'none'`), inserts sanitized `escalations` (`agent_task <= 240`, `agent_referrer_url <= 512`), runs dual listeners (Realtime + `1.5s` DB poll + `2.5s` Solana RPC poll), clamps monotonic clock to `proxyCreatedAt + 180s`, and handles one-way terminal transitions (`denied | killed | overridden | expired`) with fresh `recentBlockhash` on `overridden`.
   - **Always-On Solana Watcher (`sec-15`):**
     - `onAccountChange` + `2.5s` poll fallback mirroring `PolicyVault` init, `register_session` activation + `agent_usdc_ata` creation/SPL delegate (`PolicyVault` PDA, `u64::MAX`) via `proxy_fee_payer`, `set_session_paused`, `kill_session` (`swept_on_kill_atomic`, `kill_tx_sig`, `error_code = "SESSION_KILLED"` without `"403 "` prefix), and `approve_override` into Supabase (`service_role`).
3. **Tests:** Jest/Vitest integration suite mocking RPC/facilitator or running against local validator + mock Supabase to prove Steps A–C, mutex serialization, blind-mode 3-payment brake, V12 lockouts, monotonic `180s` clamp, and `?stall=true` dust handling.

### Lane 1D — Android React Native + MWA Companion App (`mobile-eng`)
**Target:** `apps/mobile/`
**Specs:** `fe-01`..`fe-11`, `sec-02`, `sec-07`..`sec-15`

1. **Core Services & State (`apps/mobile/src/`):**
   - `theme/tokens.ts`: Surgical security-ops palette (`#090B0E`, `#12161C`, `#1A2029`, `#0E1217`, `#232A35`, `#F8FAFC`, `#94A3B8`, `#64748B`, `#10B981`, `#F59E0B`, `#EF4444`, `#991B1B`), `Inter` + `JetBrains Mono` (`tabular-nums`).
   - `services/mwa.ts`: `@solana-mobile/mobile-wallet-adapter-protocol-web3js` (`transact`, `authorize({ chain: 'solana:devnet', identity, auth_token })`), `expo-secure-store` (or encrypted Android SecureStore) `Remember Me` persistence, on-device Anchor transaction builders (`init_vault`, `deposit_usdc`, `withdraw_usdc`, `update_policy`, `register_session`, `approve_override`, `kill_session`) with fresh Devnet `recentBlockhash` and zero optimistic success.
   - `services/solanaRpc.ts`: Devnet RPC readers for `PolicyVault`, `SessionKey`, `EscalationRequest`, `vault_usdc_ata`, `agent_usdc_ata`, `user_usdc_ata`, SOL balances, and post-kill tx log parsing.
   - `services/supabaseBridge.ts`: `anon` client scoped by `vault_pda`, single per-vault Realtime channel `vault-ops-${vault_pda}`, 1-shot catch-up fetch on `SUBSCRIBED` reconnect and Android `AppState === 'active'`.
   - `state/`: Global session/vault/realtime store + local UI store (`developerMode`, `redTeamMode`, `draftPolicy`, `tourDismissed`, 1s deadline-diff countdowns).
2. **Shared Primitives (`fe-01`):** `SecurityCard`, `Base58Pill` (full Base58 copy + 2s `"Copied"` + Solscan Devnet link), `StatusBadge`, `UntrustedContextBox` (dashed `#334155`, `"UNVERIFIED AGENT CLAIM"`), `DevModeToggle`, `ActionButton` (`48dp+`, locked state, `"Confirming on Devnet..."` spinner).
3. **Navigation & Screens (`fe-02`..`fe-10`):**
   - `RootNavigator`: `OnboardingStack` (`ConnectWalletScreen`, `VaultSetupScreen`) → `MainTabs` (`VaultOverviewScreen`, `AlertsScreen`, `PolicyScreen`) + Slim Top Header + `DegradedConnectionBanner` + `ALERTS` badge (`pendingEscalationsCount >= 1`).
   - `Vault` Components: `PendingEscalationBanner`, `VaultBalancesCard`, `SessionStatusCard`, `RedTeamTriggerBar`, `LiveActivityFeed` + `ActivityFeedRow`, `FirstRunTourBanner`.
   - `FullscreenModals`: `ReviewPaymentModal` (`HoldTimerHeader`, `ThreatSummaryBanner`, `TransactionDiffCard`, `SafeHierarchyActionBar`, safe Android Back minimize) and `SessionRevokedModal` (`RevocationProofHeader`, `DustClawbackAndSolscanCard`, `SessionRevokedActions`).
   - `Policy` Components: `SpendCapsEditor`, `MerchantAllowlistCard`, `V12ProtectionCard`, `PolicySaveBar`.
   - `ActionAndDetailSheets`: `WalletAccountSheet`, `VaultTransferModal`, `KillSessionConfirmModal`, `OverrideConfirmModal`, `ProvisionSessionSheet`, `TransactionDetailSheet`, `RedTeamSimulatorSheet`.
4. **Tests:** Jest + React Native Testing Library unit & component tests covering every `TC-*` case in `fe-01`..`fe-10` (tabular-nums, full Base58 copy, `0x` hex rejection, V12 hard lockout, untouched countdown on Android Back, 8-slot allowlist cap, `signing_in_progress` flag).

---

## 4. Stage 2 — Cross-Layer Spec Audit & E2E Verification (`spec-verifier`)

**Target:** `tests/e2e/` + cross-repo audit
**Specs:** `sec-15`, `fe-11` (`TC-E2E-01` through `TC-E2E-08`)

1. **Static Spec Compliance Audit:**
   - Verify all Anchor account sizes (`442`, `155`, `140`) and instruction/error names match `packages/shared` and `docs/architecture/DATA_AND_INTERFACE_SPEC.md`.
   - Verify zero `Number` floats for USDC, zero `0x` hex formatting in mobile UI, and `UntrustedContextBox` isolation across all screens/modals.
2. **End-to-End Integration Suite (`tests/e2e/`):**
   - Automated integration harness exercising Flows 1–3 (`$0.01` Firecrawl fast path, `$25.00` V12 `siwx_origin_mismatch` + `approve_checked_spoof` lockout + safe `Deny`, `$0.85` clean override, `?stall=true` dust clawback + recovery, `90s` expiry `ESCALATION_TIMEOUT`, blind-mode 3-tx brake) against local proxy + `:4001`/`:4002` + test/Devnet RPC & Supabase.
   - Android emulator / physical device + MWA Fake Wallet checklist executing `TC-E2E-01` through `TC-E2E-08` from `fe-11`.

---

## 5. Verification Gates & Merge Order

| Gate | Trigger | Required Passing Checks |
| :--- | :--- | :--- |
| **Gate 0** | End of Stage 0 | `npm run typecheck --workspace=@x402shield/shared && npm test --workspace=@x402shield/shared` |
| **Gate 1A** | Before merging `anchor-eng` | `anchor build && anchor test` (after Solana/Anchor CLI setup; `cargo test` for pure unit checks) + IDL synced to `@x402shield/shared` |
| **Gate 1B** | Before merging `supabase-eng` | SQL migration dry-run + RLS matrix verification (`anon` cannot forge `overridden` or insert `payment_events`) |
| **Gate 1C** | Before merging `proxy-eng` | `npm run typecheck --workspace=@x402shield/proxy && npm test --workspace=@x402shield/proxy` + `:4001`/`:4002` smoke tests |
| **Gate 1D** | Before merging `mobile-eng` | `npm run typecheck --workspace=apps/mobile && npm test --workspace=apps/mobile` + Android Gradle/Expo bundle check |
| **Gate 2** | Final Swarm Sign-Off | `tests/e2e` automated flow tests + `TC-E2E-01`..`TC-E2E-08` checklist verified |
