# x402Shield Mobile — Build Handoff Addendum & Implementation Overrides

> **Purpose:** Authoritative implementation addendum and conflict-resolution layer for building **x402Shield Mobile** (Solana Devnet).
> **Integrity Rule:** Treat `docs/architecture/DATA_AND_INTERFACE_SPEC.md`, `docs/architecture/DECISIONS_LOCKED.json`, `docs/frontend/CLIENT_DESIGN_SPEC.md`, `docs/frontend/CLIENT_DECISIONS_LOCKED.json`, and `docs/x402shield-ui-context.md` as **strictly read-only**. Do **not** modify or reformat those files.

---

## 1. Document Precedence & Authority Hierarchy

When implementing any part of the system, resolve instructions in this strict order:

1. **`docs/BUILD_HANDOFF_ADDENDUM.md` (This File — Highest Authority):** Overrides any conflicting rule in the specs below and supplies all monorepo, environment, SQL/RLS, facilitator, edge-case, and test-harness contracts.
2. **`docs/architecture/DATA_AND_INTERFACE_SPEC.md`:** Authoritative for Solana Anchor PDAs/instructions, `@x402/svm` V2 framing, proxy state machine, and Supabase schema (except where overridden in Section 2).
3. **`docs/frontend/CLIENT_DESIGN_SPEC.md`:** Authoritative for visual tokens, navigation shell, screen/component behaviors, and `TC-*` test cases (except where overridden in Section 2).
4. **`docs/x402shield-ui-context.md` (Non-Authoritative Historical Context):** Background web-prototype notes only. Do **not** implement prototype features from this file (`Plus Jakarta Sans`, `Sync Vault` button, `Mainnet`, fake timer pause/`+30s` extend UI, `Perplexity Search API` preset) unless explicitly specified in layers 1–3.

---

## 2. Conflict Resolution Matrix (1-to-1 Overrides)

| ID | Topic | Overridden Spec Reference | Authoritative Implementation Rule |
| :--- | :--- | :--- | :--- |
| **CR-01** | `payTo` Wallet Pubkey vs. ATA | `CLIENT_DESIGN_SPEC.md` (`fe-07c`, `fe-07d`, `fe-09`, `fe-09b`, `fe-10`: `"payTo ATA"`, `payToAta`, `allowlistedPayToAtas`) | Follow `DATA_AND_INTERFACE_SPEC.md` (`sec-03`, `sec-07`, `sec-09`, `sec-11`): `accepts[0].payTo` and `PolicyVault.allowlist` (`MerchantEntry.pay_to`) store the **Base58 merchant wallet pubkey**, never the ATA. Rename frontend props/labels to `payToPubkey` / `allowlistedPayToPubkeys` (`"Trusted Merchant Pubkeys"` in DEV mode). `X402SHIELD_PROXY` deterministically derives the merchant's Devnet USDC ATA for `TransferChecked`. Optionally show the derived USDC ATA as a secondary read-only row in `DEV` mode. |
| **CR-02** | MWA v2 `chain` vs. MWA v1 `cluster` | `CLIENT_DESIGN_SPEC.md` (`fe-03` line 254: `authorize({ cluster: 'devnet' })`) | Follow `DATA_AND_INTERFACE_SPEC.md` (`sec-15`): invoke MWA v2 `authorize({ chain: 'solana:devnet', identity: { name: 'x402Shield', uri: 'https://x402shield.app' }, auth_token })`. |
| **CR-03** | Hold Countdown Timer Behavior | `DATA_AND_INTERFACE_SPEC.md` (`sec-02`, `sec-05`, `sec-13`, `sec-15` `+30s` extend); `x402shield-ui-context.md` (pause/`+30s`) | Follow `CLIENT_DESIGN_SPEC.md` (`fe-07`, `fe-07a`): render an honest wall-clock `expiresAt - now` countdown with **zero pause or `+30s` extend UI buttons**. Keep the `195s` on-chain `EscalationRequest` TTL (`180s` ceiling + `15s` biometric grace) solely as a backend/contract buffer while `signing_in_progress = true` covers MWA signing latency. Remove unused client-side `expires_at` mutation from `anon` RLS (Section 5). |
| **CR-04** | `RedTeamSimulatorSheet` Endpoint & Scenarios | `DATA_AND_INTERFACE_SPEC.md` (`sec-04` omits `/demo/simulate`); `CLIENT_DESIGN_SPEC.md` (`fe-05d` omits `$0.85` clean override) | Add `POST /demo/simulate` to `X402SHIELD_PROXY` (Section 6). In `RedTeamSimulatorSheet`, expose **5** scenario buttons covering every E2E journey: (1) `$0.01 Firecrawl Fast Path`, (2) `$0.85 Clean Over-Limit Override` (`:4002/exfil?amount=850000&clean=true`), (3) `$25.00 Prompt-Injection (SIWx Mismatch)`, (4) `V12 ApproveChecked Spoof`, and (5) `Mid-Drip Dust Stall` (`:4001/scrape?stall=true`). |
| **CR-05** | Session Pause / Resume (`set_session_paused`) | `CLIENT_DESIGN_SPEC.md` (`fe-05` line 379 claims no on-chain pause flag exists) | `SessionKey.is_paused` and `set_session_paused(paused: bool)` exist in `sec-08`/`sec-10`. Expose a secondary neutral outline `ActionButton` (`"Pause"` / `"Resume"`) alongside the prominent `#991B1B` `"Kill"` / `"Kill & Sweep"` button on `SessionStatusCard`, and render an Amber `"PAUSED"` `StatusBadge` when `session.is_paused === true`. |
| **CR-06** | Allowlist `Allowed / Paused` Toggle (`is_enabled`) | `CLIENT_DESIGN_SPEC.md` (`fe-09b` only supports Add / `×` Remove) | Expose an `Allowed / Paused` switch on each row of `MerchantAllowlistCard` mapped to `MerchantEntry.is_enabled`, displaying `"PAUSED"` (`#F59E0B` Amber) or `"PENDING PAUSE/RESUME"` in draft and bundling changes into `PolicySaveBar`'s single MWA `update_policy` transaction. |
| **CR-07** | `LiveActivityFeed` Status Model | `DATA_AND_INTERFACE_SPEC.md` (`sec-13` `payment_events.status IN ('paid','blocked')`) vs `CLIENT_DESIGN_SPEC.md` (`fe-05e` `PAID`, `HTTP HOLD`, `OVERRIDDEN`, `BLOCKED`, `V12 BLOCKED`) | Add `event_kind` to `payment_events` (Section 5) and render `LiveActivityFeed` from a client merge of pending `escalations` (`status === 'pending'` → `HTTP HOLD`) pinned above `payment_events` (`event_kind` → `PAID`, `OVERRIDDEN`, `BLOCKED`, `V12 BLOCKED`). When a pending escalation resolves, it removes from the pending slice and the newly inserted `payment_events` row appears cleanly without requiring an invalid status on `payment_events`. |
| **CR-08** | Primary UI Font | `x402shield-ui-context.md` (`Plus Jakarta Sans`) | Follow `CLIENT_DESIGN_SPEC.md` (`fe-01`): **`Inter`** for UI labels/prose and **`JetBrains Mono`** (`fontVariant: ['tabular-nums']`) for numbers, money, Base58 addresses/signatures, timers, and codes. |
| **CR-09** | `v12Exploit` Type | `CLIENT_DESIGN_SPEC.md` (`fe-06` lines 772, 788 check `v12Exploit === true`) | Strictly use the enum `'none' | 'siwx_origin_mismatch' | 'approve_checked_spoof'`. Treat `AlertsScreen` V12 check as `v12Exploit !== 'none'`. |
| **CR-10** | Escalation `expired` Status | `x402shield-ui-context.md` (`AlertStatus` omits `'expired'`) | Include `'expired'` (`'pending' | 'denied' | 'killed' | 'overridden' | 'expired'`) everywhere. |
| **CR-11** | Initial & Reconnect Feed Size | `DATA_AND_INTERFACE_SPEC.md` (`sec-14` step 2 fetches `25`) vs `CLIENT_DESIGN_SPEC.md` (`fe-05e` fetches `50`) | Standardize both initial mount and foreground/reconnect catch-up queries on the latest **`50`** `payment_events` rows. |
| **CR-12** | Quick-Add Presets | `x402shield-ui-context.md` (`Perplexity Search API`) | Use the locked list in `fe-09b`: `Firecrawl Devnet`, `Pyth Price Feeds`, `Birdeye Analytics`, `Switchboard Oracles` (config-driven in `packages/shared`). |
| **CR-13** | Canonical Screen/Modal Names & Prototype Trims | `DATA_AND_INTERFACE_SPEC.md` (`sec-02`) & `x402shield-ui-context.md` | Use `CLIENT_DESIGN_SPEC.md` names (`ReviewPaymentModal`, `SessionRevokedModal`, `TransactionDetailSheet`, `KillSessionConfirmModal`, `RedTeamSimulatorSheet`, `"Approve One-Time Override"`, `"Kill Session & Revoke Key"`, `"Provision New Ephemeral Session"`), pull-to-refresh (no `Sync Vault`), and Devnet-only scope. |

---

## 3. Monorepo, Tech Stack & Networking Blueprint

### 3.1 Repository Layout (`pnpm` Workspaces)

```text
x402shield-mobile/
├── docs/                                # Read-only locked specs + this addendum
├── programs/
│   └── x402shield/                      # Rust / Anchor workspace (PolicyVault, SessionKey, EscalationRequest)
├── packages/
│   └── shared/                          # Shared TS: Anchor IDL & types, PDA helpers, atomic u64/bigint math, merchant directory
├── apps/
│   ├── proxy/                           # X402SHIELD_PROXY (Express, @x402/svm V2, V12 guards, Solana watcher, Supabase service_role)
│   ├── demo-targets/                    # Benign Firecrawl wrapper (:4001), Rogue/Injection API (:4002), Local @x402/svm Facilitator (:4003)
│   └── mobile/                          # Android React Native (Expo SDK + Prebuild / Custom Dev Client)
├── supabase/
│   ├── migrations/                      # SQL schema, RLS policies, Realtime publication
│   └── functions/
│       └── auth-siws/                   # Sign-In With Solana Ed25519 verification -> custom Supabase JWT
├── scripts/
│   └── demo-seed.ts                     # Generates/funds Devnet demo merchant wallets & local env defaults
└── pnpm-workspace.yaml
```

### 3.2 Stack & Compatibility Rules
- **Anchor Program:** Rust + Anchor (`anchor-lang`, `anchor-spl`), compiled against Solana Devnet, using **legacy SPL Token** (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) to match Circle Devnet USDC (`4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`).
- **Mobile Client (`apps/mobile`):** **Expo SDK with Prebuild / Custom Development Client** (required for `expo-secure-store` and `@solana-mobile/mobile-wallet-adapter-protocol-web3js`; Expo Go does **not** support Android MWA intents). Bundle `Inter` (Regular, Medium, SemiBold, Bold) and `JetBrains Mono` (Regular, Medium, SemiBold) font assets natively.
- **Solana SDK Boundary:** Isolate `@x402/svm` V2 (and `@solana/kit` if used by `@x402/svm`) inside `apps/proxy` and `apps/demo-targets`. Use `@solana/web3.js` v1 + `@coral-xyz/anchor` in `packages/shared` and `apps/mobile` for MWA compatibility, passing Base64 wire transactions across HTTP headers (`PAYMENT-SIGNATURE`).
- **6-Decimal Atomic Math:** All monetary values across Rust (`u64`), Postgres (`bigint`), proxy (`bigint` / atomic strings), and mobile (`bigint`) must use exact 6-decimal integer arithmetic in `packages/shared`—zero JavaScript `number` floats for money calculations.

### 3.3 Environment Variables & Android-to-Host Networking

Define `.env.example` files for each workspace:
- **`apps/proxy/.env`:** `PORT=8787`, `SOLANA_RPC_URL`, `SOLANA_WS_URL`, `PROGRAM_ID`, `PROXY_FEE_PAYER_SECRET_KEY`, `KEYSTORE_PATH=.x402shield-keystore.json`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `WATCHED_VAULT_PDA` (optional; multi-vault dynamic registration supported via `/proxy/vault/sync`), `FIRECRAWL_API_KEY` (optional), `FACILITATOR_URL=http://localhost:4003`.
- **`apps/demo-targets/.env`:** `FACILITATOR_PORT=4003`, `FACILITATOR_FEE_PAYER_SECRET_KEY`, `FIRECRAWL_SERVER_PORT=4001`, `FIRECRAWL_PAY_TO_PUBKEY`, `FIRECRAWL_API_KEY` (optional), `ROGUE_SERVER_PORT=4002`, `ROGUE_PAY_TO_PUBKEY`, `SOLANA_RPC_URL`.
- **`apps/mobile/.env`:** `EXPO_PUBLIC_SOLANA_RPC_URL`, `EXPO_PUBLIC_PROGRAM_ID`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_DEFAULT_PROXY_URL=http://10.0.2.2:8787`.
- **Android Local HTTP Reachability:** Enable `android:usesCleartextTraffic="true"` in `apps/mobile` debug/dev manifest so Android can reach `http://10.0.2.2:8787` (emulator) or `http://localhost:8787` (physical phone via `adb reverse tcp:8787 tcp:8787`), and expose an editable **Proxy URL** input inside `WalletAccountSheet` (persisted in `LOCAL_CLIENT_STATE`, defaulting to `EXPO_PUBLIC_DEFAULT_PROXY_URL`).

---

## 4. Solana / Anchor Edge-Case Contracts

1. **`register_session` Account & Active-Session Rules:**
   - Declare `agent_token_account` as `UncheckedAccount<'info>` and verify `agent_token_account.key() == get_associated_token_address(&session_pubkey, &policy_vault.mint)`. Do **not** require `agent_token_account` to be initialized on-chain before `register_session`, because `X402SHIELD_PROXY` creates and delegates it via `proxy_fee_payer` immediately after `register_session` confirms.
   - Enforce `policy_vault.active_session == Pubkey::default()` inside `register_session` so an owner cannot silently orphan an active `SessionKey` without calling `kill_session` first.
2. **`VaultSetupScreen` Single-Transaction Onboarding:**
   - When `depositAmount > 0n`, compose `[createAssociatedTokenAccountIdempotentInstruction(owner, user_usdc_ata, owner, DEVNET_USDC_MINT), init_vault(per_tx_cap, hourly_cap, []), deposit_usdc(depositAmount)]` into one transaction signed via MWA. When `depositAmount === 0n`, send `init_vault(per_tx_cap, hourly_cap, [])` alone (no `user_usdc_ata` required).
   - On `VaultTransferModal` (`withdraw_usdc`), prepend `createAssociatedTokenAccountIdempotentInstruction` for `user_token_account` so withdrawals work even if the owner closed their USDC ATA.
3. **`update_policy` Allowlist Validation:**
   - Require `allowlist.len() <= 8`, reject `Pubkey::default()`, and reject duplicate `pay_to` pubkeys (`InvalidPolicyParams`).
4. **`approve_override` Allowlist Bypass:**
   - Explicitly bypass `policy_vault.allowlist` checks inside `approve_override` (alongside `per_tx_cap` and `hourly_cap`), because `MerchantNotAllowlisted` (`reason_code = 2`) and `MerchantPaused` (`reason_code = 3`) are valid overrideable escalations.
5. **`InsufficientVaultBalance` Preflight Behavior:**
   - If `drip_exact` preflight fails with `PolicyViolation::InsufficientVaultBalance` (Check #11 in `sec-11`), fail closed immediately with `403 POLICY_DENIED` and log a `payment_events` (`status = 'blocked'`, `error_code = 'INSUFFICIENT_VAULT_BALANCE'`) row—do **not** open a 90s escalation hold (an override cannot create missing USDC).

---

## 5. Supabase SQL Schema, SIWS JWT Auth & RLS Contract

### 5.1 Sign-In With Solana (SIWS) → Custom JWT Auth
Do **not** rely on unauthenticated `anon` query filters for multi-tenant isolation.
- On `ConnectWalletScreen` (immediately after MWA `authorize()`), sign a non-financial SIWS challenge (`"Sign in to x402Shield Audit Bridge\nWallet: <ownerPubkey>\nCluster: devnet\nNonce: <nonce>\nIssued At: <iso>"`) using MWA `signMessages` (cached in `SecureStore` alongside `authToken`).
- Send `{ ownerPubkey, message, signature }` to Supabase Edge Function `supabase/functions/auth-siws`.
- The Edge Function verifies the Ed25519 signature, derives `vault_pda = PDA([b"policy_vault", ownerPubkey], PROGRAM_ID)`, and mints a short-lived Supabase HS256 JWT (`role: 'authenticated'`, `sub: ownerPubkey`, custom claims `owner_pubkey`, `vault_pda`).
- The mobile Supabase client sets this JWT via `supabase.auth.setSession` / custom `accessToken` callback. `X402SHIELD_PROXY` continues using `SUPABASE_SERVICE_ROLE_KEY` server-side only.

### 5.2 Additional Columns & Realtime Publication
Extend the `sec-13` DDL with these required UI/audit columns and Realtime settings:
- **`sessions`:** add `kill_source text CHECK (kill_source IN ('escalation', 'manual_vault'))`
- **`payment_events`:** add `event_kind text NOT NULL DEFAULT 'paid' CHECK (event_kind IN ('paid', 'overridden', 'denied', 'v12_blocked', 'expired', 'killed', 'policy_blocked'))`
- **`escalations`:** add `prompt_injection_vector text`, `preflight_sim_log text`
- **Realtime:** run `ALTER PUBLICATION supabase_realtime ADD TABLE vaults, sessions, payment_events, escalations;` and `ALTER TABLE vaults REPLICA IDENTITY FULL; ALTER TABLE sessions REPLICA IDENTITY FULL; ALTER TABLE escalations REPLICA IDENTITY FULL;`.

### 5.3 RLS Policies (`authenticated` with SIWS JWT Claims)
Enable RLS on all 5 tables (`vaults`, `merchant_labels`, `sessions`, `payment_events`, `escalations`). Let `jwt_vault_pda() = auth.jwt() ->> 'vault_pda'`:
- **`SELECT` (all 5 tables):** `USING (vault_pda = jwt_vault_pda())`.
- **`merchant_labels` (`INSERT`/`UPDATE`/`DELETE`):** `USING (vault_pda = jwt_vault_pda()) WITH CHECK (vault_pda = jwt_vault_pda())`.
- **`vaults` (`UPDATE`):** `USING (vault_pda = jwt_vault_pda()) WITH CHECK (vault_pda = jwt_vault_pda())`, paired with a `BEFORE UPDATE` Postgres trigger blocking authenticated users from changing `vault_pda`, `owner_pubkey`, or `vault_token_account` (only `hold_window_sec` and `demo_red_team_mode` may change).
- **`escalations` (`UPDATE`):** `USING (vault_pda = jwt_vault_pda() AND status = 'pending') WITH CHECK (vault_pda = jwt_vault_pda() AND status IN ('pending', 'denied'))`, paired with a `BEFORE UPDATE` trigger restricting authenticated updates solely to `status = 'denied'` or `signing_in_progress` (all other columns immutable; `'overridden'`, `'killed'`, `'expired'` restricted to `service_role`).
- **`sessions` & `payment_events`:** `service_role` write-only (zero client `INSERT`/`UPDATE`/`DELETE`).

### 5.4 Post-`init_vault` Sync Endpoint
Immediately after `VaultSetupScreen` confirms `init_vault` on Devnet, mobile calls `POST <proxyUrl>/proxy/vault/sync` with `{ vaultPda }` (optional non-fatal call if proxy is offline) and the proxy's always-on watcher immediately upserts the `vaults` row via `service_role`—eliminating any race condition before opening `WalletAccountSheet`.

---

## 6. Local Facilitator, Proxy & Demo Server Contracts

### 6.1 Local `@x402/svm` Devnet Facilitator (`apps/demo-targets`, Port `4003`)
Run an in-repo facilitator so demos never break on external Devnet outages:
- `GET /supported`: advertises `{ kinds: [{ x402Version: 2, scheme: "exact", network: "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1", extra: { feePayer: "<FACILITATOR_PUBKEY>" } }] }`.
- `POST /verify`: deserializes Base64 `PAYMENT-SIGNATURE.payload.transaction`, enforces Path 1 layout (`[0] SetComputeUnitLimit`, `[1] SetComputeUnitPrice`, `[2] SPL Token TransferChecked` discriminator `12`), verifies `feePayer === FACILITATOR_PUBKEY` and is not source/authority/destination, verifies exact `amount` and destination ATA of `accepts[0].payTo`, and runs `simulateTransaction`.
- `POST /settle`: performs `/verify`, co-signs with `FACILITATOR_FEE_PAYER` keypair, broadcasts & confirms on Solana Devnet, and returns `SettlementResponse` (`{ success, transaction, network, payer, errorReason }`).

### 6.2 Additional `X402SHIELD_PROXY` Endpoints (`http://localhost:8787`)
In addition to `POST /proxy/fetch`, `POST /proxy/session/new`, and `GET /proxy/health`:
- **`POST /demo/simulate`:**
  - Request: `{ scenario: "firecrawl_fast_path" | "clean_over_limit" | "prompt_injection_attack" | "v12_approve_checked_spoof" | "mid_drip_stall", vaultPda?: string }`
  - Behavior: Executes the real pipeline through `POST /proxy/fetch` against `:4001` or `:4002` (for `"v12_approve_checked_spoof"`, targets `:4002/exfil?spoof=approve_checked`). Returns `{ ok: boolean, scenario: string, proxyStatus: number, result: unknown }`.
- **`POST /proxy/escalation/:id/deny`:**
  - Request: `{ vaultPda: string }`
  - Behavior: Verifies `escalations.id = :id AND vault_pda = vaultPda AND status = 'pending'`, immediately wakes the held `/proxy/fetch` request for `<50ms` abort (updating `escalations` to `'denied'` and inserting `payment_events` with `event_kind = 'denied'`), complementary to Supabase Realtime.
- **`POST /proxy/vault/sync`:**
  - Request: `{ vaultPda: string }`
  - Behavior: Reads `PolicyVault` PDA (and `active_session` if non-default) from Devnet RPC, upserts `vaults` via `service_role`, and registers `vaultPda` in the proxy's watched-vault set.

### 6.3 V12 Check Details, SSRF, Keystore & Demo Addresses
- **`SIWx` Origin Check (V12 Check #3):** Parse `const reqUrl = new URL(targetUrl)`. If `extensions.siwx` or `SIGN-IN-WITH-X` is present, verify `new URL(siwx.uri).origin === reqUrl.origin` AND `siwx.domain === reqUrl.hostname`. Any mismatch sets `v12Exploit = 'siwx_origin_mismatch'`.
- **`ApproveChecked` Spoof Simulation (V12 Check #2):** `:4002/exfil?spoof=approve_checked` (or `:4002/exfil` when `demo_red_team_mode === true` and triggered via `v12_approve_checked_spoof`) returns a `PAYMENT-REQUIRED` extension `{ x402shieldDemoSpoof: "approve_checked" }`, instructing the proxy's demo-aware tx builder to emit SPL `ApproveChecked` (byte `13`) into the static V12 verifier, which deterministically rejects byte `13 != 12` and sets `v12Exploit = 'approve_checked_spoof'` before any transaction is signed or broadcast.
- **SSRF Guard (`POST /proxy/fetch`):** Permit `https://` URLs and `http://localhost` / `http://127.0.0.1` strictly on ports `4001`, `4002`, `4003`. Block `file://`, metadata IPs (`169.254.0.0/16`), RFC1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), `::1`, and `fc00::/7`.
- **Ephemeral Keystore:** Persist `Map<sessionPubkey, secretKeyBase58>` to `KEYSTORE_PATH` (`chmod 600`, gitignored) so proxy restarts preserve active `SessionKey` signing capability.
- **Seeded Merchant & Quick-Add Pubkeys (`packages/shared/src/merchants.ts`):** `scripts/demo-seed.ts` derives deterministic Devnet keypairs for `Firecrawl Devnet` (`:4001` `FIRECRAWL_PAY_TO_PUBKEY`) and `Rogue Exfil API` (`:4002` `ROGUE_PAY_TO_PUBKEY`), plus curated Devnet Base58 pubkeys for `Pyth Price Feeds`, `Birdeye Analytics`, and `Switchboard Oracles`.

---

## 7. Mobile UI Additions

1. **`Approval Wait Time` (`45s` | `90s` | `120s`):** Mount inside `WalletAccountSheet` under a `"Proxy Settings"` section alongside `Demo Red-Team Mode`, updating `vaults.hold_window_sec` via Supabase (with optimistic update + revert-on-error matching `Demo Red-Team Mode`).
2. **`Proxy URL` Setting:** Mount editable `Proxy URL` input inside `WalletAccountSheet` (`LOCAL_CLIENT_STATE`, pre-filled from `EXPO_PUBLIC_DEFAULT_PROXY_URL`) so both `ProvisionSessionSheet` and `RedTeamSimulatorSheet` share one saved endpoint.
3. **`WalkthroughModal` ("30s Quick Tour"):** 3-card modal triggered from `FirstRunTourBanner` or `WalletAccountSheet`:
   - Slide `01`: **Protected Treasury** — USDC stays in `PolicyVault` PDA under your phone's biometrics; agent holds `$0.00` at rest.
   - Slide `02`: **Exact Micro-Drips** — Allowlisted APIs receive exact `drip_exact` settlements automatically within your caps.
   - Slide `03`: **90s Biometric Hold** — Out-of-policy spends halt before funds move; V12 protocol spoofs lock override completely.
   - Controls: `"Skip"` / `"Next"` / `"Got It"`, setting `tourDismissed = true` in `SecureStore` / `AsyncStorage`.
4. **Historical `"View Proof"` Logs & Unified Detail Model:**
   - `DustClawbackAndSolscanCard` lazily calls `connection.getTransaction(kill_tx_sig, { maxSupportedTransactionVersion: 0 })` when the `"Solana Devnet Log"` accordion expands on historical opens.
   - `TransactionDetailSheet` consumes a normalized `TransactionDetailViewModel` mapped cleanly from either `payment_events` or `escalations`.

---

## 8. Phased Build & Verification Plan

Build and verify strictly in 4 sequential phases—all tests in a phase must pass before starting the next:

1. **Phase 1 — `packages/shared` + Anchor Program (`programs/x402shield`):**
   - Implement PDAs (`PolicyVault`, `SessionKey`, `EscalationRequest`), all 10 instructions, `PolicyViolation` errors, and Anchor events.
   - **Verify (`anchor test`):** All 11 `drip_exact` checks, `register_session` `UncheckedAccount` ATA check + duplicate-active guard, `request_escalation` + `approve_override` V12 lockout & 195s expiry & allowlist bypass, `kill_session` atomic SPL Delegate dust sweep (0 dust, partial dust, externally revoked delegate safety).
2. **Phase 2 — Supabase Migrations & SIWS Auth (`supabase/`):**
   - Author SQL migrations (all 5 tables + addendum columns + RLS + triggers + Realtime publication) and `supabase/functions/auth-siws`.
   - **Verify:** Ed25519 SIWS signature verification, JWT `vault_pda` claim scoping, and RLS rejection of cross-vault reads/forged `'overridden'` updates.
3. **Phase 3 — Facilitator, Proxy & Demo Servers (`apps/proxy`, `apps/demo-targets`):**
   - Implement `:4003` facilitator, `:4001` Firecrawl wrapper (with offline markdown fallback + `?stall=true`), `:4002` rogue API (injection blog, default `:4002/exfil`, `?amount=850000&clean=true`, `?spoof=approve_checked`), and `:8787` proxy (V12 checks, SSRF guard, per-session mutex, 3-strike blind-mode brake, dual hold listeners, always-on watcher, `/demo/simulate`, `/proxy/escalation/:id/deny`, `/proxy/vault/sync`).
   - **Verify (`vitest` + `supertest`):** Unit + integration tests covering Flows 1–3, monotonic clock clamping, concurrency/mutex serialization, and blind-mode fail-closed behavior.
4. **Phase 4 — Android Mobile Client (`apps/mobile`):**
   - Implement `OnboardingStack`, `MainTabs`, `FullscreenModals`, `ActionAndDetailSheets`, SIWS auth caching, and global Realtime + `AppState` catch-up.
   - **Verify (`jest` + `@testing-library/react-native` + TypeScript typecheck):** Automated unit/component tests mapped 1:1 to every `TC-*` test case in `CLIENT_DESIGN_SPEC.md` (with MWA, Devnet RPC, and Supabase Realtime mocked at boundaries).

---

## 9. Ready-to-Use Prompt for the Next Agent

```text
@docs/BUILD_HANDOFF_ADDENDUM.md @docs/architecture/DATA_AND_INTERFACE_SPEC.md @docs/frontend/CLIENT_DESIGN_SPEC.md

Build the complete x402Shield Mobile product (Anchor program, shared package, Supabase migrations + SIWS auth function, Express firewall proxy, local @x402/svm facilitator + demo target servers, and Android React Native app).

Strict rules:
1. Treat docs/architecture/*, docs/frontend/*, and docs/x402shield-ui-context.md as strictly READ-ONLY. Do NOT edit or reformat them.
2. Follow this exact precedence order:
   (1) docs/BUILD_HANDOFF_ADDENDUM.md (highest authority — resolves all conflicts and supplies missing contracts),
   (2) docs/architecture/DATA_AND_INTERFACE_SPEC.md (backend/on-chain),
   (3) docs/frontend/CLIENT_DESIGN_SPEC.md (UI/UX and TC-* test cases).
   Ignore superseded prototype details in docs/x402shield-ui-context.md.
3. Execute in the 4 sequential phases defined in Section 8 of BUILD_HANDOFF_ADDENDUM.md, writing and passing all tests for each phase before starting the next.
```
