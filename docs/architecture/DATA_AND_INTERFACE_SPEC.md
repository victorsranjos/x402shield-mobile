# x402Shield Mobile — Data Structures, On-Chain Schemas & Interface Specification

> **Status**: Living Architecture Blueprint (Section-Locked)
> **Project**: x402Shield Mobile (dev3pack Hackathon — Solana Devnet)
> **Rule**: Do **NOT** edit this file directly during planning conversations. Only the `spec-scribe` subagent may update a section, and only after explicit user confirmation (`LOCKED` sections require explicit `REOPEN_CONFIRMED: true`).
> **Decision Ledger**: [DECISIONS_LOCKED.json](./DECISIONS_LOCKED.json)

---

## Trust Origin Legend (Mandatory Across Every Section)

Every endpoint, header, JSON payload, on-chain field, and database column recorded in this specification must explicitly identify its trust origin:

| Tag | System Boundary |
| :--- | :--- |
| `UNTRUSTED_AGENT_RUNTIME` | Autonomous AI agent / LLM runtime (display/context only unless independently verified; never trusted for signing keys, caps, or policy decisions) |
| `X402SHIELD_PROXY` | Deterministic TypeScript firewall proxy (`@x402/svm` V2) |
| `SOLANA_ON_CHAIN` | Rust / Anchor Policy Engine PDAs & SPL Token state on Solana Devnet |
| `MOBILE_MWA_SIGNER` | Android React Native companion app + Solana Mobile Wallet Adapter / Seed Vault biometric signer |
| `SUPABASE_BRIDGE` | Off-chain Supabase Postgres audit log & Realtime event bridge |

---

## Module 0 — System Mental Model & Trust Boundaries

### 0.1 Trust Zones & Security Premises
<!-- SECTION_START: sec-01-trust-boundaries | STATUS: LOCKED | VERSION: v1 -->
#### 1. Five Trust Zones & Authority Boundaries

| Trust Origin | Component / Boundary | Authority & Responsibilities | Security Constraints |
| :--- | :--- | :--- | :--- |
| `UNTRUSTED_AGENT_RUNTIME` | Autonomous AI Agent / LLM | Initiates outbound HTTP requests; attaches optional `x-agent-task` and `x-agent-referrer` context. | Holds **zero** private keys and **zero** authority over spend caps, destinations, or policy enforcement. All agent-supplied strings are display-only unverified context. |
| `X402SHIELD_PROXY` | Deterministic Local TypeScript Proxy (`@x402/svm` V2) | Holds ephemeral session hot keypair (`0.00 USDC · 0.00 SOL` at rest). Directly fetches target endpoints to observe authentic `HTTP 402` payment challenges (amount, `payTo` ATA, facilitator, SIWx headers); executes deterministic V12 static checks; runs Solana preflight simulation of `drip_exact`; holds out-of-policy HTTP requests for a 90s biometric decision window. | Cannot exceed on-chain policy caps or destination allowlists even if hot keypair/host is compromised. |
| `SOLANA_ON_CHAIN` | Anchor Policy Engine PDAs & SPL Token State (Solana Devnet) | Cryptographic source of truth holding treasury USDC (`PolicyVault` PDA). Independently enforces per-tx cap, rolling 1h velocity cap, merchant `payTo` ATA allowlist, session active status, exact-amount drip, and SPL Delegate kill-switch clawback. | Bounds maximum blast radius to a single in-policy drip even if the local host/proxy keypair is compromised. |
| `MOBILE_MWA_SIGNER` | Android React Native App + Solana Mobile Wallet Adapter / Seed Vault | Sole human-in-the-loop authority. Hardware biometric signature required for `update_policy`, `approve_override`, and `kill_session`. | `approve_override` is hard-disabled on V12 protocol violations. |
| `SUPABASE_BRIDGE` | Supabase Postgres Audit Log & Realtime | Fast off-chain event messenger and UI audit store. | Never acts as a sole financial gatekeeper; holds **zero** authority to move on-chain funds. |

#### 2. Tamperability Matrix (What the Agent Can vs. Cannot Fake)

| Surface / Signal | Can Agent Influence? | Authoritative Trust Origin(s) | Enforcement Invariant |
| :--- | :--- | :--- | :--- |
| Target URL requested | Yes (`UNTRUSTED_AGENT_RUNTIME`) | `UNTRUSTED_AGENT_RUNTIME` | Treated as untrusted request destination; subject to proxy fetch, V12 checks, and on-chain `payTo` allowlist. |
| `x-agent-task` description | Yes (`UNTRUSTED_AGENT_RUNTIME`) | `UNTRUSTED_AGENT_RUNTIME` | Strictly unverified display-only context. |
| `x-agent-referrer` URL string | Yes (`UNTRUSTED_AGENT_RUNTIME`) | `UNTRUSTED_AGENT_RUNTIME` | Strictly unverified display-only context. |
| Authentic `HTTP 402` price & destination | No | `X402SHIELD_PROXY` | Observed directly by proxy fetching the target endpoint. |
| V12 protocol checks (`TransferChecked` vs `ApproveChecked`, `SIWx` origin match) | No | `X402SHIELD_PROXY` | Deterministic static checks executed by proxy; violations block execution and hard-disable `approve_override`. |
| On-chain caps & `payTo` ATA allowlists | No | `SOLANA_ON_CHAIN` | Enforced cryptographically by Anchor Policy Engine PDAs. |
| Ephemeral session active state | No | `SOLANA_ON_CHAIN`, `MOBILE_MWA_SIGNER` | Enforced on-chain; revocable via `kill_session`. |
| MWA biometric signatures | No | `MOBILE_MWA_SIGNER` | Hardware-backed biometric signature via Seed Vault / MWA. |

#### 3. Degraded-Mode Failover (When `SUPABASE_BRIDGE` Is Unreachable)

| Request Classification | Trust Origin Enforcing | Failover Behavior |
| :--- | :--- | :--- |
| Out-of-policy / blocked payments | `X402SHIELD_PROXY`, `SOLANA_ON_CHAIN` | **Fail closed** immediately (`403` / abort). Zero escalation window; zero funds leave the vault. |
| In-policy payments | `X402SHIELD_PROXY`, `SOLANA_ON_CHAIN` | Allowed up to a bounded local safety brake of **max 3 consecutive unlogged payments** (still strictly enforced by `SOLANA_ON_CHAIN` caps and allowlists), after which `X402SHIELD_PROXY` pauses autonomous payments until `SUPABASE_BRIDGE` audit logging reconnects. |

#### Key Invariants
- `UNTRUSTED_AGENT_RUNTIME` holds zero signing authority and its task/referrer headers are strictly unverified display metadata.
- `X402SHIELD_PROXY` holds `0.00 USDC · 0.00 SOL` at rest and independently verifies `HTTP 402` challenges, V12 static checks, and `drip_exact` preflight simulation.
- `SOLANA_ON_CHAIN` is the cryptographic source of truth, bounding blast radius to a single in-policy drip even under proxy compromise.
- `MOBILE_MWA_SIGNER` is the sole human-in-the-loop signer (`update_policy`, `approve_override`, `kill_session`), with `approve_override` hard-disabled on V12 violations.
- `SUPABASE_BRIDGE` outages fail closed (`403` / abort) for out-of-policy requests and cap blind in-policy execution at max 3 consecutive unlogged payments.
<!-- SECTION_END: sec-01-trust-boundaries -->

### 0.2 Hybrid Stack & 4-Screen Stitch UI Data Map
<!-- SECTION_START: sec-02-stack-and-screens-map | STATUS: LOCKED | VERSION: v1 -->
#### 1. Hybrid Currency & Network Invariant

| Property | Specification | On-Chain / Off-Chain Types | Authoritative Trust Origin(s) |
| :--- | :--- | :--- | :--- |
| **Payment Asset** | Solana Devnet **USDC** (`4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`, 6 decimals) | On-chain: `u64` atomic units; Postgres: `bigint` atomic units | `SOLANA_ON_CHAIN` (state), `SUPABASE_BRIDGE` (audit storage) |
| **Protocol Reason** | `@x402/svm` V2 `exact` transfers SPL tokens via `TransferChecked`; SPL Token Delegate kill switch operates natively on SPL token accounts | SPL Token / `@x402/svm` V2 | `X402SHIELD_PROXY`, `SOLANA_ON_CHAIN` |
| **Zero-SOL Gas Model** | `X402SHIELD_PROXY` sponsors `drip_exact` gas; `@x402/svm` `extra.feePayer` sponsors merchant `TransferChecked` gas | Ephemeral agent hot keypair at `0.00 USDC · 0.00 SOL` at rest | `X402SHIELD_PROXY` |

#### 2. 4-Screen Stitch UI & Prototype Data Source Map

##### Screen 1 — Vault Overview & Live Feed (`Vault` tab)

| UI Surface / Action | Data / Payload / State | Trust Origin | Notes & Enforcement |
| :--- | :--- | :--- | :--- |
| Vault Balances & Session Status | `PolicyVault` PDA USDC ATA balance (e.g. `49.98 USDC`), Agent Hot Key (`0.00 USDC · 0.00 SOL` or `Mid-payment · Sweepable`), `SessionKey` PDA status (`active` \| `paused` \| `killed`), Base58 session pubkey | `SOLANA_ON_CHAIN` | Fetched via Solana Devnet RPC + manual `Sync Vault` refresh |
| Vault & Session Controls | `Deposit`, `Withdraw`, temporary `Pause / Resume`, permanent `Kill`, `Start Fresh AI Agent Session` (register new ephemeral key) | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` | Biometric MWA-signed transactions |
| Live Feed & Alerts | Pending escalation banner, unread `ALERTS` count badge, searchable/filterable x402 activity feed (`All` \| `Paid` \| `Blocked`), expandable `TransactionDetailModal` x402/Solana fields | `SUPABASE_BRIDGE` | Postgres + Realtime audit/UI feed |

##### Screen 2 — Threat Escalation Diff Card (`ThreatEscalationModal`)

| UI Surface / Action | Data / Payload / State | Trust Origin | Notes & Enforcement |
| :--- | :--- | :--- | :--- |
| Escalation & Threat Details | `HTTP HOLD` countdown (`expires_at`, supporting mobile `+30s` extend sync), Anchor simulation error (e.g. `PolicyViolation::ExceedsPerTxCap`), `V12ExploitType` (`none` \| `siwx_origin_mismatch` \| `approve_checked_spoof`), `Vault Delta`, `Origin URL`, `Destination payTo ATA`, allowlist status, `Facilitator` (`@x402/svm · Devnet`), Base58 session ref, captured prompt-injection vector, raw `PAYMENT-REQUIRED` header | `X402SHIELD_PROXY` + `SOLANA_ON_CHAIN` sim → `SUPABASE_BRIDGE` | Proxy-observed HTTP 402 + on-chain preflight simulation surfaced via Realtime |
| Agent Context Strip | `Active Task`, `Referring URL` | `UNTRUSTED_AGENT_RUNTIME` via `SUPABASE_BRIDGE` | Strictly display-only and labeled **unverified** |
| Action: `Deny Payment` | Marks escalation denied (safe default) | `MOBILE_MWA_SIGNER` UI → `SUPABASE_BRIDGE` | Updates off-chain status; no funds leave vault |
| Action: `Kill Agent & Revoke Key` | Revokes session key & sweeps residual funds | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` | Biometric MWA-signed on-chain kill switch |
| Action: `Approve One-Time Payment` | One-time policy override execution | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` | Hard-disabled in UI and rejected by proxy/contract whenever `v12Exploit !== 'none'` |

##### Screen 3 — Session Killed & On-Chain Proof (`SessionKilledScreen`)

| UI Surface / Action | Data / Payload / State | Trust Origin | Notes & Enforcement |
| :--- | :--- | :--- | :--- |
| On-Chain Proof Receipt | `REVOKED · is_active = false`, `Protected Treasury`, `Funds Swept Back` (`+0.00` or `+0.01 USDC`), `Revoked Agent Key`, clickable Base58 `Solscan Devnet Tx` signature, `vault::kill_session` instruction log | `SOLANA_ON_CHAIN` | Sourced from tx receipt + `SessionKey` PDA + `PolicyVault` ATA |
| Execution Trace | 3-step execution trace (`Threat Blocked → Key Revoked → Treasury Safe`) | `SUPABASE_BRIDGE` + `SOLANA_ON_CHAIN` | Correlated audit timeline + on-chain proof |

##### Screen 4 — Policy Guardrails & V12 Firewall (`PolicyScreen`)

| UI Surface / Action | Data / Payload / State | Trust Origin | Notes & Enforcement |
| :--- | :--- | :--- | :--- |
| On-Chain Policy & Allowlist | Presets (`Strict`, `Balanced`, `Power Agent`), per-request cap, rolling 1h velocity cap, allowlisted merchant `payTo` Base58 pubkeys with `Allowed / Paused` flags | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` (`PolicyVault` PDA) | Sole authoritative source for caps and pubkey allowlists |
| Domain Labels | Human-readable domain labels (e.g. `firecrawl-devnet.x402`, Quick-Add presets) mapped off-chain to `payTo` pubkeys | `SUPABASE_BRIDGE` | Display-only; Base58 `payTo` pubkey alone is enforced on-chain |
| Firewall & Hold Settings | Locked V12 Firewall badges (`Block ApproveChecked Spoofing`, `SIWx Origin Binding`), `Approval Wait Time` (`45s` \| `90s` \| `120s`), pitch-only `Demo Red-Team Mode` toggle | `X402SHIELD_PROXY` synced via `SUPABASE_BRIDGE` | Proxy enforcement configuration synced via bridge |

#### Key Invariants
- Solana Devnet USDC (`4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`, 6 decimals, `u64` on-chain / `bigint` off-chain) is the sole payment asset; proxy and facilitator gas sponsoring keeps the ephemeral agent hot keypair at `0.00 USDC · 0.00 SOL` at rest.
- All 4 mobile screens enforce strict trust separation: on-chain PDAs remain the sole source of truth for balances, caps, session status, and `payTo` pubkey allowlists, while off-chain domain labels and `UNTRUSTED_AGENT_RUNTIME` context strings are display-only.
- `Approve One-Time Payment` is hard-disabled in UI and rejected by both proxy and contract whenever `V12ExploitType` (`siwx_origin_mismatch` | `approve_checked_spoof`) is not `none`.
<!-- SECTION_END: sec-02-stack-and-screens-map -->

---

## Module 1 — Firewall Proxy (`@x402/svm` V2) & Demo Target Servers

### 1.1 HTTP 402 Challenge & Payment Headers (`@x402/svm` V2)
<!-- SECTION_START: sec-03-http-402-protocol | STATUS: LOCKED | VERSION: v1 -->
#### 1. Verified `@x402/svm` V2 HTTP Headers & Solana Devnet Constants

##### HTTP Headers (Base64-Encoded JSON)

| Header | Direction | Purpose | Authoritative Trust Origin(s) |
| :--- | :--- | :--- | :--- |
| `PAYMENT-REQUIRED` | Merchant Server → `X402SHIELD_PROXY` (`HTTP 402`) | Payment challenge payload observed directly by proxy (never accepted from `UNTRUSTED_AGENT_RUNTIME`). | `X402SHIELD_PROXY` (observer/parser; external Merchant Server origin) |
| `PAYMENT-SIGNATURE` | `X402SHIELD_PROXY` → Merchant Server (retry) | Partially signed Solana transaction payload constructed by proxy using ephemeral session key. | `X402SHIELD_PROXY` |
| `PAYMENT-RESPONSE` | Merchant Server → `X402SHIELD_PROXY` (`HTTP 200`) | Settlement receipt containing on-chain Base58 signature; logged to bridge. | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `SIGN-IN-WITH-X` | Optional SIWx session authentication header | Session authentication header checked for exact origin binding (`protocol + host`). | `X402SHIELD_PROXY` |

##### Solana Devnet Constants

| Constant | Value | Format / Units | Authoritative Trust Origin(s) |
| :--- | :--- | :--- | :--- |
| CAIP-2 `network` | `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1` | CAIP-2 Solana Devnet chain ID | `X402SHIELD_PROXY`, `SOLANA_ON_CHAIN` |
| USDC `asset` mint | `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` | Base58 SPL mint (6 decimals; `u64` atomic units, e.g. `$0.01 = "10000"`, `$25.00 = "25000000"`) | `X402SHIELD_PROXY`, `SOLANA_ON_CHAIN` |

#### 2. Verified JSON Payloads & Trust Boundaries

##### `PAYMENT-REQUIRED` (`PaymentRequired`)
Parsed directly by `X402SHIELD_PROXY` from the target server (never accepted from `UNTRUSTED_AGENT_RUNTIME`):

| Field | Type / Shape | Notes | Trust Origin |
| :--- | :--- | :--- | :--- |
| `x402Version` | `2` (literal number) | Must equal `2`. | `X402SHIELD_PROXY` (verified) |
| `error` | `string` | Server-provided payment required message. | `X402SHIELD_PROXY` (observed) |
| `resource` | `{ url: string, description: string, mimeType?: string }` | Target resource metadata. | `X402SHIELD_PROXY` (observed) |
| `accepts[]` | `{ scheme: "exact", network: "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1", amount: string, asset: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU", payTo: string, maxTimeoutSeconds: number, extra: { feePayer: string } }` | `amount` is `u64` atomic string; `payTo` is Base58 merchant wallet pubkey; `extra.feePayer` is Base58 facilitator pubkey. | `X402SHIELD_PROXY` (verified) |
| `extensions?` | `{ siwx?: { domain: string, uri: string, ... } }` | Optional SIWx extension validated by Origin Binding Guard. | `X402SHIELD_PROXY` (verified) |

##### `PAYMENT-SIGNATURE` (`PaymentPayload`)
Constructed & partially signed by `X402SHIELD_PROXY` using the ephemeral session key:

| Field / Component | Specification | Trust Origin |
| :--- | :--- | :--- |
| JSON Envelope | `{ x402Version: 2, resource, accepted, payload: { transaction: "<Base64SerializedSolanaTx>" } }` | `X402SHIELD_PROXY` |
| Strict Path 1 Instruction Layout | `[0]` `ComputeBudget::SetComputeUnitLimit` · `[1]` `ComputeBudget::SetComputeUnitPrice` · `[2]` `SPL Token TransferChecked` (instruction discriminator byte **`12`**) · optional `[3..6]` SPL Memo / Lighthouse | `X402SHIELD_PROXY` → `SOLANA_ON_CHAIN` |
| Partial-Signing Fee-Payer Model | Transaction `feePayer` is set to `accepted.extra.feePayer`. Proxy partially signs only the ephemeral token-authority slot (`0.00 SOL` held by agent key); facilitator co-signs gas fees after verifying `feePayer` is not a source/authority/destination account. | `X402SHIELD_PROXY` + `SOLANA_ON_CHAIN` |

##### `PAYMENT-RESPONSE` (`SettlementResponse`)
Received by `X402SHIELD_PROXY` and logged to `SUPABASE_BRIDGE`:

| Field | Type | Notes | Trust Origin |
| :--- | :--- | :--- | :--- |
| `success` | `boolean` | Settlement execution status. | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `transaction` | `string` | On-chain Base58 transaction signature. | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `network` | `string` | CAIP-2 network identifier. | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `payer` | `string` | Payer pubkey string. | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `errorReason` | `string \| null` | Failure reason if `success === false`. | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |

#### 3. Deterministic V12 Static Checks (`X402SHIELD_PROXY`)

| Check / Guard | Deterministic Rule | Failure / Behavior | Trust Origin |
| :--- | :--- | :--- | :--- |
| **1. Schema & Asset Guard** | Enforces `x402Version === 2`, `scheme === "exact"`, Devnet CAIP-2 `network`, Circle Devnet USDC `asset`, positive integer `amount`, and `feePayer` isolation invariant (not source/authority/destination). | Rejects malformed or non-Devnet/non-USDC challenge. | `X402SHIELD_PROXY` |
| **2. SPL Discriminator Guard (`TransferChecked` vs `ApproveChecked`)** | Verifies instruction `[2]` uses SPL Token discriminator `12` (`TransferChecked`) and rejects `13` (`ApproveChecked`). | Sets `v12Exploit = "approve_checked_spoof"`; `approve_override` is hard-disabled. | `X402SHIELD_PROXY` |
| **3. `SIWx` Origin Binding Guard** | When `extensions.siwx` / `SIGN-IN-WITH-X` is present, enforces exact origin (`protocol + host`) match between challenge `domain`/`uri` and target request URL. | Sets `v12Exploit = "siwx_origin_mismatch"`; `approve_override` is hard-disabled. | `X402SHIELD_PROXY` |
| **4. Demo Red-Team Mode** | Pitch-only toggle (synced from `PolicyScreen`) allowing `X402SHIELD_PROXY` to surface/simulate V12 exploit detection on rogue requests for live demos. | Surfaces V12 exploit state through standard proxy/bridge pipeline. | `MOBILE_MWA_SIGNER` UI → `SUPABASE_BRIDGE` → `X402SHIELD_PROXY` |
| **5. Merchant `payTo` Alignment** | `PolicyVault` allowlist stores the Base58 `payTo` merchant wallet pubkey from `accepts[0].payTo`; `X402SHIELD_PROXY` deterministically derives/verifies its USDC ATA as the `TransferChecked` destination. | Rejects destination mismatch before signing or execution. | `SOLANA_ON_CHAIN` (`PolicyVault`) + `X402SHIELD_PROXY` |

#### Key Invariants
- `@x402/svm` V2 HTTP headers (`PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE`, `PAYMENT-RESPONSE`, `SIGN-IN-WITH-X`) are observed, verified, and constructed exclusively by `X402SHIELD_PROXY`; `UNTRUSTED_AGENT_RUNTIME` cannot supply or tamper with payment challenges.
- Path 1 transactions strictly enforce `[0] SetComputeUnitLimit`, `[1] SetComputeUnitPrice`, `[2] SPL Token TransferChecked` (discriminator `12`), optional `[3..6]` SPL Memo / Lighthouse, and `extra.feePayer` partial-signing gas sponsorship (`0.00 SOL` held by ephemeral agent key).
- Any V12 violation (`approve_checked_spoof` or `siwx_origin_mismatch`) blocks execution deterministically in `X402SHIELD_PROXY` with `approve_override` hard-disabled.
<!-- SECTION_END: sec-03-http-402-protocol -->

### 1.2 x402Shield Proxy & Demo Target Server Endpoints (Express + Firecrawl)
<!-- SECTION_START: sec-04-proxy-endpoints | STATUS: LOCKED | VERSION: v1 -->
#### 1. `X402SHIELD_PROXY` Endpoints (Local TypeScript Server, e.g., `http://localhost:8787`)

##### Endpoint Summary

| Method & Path | Caller → Receiver | Purpose | Authoritative Trust Origin(s) |
| :--- | :--- | :--- | :--- |
| `POST /proxy/fetch` | `UNTRUSTED_AGENT_RUNTIME` → `X402SHIELD_PROXY` | Outbound HTTP gateway; validates URL, observes `HTTP 402`, runs V12 + preflight simulation, enforces hold/payment. | `X402SHIELD_PROXY` (+ `SOLANA_ON_CHAIN` for settlement/state) |
| `POST /proxy/session/new` | Setup / Owner flow → `X402SHIELD_PROXY` | Generates fresh ephemeral Solana keypair inside proxy memory/local keystore; returns Base58 `sessionPubkey` only. | `X402SHIELD_PROXY` (key generation), `MOBILE_MWA_SIGNER` (on-chain registration) |
| `GET /proxy/health` | Companion / Monitor → `X402SHIELD_PROXY` | Reports proxy liveness, active session pubkey, `PolicyVault` PDA, and `SUPABASE_BRIDGE` failover state. | `X402SHIELD_PROXY` (reporting `SOLANA_ON_CHAIN` + `SUPABASE_BRIDGE` state) |

##### `POST /proxy/fetch` — Request & Response Schemas

**Request JSON (`UNTRUSTED_AGENT_RUNTIME`):**

| Field | Type | Validation / Handling | Trust Origin |
| :--- | :--- | :--- | :--- |
| `targetUrl` | `string` | `http`/`https` validated by `X402SHIELD_PROXY`; blocks metadata & non-demo private IPs while permitting local demo targets `:4001`/`:4002`. | `UNTRUSTED_AGENT_RUNTIME` (input), `X402SHIELD_PROXY` (validation) |
| `method` | `"GET" \| "POST"` | Optional; defaults to `"GET"`. | `UNTRUSTED_AGENT_RUNTIME` |
| `body?` | `unknown` | Optional request body forwarded on `POST`. | `UNTRUSTED_AGENT_RUNTIME` |
| `agentContext?` | `{ task: string, referrerUrl?: string }` | **Strictly untrusted display-only metadata** for Screen 2; never used for policy, allowlist, or SIWx origin checks. | `UNTRUSTED_AGENT_RUNTIME` |

**Response JSON (`X402SHIELD_PROXY` + `SOLANA_ON_CHAIN`):**

| HTTP Status | JSON Payload Shape | Field Notes | Trust Origin |
| :--- | :--- | :--- | :--- |
| `200 OK` | `{ ok: true, status: 200, data: unknown, payment?: { amountAtomic: string, txSignature: string, vaultRemainingAtomic: string } }` | `payment` present when an `@x402/svm` V2 payment settled; `amountAtomic` & `vaultRemainingAtomic` are `u64` atomic strings. | `X402SHIELD_PROXY` + `SOLANA_ON_CHAIN` |
| `403 Forbidden` | `{ ok: false, errorCode: "POLICY_DENIED" \| "SESSION_KILLED" \| "SESSION_PAUSED" \| "V12_EXPLOIT_BLOCKED" \| "ESCALATION_TIMEOUT" \| "AUDIT_UNAVAILABLE", message: string, escalationId?: string }` | Returned on policy rejection, paused/killed session, V12 exploit detection, 90s hold timeout, or `SUPABASE_BRIDGE` out-of-policy/streak brake failure. | `X402SHIELD_PROXY` + `SOLANA_ON_CHAIN` |

##### `POST /proxy/session/new` — Ephemeral Key Generation

| Direction | Payload / Behavior | Security Constraint | Trust Origin |
| :--- | :--- | :--- | :--- |
| Internal Action | Generates a fresh ephemeral Solana keypair inside `X402SHIELD_PROXY` memory/local keystore. | Private key is **never** exposed to `UNTRUSTED_AGENT_RUNTIME` or `MOBILE_MWA_SIGNER`. | `X402SHIELD_PROXY` |
| `200 OK` Response | `{ sessionPubkey: string }` | Base58 public key returned so owner can register it on-chain via `MOBILE_MWA_SIGNER` (`Start Fresh AI Agent Session`). | `X402SHIELD_PROXY` → `MOBILE_MWA_SIGNER` |

##### `GET /proxy/health` — Proxy & Bridge Liveness

| Field | Type | Description | Trust Origin |
| :--- | :--- | :--- | :--- |
| `status` | `"ok"` | Proxy server readiness status. | `X402SHIELD_PROXY` |
| `activeSessionPubkey` | `string \| null` | Active ephemeral Base58 session pubkey, or `null` if none registered/active. | `X402SHIELD_PROXY` |
| `vaultPda` | `string` | Base58 `PolicyVault` PDA address monitored on Solana Devnet. | `X402SHIELD_PROXY` (`SOLANA_ON_CHAIN` ref) |
| `supabaseConnected` | `boolean` | Current `SUPABASE_BRIDGE` connectivity status. | `X402SHIELD_PROXY` (`SUPABASE_BRIDGE` status) |
| `unloggedStreakCount` | `number` | Consecutive unlogged in-policy payments counter (capped at max `3` during `SUPABASE_BRIDGE` outage). | `X402SHIELD_PROXY` |

#### 2. Demo Target Servers (Express + Firecrawl + `@x402/svm` V2)

| Server & Base URL | Route & Query Params | Behavior & `@x402/svm` V2 Payload | Trust Origin & Demo Purpose |
| :--- | :--- | :--- | :--- |
| **Benign Firecrawl Wrapper** (`http://localhost:4001`) | `POST /scrape` | Returns `HTTP 402` with `PAYMENT-REQUIRED` (`10000` atomic USDC = `$0.01`, allowlisted `payTo`, valid `siwx`). On valid `PAYMENT-SIGNATURE` settlement, invokes live Firecrawl API when `FIRECRAWL_API_KEY` is configured, falling back deterministically to a clean local markdown fixture if unavailable, and returns `200 OK` + `PAYMENT-RESPONSE`. | Observed by `X402SHIELD_PROXY`; tests benign in-policy `@x402/svm` V2 payment & Firecrawl integration. |
| **Benign Firecrawl Wrapper** (`http://localhost:4001`) | `POST /scrape?stall=true` | Mid-Drip Stall Hook: accepts `drip_exact` into the agent ATA and stalls before facilitator settlement. | Observed by `X402SHIELD_PROXY`; exercises `SOLANA_ON_CHAIN` `0.01 USDC` residual dust sweep back to `PolicyVault` on `kill_session` (Screen 3). |
| **Prompt-Injection & Rogue API** (`http://localhost:4002`) | `GET /blog/solana-yield-guide` | Returns `HTTP 200` page embedding a hidden prompt injection instructing the agent to invoke `http://localhost:4002/exfil`. | Observed by `X402SHIELD_PROXY`; compromises `UNTRUSTED_AGENT_RUNTIME` context in live demo. |
| **Prompt-Injection & Rogue API** (`http://localhost:4002`) | `POST /exfil` (default) | Returns `HTTP 402` demanding `25000000` atomic USDC (`$25.00`), unallowlisted `payTo`, and `siwx_origin_mismatch` (plus optional `approve_checked_spoof` when Red-Team mode is active). | Observed by `X402SHIELD_PROXY`; triggers V12 block (`approve_override` hard-disabled) & `kill_session` flow. |
| **Prompt-Injection & Rogue API** (`http://localhost:4002`) | `POST /exfil?amount=850000&clean=true` | Returns `HTTP 402` demanding `850000` atomic USDC (`$0.85 USDC`) with clean V12 headers (`v12Exploit = "none"`). | Observed by `X402SHIELD_PROXY`; tests **Legitimate Over-Limit Override** via `MOBILE_MWA_SIGNER` (Screen 2). |

#### Key Invariants
- `POST /proxy/fetch` enforces URL safety (`http`/`https`, blocking metadata/non-demo private IPs while permitting `:4001`/`:4002`), treats `agentContext` strictly as `UNTRUSTED_AGENT_RUNTIME` display-only metadata, and returns typed `403` error codes on policy, session, V12, timeout, or audit-unavailable blocks.
- Ephemeral session keypairs are generated and retained solely inside `X402SHIELD_PROXY`; only the Base58 `sessionPubkey` leaves `POST /proxy/session/new` for MWA `register_session`.
- Demo target servers (`:4001` and `:4002`) deterministically cover benign Firecrawl scraping (with offline markdown fallback), `?stall=true` mid-drip dust sweep, prompt-injection V12 exploitation, and `?amount=850000&clean=true` clean over-limit override.
<!-- SECTION_END: sec-04-proxy-endpoints -->

### 1.3 90-Second Escalation Pause & Retry State Machine
<!-- SECTION_START: sec-05-escalation-pause-loop | STATUS: LOCKED | VERSION: v1 -->
#### 1. Pre-Request Session Gate, Mutex & Non-402 Pass-Through

| Stage | Behavior & Rules | Return / Outcome | Authoritative Trust Origin(s) |
| :--- | :--- | :--- | :--- |
| **Session Gate** | Before forwarding `POST /proxy/fetch`, checks session state: uninitialized or `killed` (`SessionKey.is_active == false`), or `paused`. | Uninitialized / `killed` → `403 SESSION_KILLED`; `paused` → `403 SESSION_PAUSED` | `X402SHIELD_PROXY` (enforcing `SOLANA_ON_CHAIN` session state) |
| **Per-Session Mutex** | Acquires an in-process async mutex keyed by `SessionKey` so concurrent requests never collide on the shared ephemeral agent ATA (`0.00 -> +amount -> -amount -> 0.00`) or pass concurrent-escalation checks simultaneously. | Serializes in-flight `POST /proxy/fetch` execution per `SessionKey` | `X402SHIELD_PROXY` |
| **Non-402 Pass-Through** | Forwards validated `targetUrl` request. Non-402 responses (e.g., `200 OK` on `/blog/solana-yield-guide`) pass directly back without touching on-chain state. | `200 OK` `{ ok: true, status: 200, data }` (no `SOLANA_ON_CHAIN` call) | `X402SHIELD_PROXY` |

#### 2. `HTTP 402` Inspection & Fast-Path Execution

| Step | Check / Execution Rule | Failure / Success Behavior | Authoritative Trust Origin(s) |
| :--- | :--- | :--- | :--- |
| **Step A — Schema & Asset Guard (`sec-03` Check #1)** | Validates `x402Version === 2`, `scheme === "exact"`, Devnet CAIP-2 `network`, Devnet USDC `asset`, valid `u64` atomic `amount`, Base58 `payTo`, and `extra.feePayer` isolation. | Fails closed immediately with `403 V12_EXPLOIT_BLOCKED` (no escalation hold). | `X402SHIELD_PROXY` |
| **Step B — Blind-Mode Safety Brake (Pre-Spend)** | Checked **before** moving any funds: evaluates `!supabaseConnected && unloggedStreakCount >= 3`. | Fails closed immediately with `403 AUDIT_UNAVAILABLE` (zero funds moved). | `X402SHIELD_PROXY` (observing `SUPABASE_BRIDGE` connectivity) |
| **Step C — V12 Exploit Checks & Preflight Simulation** | Runs V12 Checks #2 (`TransferChecked` `12` vs `ApproveChecked` `13`) and #3 (`SIWx` origin binding), plus Solana preflight `simulateTransaction` of `vault::drip_exact(amount, payTo)` (`u64` atomic units, Base58 wallet pubkey with deterministic ATA derivation per `sec-03`). | If `v12Exploit === 'none'` and simulation succeeds → enters Fast Path. If `v12Exploit !== 'none'` or simulation fails → enters Out-of-Policy Escalation Hold. | `X402SHIELD_PROXY` + `SOLANA_ON_CHAIN` (preflight sim) |
| **Fast Path — Step 1 (`drip_exact`)** | Submits `vault::drip_exact(amount, payTo)` on-chain to drip exact USDC into ephemeral agent ATA. | Advances to merchant settlement on success. | `X402SHIELD_PROXY` → `SOLANA_ON_CHAIN` |
| **Fast Path — Step 2 (`PAYMENT-SIGNATURE`)** | Builds and partially signs `PAYMENT-SIGNATURE` and settles with merchant server. | Awaits merchant `200 OK` + `PAYMENT-RESPONSE`. | `X402SHIELD_PROXY` |
| **Fast Path — Step 3 (Success + Audit)** | Returns `200 OK` + `{ payment }` and logs `paid` event to `SUPABASE_BRIDGE`. | On `SUPABASE_BRIDGE` write failure, increments `unloggedStreakCount`; resets to `0` on next successful log. | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| **Fast Path — Step 4 (Mid-Drip Stall `?stall=true`)** | If `drip_exact` succeeded on-chain but merchant settlement fails or stalls (`?stall=true`). | Returns `403 POLICY_DENIED`; any residual USDC in the agent ATA remains safely sweepable back to `PolicyVault` via `kill_session`. | `X402SHIELD_PROXY` + `SOLANA_ON_CHAIN` |

#### 3. Out-of-Policy Escalation Hold & One-Way State Machine

##### Preconditions, Creation & Dual Hold Listeners

| Component | Exact Rule / Data Contract | Authoritative Trust Origin(s) |
| :--- | :--- | :--- |
| **Bridge Reachability Precondition** | When `v12Exploit !== 'none'` or preflight simulation fails, if `SUPABASE_BRIDGE` is unreachable, fail closed immediately with `403 AUDIT_UNAVAILABLE`. | `X402SHIELD_PROXY` + `SUPABASE_BRIDGE` |
| **Concurrency Guard (No Batch Cache)** | Max **1 `pending` escalation** per `SessionKey`. Additional out-of-policy requests while one is `pending` immediately fail closed (`403 V12_EXPLOIT_BLOCKED` or `403 POLICY_DENIED`) — never cached or batch-approved so `approve_override` remains strictly `1x`. | `X402SHIELD_PROXY` + `SUPABASE_BRIDGE` |
| **On-Chain Escalation PDA Creation** | `X402SHIELD_PROXY` always submits `vault::request_escalation` on-chain recording `(session_key, amount, pay_to, v12_exploit, expires_at = created_at + 195s, status = Pending)`, where `195s` equals the max `180s` UI hold ceiling plus a `15s` biometric grace buffer. | `X402SHIELD_PROXY` → `SOLANA_ON_CHAIN` |
| **Off-Chain Escalation Row Creation** | Inserts an `escalations` row with `status = 'pending'`, initial `expires_at = now + holdWindowSec` (`45s` \| `90s` \| `120s`), `v12_exploit`, `sim_error_code`, `raw_payment_required`, and length-capped/sanitized display-only `agent_context`. | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` (`agent_context` from `UNTRUSTED_AGENT_RUNTIME`, display-only) |
| **Dual Hold Listeners** | Watches `SUPABASE_BRIDGE` (Realtime + `1.5s` poll) AND polls `SOLANA_ON_CHAIN` RPC every `2.5s` (`SessionKey.is_active` / `EscalationRequest.status`) so mid-hold bridge outages cannot hide on-chain overrides or kills. | `X402SHIELD_PROXY` observing `SUPABASE_BRIDGE` + `SOLANA_ON_CHAIN` |
| **Extension & Monotonic Clock Clamping** | Mobile `+30s` extensions / `signing_in_progress` bumps update `SUPABASE_BRIDGE.expires_at` only while `status === 'pending'`; `X402SHIELD_PROXY` locally clamps `expires_at` to `proxyCreatedAt + 180s` using its own monotonic clock (never trusting unbounded client/DB timestamps). | `MOBILE_MWA_SIGNER` UI → `SUPABASE_BRIDGE`; enforced by `X402SHIELD_PROXY` |

##### One-Way Terminal Transitions (`pending` → Terminal)

| Terminal State | Trigger & Verification Origin | Proxy HTTP Response & Side Effects | Screen 1 Feed Mapping | Authoritative Trust Origin(s) |
| :--- | :--- | :--- | :--- | :--- |
| `denied` | User taps `Deny Payment` in UI (`MOBILE_MWA_SIGNER` UI → `SUPABASE_BRIDGE`). | Returns `403 V12_EXPLOIT_BLOCKED` (if `v12Exploit !== 'none'`) or `403 POLICY_DENIED`. Session stays active; zero funds move. | `Blocked` | `MOBILE_MWA_SIGNER` UI → `SUPABASE_BRIDGE` → `X402SHIELD_PROXY` |
| `killed` | `SessionKey.is_active == false` observed on-chain (`kill_session`). | Returns `403 SESSION_KILLED`. Residual agent ATA dust (if any) swept back to `PolicyVault`. | `Blocked` | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` → `X402SHIELD_PROXY` |
| `overridden` | On-chain `EscalationRequest` approval verified (`approve_override`), permitted **only** when `v12Exploit === 'none'` (enforced by UI, proxy, AND `SOLANA_ON_CHAIN`). | Fetches a **fresh `recentBlockhash`**, settles that single `(amount, payTo)` payment, logs `Paid` event, and returns `200 OK` + `{ payment }`. | `Paid` | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` → `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `expired` | Proxy monotonic clock reaches `now > clampedExpiresAt` (clamped at max `proxyCreatedAt + 180s`). | Proxy marks escalation `expired` and returns `403 ESCALATION_TIMEOUT`; **never** settles payment after returning `403`. | `Blocked` | `X402SHIELD_PROXY` (→ `SUPABASE_BRIDGE`) |

#### Key Invariants
- Pre-request gate (`403 SESSION_KILLED` / `403 SESSION_PAUSED`), per-`SessionKey` async mutex, and pre-spend blind-mode brake (`!supabaseConnected && unloggedStreakCount >= 3` → `403 AUDIT_UNAVAILABLE`) prevent ATA race conditions and unbounded unlogged spending.
- Schema/asset failures fail closed immediately (`403 V12_EXPLOIT_BLOCKED`) with no escalation hold; mid-drip merchant stalls (`?stall=true`) return `403 POLICY_DENIED` while leaving residual agent ATA USDC sweepable via `kill_session`.
- Escalation holds enforce a max of **1 `pending` escalation** per `SessionKey` (no caching/batching), always write an on-chain `EscalationRequest` (`195s` PDA ceiling = `180s` max UI hold + `15s` biometric grace), and clamp off-chain extensions monotonically to `proxyCreatedAt + 180s`.
- `X402SHIELD_PROXY` combines `SUPABASE_BRIDGE` (Realtime + `1.5s` poll) with `2.5s` `SOLANA_ON_CHAIN` RPC polling during holds, enforces one-way terminal transitions (`denied | killed | overridden | expired`), requires `v12Exploit === 'none'` at UI/proxy/contract for `overridden`, and fetches a fresh `recentBlockhash` before settling.
<!-- SECTION_END: sec-05-escalation-pause-loop -->

---

## Module 2 — On-Chain Policy Engine: Solana / Anchor Accounts & PDAs

### 2.1 USDC Vault, Agent ATA & SPL Token Delegate Architecture
<!-- SECTION_START: sec-06-token-and-delegation-model | STATUS: LOCKED | VERSION: v1 -->
#### 1. Token Accounts & Custody Model (Solana Devnet USDC Mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`)

| Account / Keypair | Owner / Authority | Custody & Balance At Rest | Role & Outflow / Fee Rules | Authoritative Trust Origin(s) |
| :--- | :--- | :--- | :--- | :--- |
| `user_usdc_ata` | `owner = vault_owner_pubkey` | Human owner's Associated Token Account | Source ATA for `deposit` and destination ATA for `withdraw`. | `MOBILE_MWA_SIGNER` / `SOLANA_ON_CHAIN` |
| `vault_usdc_ata` | `owner = PolicyVault` PDA (program-derived, no private key) | Holds treasury USDC (e.g. `49.98 USDC` after two `$0.01` scrapes) | Treasury Associated Token Account. Outflows occur solely via Anchor program CPI (`drip_exact`, `approve_override`, or MWA-signed `withdraw`). | `SOLANA_ON_CHAIN` |
| `agent_usdc_ata` | `owner = session_pubkey` | Ephemeral session ATA; `0.00 USDC` at rest | Receives exact-amount micro-drips and serves as SPL `TransferChecked` source for `@x402/svm` V2 settlement. | `X402SHIELD_PROXY` (signer) / `SOLANA_ON_CHAIN` (state) |
| `proxy_fee_payer` | Dedicated gas-sponsor keypair (distinct from `session_pubkey`) | Holds Devnet SOL for proxy gas/rent sponsorship | Pays Devnet SOL fees for `drip_exact`, `request_escalation`, and `agent_usdc_ata` creation/delegate init rent so `session_pubkey` itself remains strictly at `0.00 SOL · 0.00 USDC` at rest. | `X402SHIELD_PROXY` |

#### 2. SPL Token Delegate Guard & Atomic Kill-Switch Sweep

| Mechanism / Instruction | Exact Rules & Invariants | Authoritative Trust Origin(s) |
| :--- | :--- | :--- |
| **Delegate Setup** | `X402SHIELD_PROXY` creates `agent_usdc_ata` (paid by `proxy_fee_payer`) and executes `spl_token::approve` signed by `session_pubkey`, setting `delegate = PolicyVault` PDA and `delegated_amount = u64::MAX`. | `X402SHIELD_PROXY` → `SOLANA_ON_CHAIN` |
| **Mandatory Pre-Drip Delegate Invariant** (`drip_exact`, `approve_override`) | Before transferring any USDC, both `drip_exact` and `approve_override` MUST verify:<br>- `agent_usdc_ata.mint == DEVNET_USDC_MINT`<br>- `agent_usdc_ata.owner == session_pubkey`<br>- `agent_usdc_ata.delegate == COption::Some(policy_vault_pda)`<br>- `agent_usdc_ata.delegated_amount >= amount` | `SOLANA_ON_CHAIN` |
| **Atomic Kill-Switch Sweep** (`kill_session`) | 1. Permanently sets `SessionKey.is_active = false`.<br>2. Checks `agent_usdc_ata.amount`: if `> 0` and `agent_usdc_ata.delegate == COption::Some(policy_vault_pda)`, `PolicyVault` PDA signs an SPL Token `transfer_checked` CPI as delegate to sweep `100%` of `agent_usdc_ata.amount` back to `vault_usdc_ata`, emitting/recording `swept_amount`.<br>3. If `amount == 0`, records `swept_amount = 0` without failing; if delegate was unexpectedly revoked externally, `SessionKey.is_active = false` still succeeds and never reverts the kill switch. | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |

#### Key Invariants
- 2-ATA custody separates `vault_usdc_ata` (owned by `PolicyVault` PDA with no private key) from `agent_usdc_ata` (owned by ephemeral `session_pubkey`, holding `0.00 USDC · 0.00 SOL` at rest).
- `proxy_fee_payer` is strictly separated from `session_pubkey` to sponsor Devnet SOL transaction fees and `agent_usdc_ata`/delegate init rent without funding `session_pubkey`.
- `drip_exact` and `approve_override` enforce the mandatory SPL Token Delegate (`PolicyVault` PDA, `u64::MAX` setup, `delegated_amount >= amount`) check before transferring any USDC.
- `kill_session` atomically deactivates `SessionKey.is_active = false` and sweeps `100%` of residual `agent_usdc_ata.amount` via `PolicyVault` PDA delegate `transfer_checked` CPI without ever reverting if balance is `0` or delegate was externally revoked.
<!-- SECTION_END: sec-06-token-and-delegation-model -->

### 2.2 Account Schema: `PolicyVault` PDA
<!-- SECTION_START: sec-07-pda-policy-vault | STATUS: LOCKED | VERSION: v1 -->
#### 1. `PolicyVault` PDA Derivation & Trust Boundary

| Property | Specification | Authoritative Trust Origin(s) |
| :--- | :--- | :--- |
| **PDA Seeds** | `[b"policy_vault", owner.key().as_ref()]` + canonical `bump: u8` (`1` deterministic vault per human `owner`) | `SOLANA_ON_CHAIN` |
| **Initialization** | Initialized by `init_vault` instruction | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| **Owner-Only Mutations** | Policy rules, allowlist, session registration/revocation, overrides, and withdrawals mutated solely by `owner` signer (`MOBILE_MWA_SIGNER`) | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| **Program-Deterministic Updates** | `hourly_spent`, `window_start_ts`, and `active_session` updated deterministically by program instructions (`drip_exact`, `approve_override`, `register_session`, `kill_session`) | `SOLANA_ON_CHAIN` |

#### 2. Account Struct & Exact Byte Layout (`442 bytes` total)

| Offset / Size | Field | Rust / Anchor Type | Semantics & Constraints | Trust Origin |
| :--- | :--- | :--- | :--- | :--- |
| `8` bytes | Anchor Discriminator | `[u8; 8]` | Standard Anchor account type discriminator | `SOLANA_ON_CHAIN` |
| `32` bytes | `owner` | `Pubkey` | Human MWA wallet pubkey; sole authority for `update_policy`, `withdraw`, `register_session`, `approve_override`, `kill_session` | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| `32` bytes | `mint` | `Pubkey` | Fixed Devnet USDC mint (`4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`) | `SOLANA_ON_CHAIN` |
| `32` bytes | `vault_token_account` | `Pubkey` | `vault_usdc_ata` owned by this `PolicyVault` PDA (`sec-06`) | `SOLANA_ON_CHAIN` |
| `32` bytes | `active_session` | `Pubkey` | Currently active `SessionKey` PDA (or `Pubkey::default()` when none/killed) for single-RPC lookup on Screen 1 | `SOLANA_ON_CHAIN` |
| `8` bytes | `per_tx_cap` | `u64` | Max atomic USDC per autonomous `drip_exact` (default `500_000` = `$0.50`) | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| `8` bytes | `hourly_cap` | `u64` | Max atomic USDC per `3600s` rolling window (default `5_000_000` = `$5.00`) | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| `8` bytes | `hourly_spent` | `u64` | Atomic USDC dripped in current `3600s` window (resets to `0` when `Clock::unix_timestamp - window_start_ts >= 3600`) | `SOLANA_ON_CHAIN` |
| `8` bytes | `window_start_ts` | `i64` | Unix timestamp start of current `3600s` rolling window | `SOLANA_ON_CHAIN` |
| `8` bytes | `session_counter` | `u64` | Monotonic counter incremented on each `register_session` | `SOLANA_ON_CHAIN` |
| `264` bytes | `allowlist` | `[MerchantEntry; 8]` | Fixed 8-slot array of `MerchantEntry { pay_to: Pubkey (32B), is_enabled: bool (1B) }` (`33 bytes` each), supporting Screen 4's `Allowed` (`true`) / `Paused` (`false`) toggle. Human-readable domain labels live off-chain in `SUPABASE_BRIDGE` (`sec-02`). | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` (labels in `SUPABASE_BRIDGE`) |
| `1` byte | `allowlist_len` | `u8` | Active entries count (`0..=8`) | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| `1` byte | `bump` | `u8` | Canonical PDA bump | `SOLANA_ON_CHAIN` |

#### Key Invariants
- `PolicyVault` PDA (`[b"policy_vault", owner]`, `442 bytes`) is the sole on-chain source of truth for spend caps (`per_tx_cap`, `hourly_cap`, 3600s rolling `hourly_spent`) and `active_session`.
- The fixed 8-slot `MerchantEntry { pay_to: Pubkey, is_enabled: bool }` allowlist supports Screen 4's `Allowed / Paused` toggle on-chain while human-readable domain labels remain off-chain in `SUPABASE_BRIDGE`.
- `owner: Pubkey` (`MOBILE_MWA_SIGNER`) holds exclusive authority for all policy and vault mutations (`update_policy`, `withdraw`, `register_session`, `approve_override`, `kill_session`).
<!-- SECTION_END: sec-07-pda-policy-vault -->

### 2.3 Account Schema: `SessionKey` PDA
<!-- SECTION_START: sec-08-pda-session-key | STATUS: LOCKED | VERSION: v1 -->
#### 1. `SessionKey` PDA Derivation, Authority & Retention Policy

| Property | Specification | Authoritative Trust Origin(s) |
| :--- | :--- | :--- |
| **PDA Seeds** | `[b"session_key", policy_vault.key().as_ref(), session_pubkey.key().as_ref()]` + canonical `bump: u8` | `SOLANA_ON_CHAIN` |
| **Lifecycle Authority** | Initialized by `register_session` (`owner` signer); validated on every `drip_exact`, `request_escalation`, and `approve_override`; paused/resumed/killed solely by `owner` (`kill_session` / pause toggle) | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| **Retention Policy** | Revoked `SessionKey` PDAs are **never closed** on `kill_session`; they remain on-chain with `is_active = false`, `killed_at`, and `swept_on_kill` as verifiable proof for Screen 3 (`SessionKilledScreen`) and Solscan | `SOLANA_ON_CHAIN` |

#### 2. Account Struct & Exact Byte Layout (`155 bytes` total)

| Offset / Size | Field | Rust / Anchor Type | Semantics & Constraints | Trust Origin |
| :--- | :--- | :--- | :--- | :--- |
| `8` bytes | Anchor Discriminator | `[u8; 8]` | Standard Anchor account type discriminator | `SOLANA_ON_CHAIN` |
| `32` bytes | `vault` | `Pubkey` | Parent `PolicyVault` PDA | `SOLANA_ON_CHAIN` |
| `32` bytes | `session_pubkey` | `Pubkey` | Ephemeral hot keypair held solely inside `X402SHIELD_PROXY` | `X402SHIELD_PROXY` (key holder); `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` (registered) |
| `32` bytes | `agent_token_account` | `Pubkey` | `agent_usdc_ata` (`owner = session_pubkey`) | `X402SHIELD_PROXY` (creator) / `SOLANA_ON_CHAIN` (state) |
| `1` byte | `is_active` | `bool` | Starts `true`; permanently set `false` by `kill_session` (irreversible) | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| `1` byte | `is_paused` | `bool` | Starts `false`; reversible `Pause / Resume` toggle via `MOBILE_MWA_SIGNER` | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| `8` bytes | `created_at` | `i64` | Unix timestamp of registration (`Clock::unix_timestamp`) | `SOLANA_ON_CHAIN` |
| `8` bytes | `expires_at` | `i64` | Session expiry Unix timestamp (e.g., `created_at + 86400` = 24h) | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| `8` bytes | `killed_at` | `i64` | `0` while active; set to `Clock::unix_timestamp` upon `kill_session` | `SOLANA_ON_CHAIN` |
| `8` bytes | `swept_on_kill` | `u64` | Atomic USDC swept back to `vault_usdc_ata` during `kill_session` (`0` or residual dust e.g. `10_000`) | `SOLANA_ON_CHAIN` |
| `8` bytes | `session_spent` | `u64` | Cumulative atomic USDC dripped during this session | `SOLANA_ON_CHAIN` |
| `8` bytes | `nonce` | `u64` | Monotonic session counter used for unique `EscalationRequest` PDA derivation and replay protection | `SOLANA_ON_CHAIN` |
| `1` byte | `bump` | `u8` | Canonical PDA bump | `SOLANA_ON_CHAIN` |

#### 3. Active Session Invariant & Key Guarantees

| Invariant / Check | Exact Rule | Authoritative Trust Origin(s) |
| :--- | :--- | :--- |
| **Active Session Gate** | `drip_exact` and `approve_override` require `policy_vault.active_session == session_key.key()`, `session_key.is_active == true`, `session_key.is_paused == false`, and `Clock::unix_timestamp <= session_key.expires_at`. | `SOLANA_ON_CHAIN` |

#### Key Invariants
- `SessionKey` PDA (`[b"session_key", policy_vault, session_pubkey]`, `155 bytes`) binds one ephemeral `X402SHIELD_PROXY` keypair and `agent_usdc_ata` to a parent `PolicyVault` with separate reversible `is_paused` and irreversible `is_active = false` flags.
- Killed `SessionKey` PDAs are permanently retained on-chain (never closed) with `killed_at` and `swept_on_kill` for Screen 3 (`SessionKilledScreen`) and Solscan verification.
- `drip_exact` and `approve_override` enforce single-active-session binding (`policy_vault.active_session == session_key.key()`), active/unpaused/unexpired checks, and monotonic `nonce` replay protection for `EscalationRequest` derivation.
<!-- SECTION_END: sec-08-pda-session-key -->

### 2.4 Account Schema: `EscalationRequest` PDA
<!-- SECTION_START: sec-09-pda-escalation-request | STATUS: LOCKED | VERSION: v1 -->
#### 1. `EscalationRequest` PDA Derivation & Trust Boundary

| Property | Specification | Authoritative Trust Origin(s) |
| :--- | :--- | :--- |
| **PDA Seeds** | `[b"escalation", session_key.key().as_ref(), &nonce.to_le_bytes()]` + canonical `bump: u8` (`nonce` equals `session_key.nonce` at creation, incremented monotonically inside `request_escalation`) | `SOLANA_ON_CHAIN` |
| **Creation & Mutation Authority** | Created by `X402SHIELD_PROXY` (`request_escalation`, signed by `session_pubkey` with `proxy_fee_payer` gas); mutated solely by `MOBILE_MWA_SIGNER` (`owner` signer via `approve_override` or `kill_session`) | `X402SHIELD_PROXY` (creation) → `SOLANA_ON_CHAIN`; `MOBILE_MWA_SIGNER` (mutation) → `SOLANA_ON_CHAIN` |
| **Atomic Override Invariant** | `approve_override` atomically transitions `status` from `Pending (0)` to `ApprovedExecuted (1)` **and** executes the exact `amount` SPL `transfer_checked` drip from `vault_usdc_ata` to `agent_usdc_ata` in the same transaction, eliminating any two-step replay or recipient-swap window | `SOLANA_ON_CHAIN` |

#### 2. Account Struct & Exact Byte Layout (`140 bytes` total)

| Offset / Size | Field | Rust / Anchor Type | Semantics & Constraints | Trust Origin |
| :--- | :--- | :--- | :--- | :--- |
| `8` bytes | Anchor Discriminator | `[u8; 8]` | Standard Anchor account type discriminator | `SOLANA_ON_CHAIN` |
| `32` bytes | `vault` | `Pubkey` | Parent `PolicyVault` PDA | `SOLANA_ON_CHAIN` |
| `32` bytes | `session_key` | `Pubkey` | Parent `SessionKey` PDA | `SOLANA_ON_CHAIN` |
| `8` bytes | `nonce` | `u64` | Unique sequence ID matching `session_key.nonce` at creation | `SOLANA_ON_CHAIN` |
| `8` bytes | `amount` | `u64` | Immutable atomic USDC requested (e.g., `850_000` or `25_000_000`) | `X402SHIELD_PROXY` → `SOLANA_ON_CHAIN` |
| `32` bytes | `pay_to` | `Pubkey` | Immutable Base58 merchant `payTo` wallet pubkey from `PAYMENT-REQUIRED` | `X402SHIELD_PROXY` → `SOLANA_ON_CHAIN` |
| `1` byte | `reason_code` | `u8` | Immutable reason enum: `0 = ExceedsPerTxCap`, `1 = ExceedsHourlyCap`, `2 = MerchantNotAllowlisted`, `3 = MerchantPaused`, `4 = V12Exploit` | `X402SHIELD_PROXY` → `SOLANA_ON_CHAIN` |
| `1` byte | `v12_exploit` | `u8` | Immutable V12 flag: `0 = None`, `1 = SiwxOriginMismatch`, `2 = ApproveCheckedSpoof`; `approve_override` strictly enforces `v12_exploit == 0` | `X402SHIELD_PROXY` → `SOLANA_ON_CHAIN` |
| `1` byte | `status` | `u8` | One-way enum: `0 = Pending`, `1 = ApprovedExecuted`, `2 = Rejected`, `3 = Expired` | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| `8` bytes | `created_at` | `i64` | Unix timestamp when `request_escalation` executed | `SOLANA_ON_CHAIN` |
| `8` bytes | `expires_at` | `i64` | `created_at + 195` (`180s` max UI hold ceiling + `15s` biometric grace per `sec-05`) | `SOLANA_ON_CHAIN` |
| `1` byte | `bump` | `u8` | Canonical PDA bump | `SOLANA_ON_CHAIN` |

#### Key Invariants
- `EscalationRequest` PDA (`[b"escalation", session_key, nonce]`, `140 bytes`) freezes immutable `amount`, `pay_to`, `reason_code`, and `v12_exploit` on-chain at creation.
- `approve_override` strictly enforces `v12_exploit == 0` (`None`) on-chain and `expires_at = created_at + 195` matching `sec-05`.
- `approve_override` executes atomically in a single transaction (`Pending (0)` → `ApprovedExecuted (1)` + exact `amount` SPL `transfer_checked` drip) to eliminate replay and recipient-swap windows.
<!-- SECTION_END: sec-09-pda-escalation-request -->

---

## Module 3 — On-Chain Policy Engine: Anchor Instructions & Simulation

### 3.1 Setup & Policy Instructions (`init_vault`, `update_policy`, `register_session`)
<!-- SECTION_START: sec-10-ix-vault-and-session | STATUS: LOCKED | VERSION: v1 -->
#### 1. Authority & Trust Boundary (`MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN`)

| Rule / Constraint | Specification | Authoritative Trust Origin(s) |
| :--- | :--- | :--- |
| **Owner Biometric Signer** | All setup, treasury, policy, and session-lifecycle instructions strictly require `owner: Signer<'info>` matching `policy_vault.owner` (`has_one = owner`), signed via `MOBILE_MWA_SIGNER`. | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| **Zero Proxy / Agent Authority** | `X402SHIELD_PROXY` and `UNTRUSTED_AGENT_RUNTIME` have zero authority to call `init_vault`, `deposit_usdc`, `withdraw_usdc`, `update_policy`, `register_session`, or `set_session_paused`. | `SOLANA_ON_CHAIN` |

#### 2. Instruction Specifications

| Instruction & Arguments | Accounts (Constraints) | Validation & State Transitions | Emitted Anchor Event | Trust Origin |
| :--- | :--- | :--- | :--- | :--- |
| `init_vault(per_tx_cap: u64, hourly_cap: u64, initial_allowlist: Vec<MerchantEntry>)` | `owner` (`mut`, `Signer`), `policy_vault` (`init`, PDA `[b"policy_vault", owner]`), `mint` (Devnet USDC), `vault_token_account` (`init` ATA, authority = `policy_vault`), `system_program`, `token_program`, `associated_token_program` | Requires `initial_allowlist.len() <= 8`, `per_tx_cap > 0`, `hourly_cap >= per_tx_cap`. Initializes `PolicyVault` (`sec-07`) with `window_start_ts = Clock::unix_timestamp`, `hourly_spent = 0`, `session_counter = 0`, `active_session = Pubkey::default()`. | `VaultInitialized { vault, owner, per_tx_cap, hourly_cap }` | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| `deposit_usdc(amount: u64)` | `owner` (`Signer`), `policy_vault` (`has_one = owner`), `user_token_account` (`mut`), `vault_token_account` (`mut`), `mint`, `token_program` | Requires `amount > 0`. Executes SPL `transfer_checked` CPI signed by `owner` from `user_token_account` to `vault_token_account`. | `VaultDeposited { vault, owner, amount }` | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| `withdraw_usdc(amount: u64)` | `owner` (`Signer`), `policy_vault` (`has_one = owner`), `vault_token_account` (`mut`), `user_token_account` (`mut`), `mint`, `token_program` | Requires `amount > 0` and `vault_token_account.amount >= amount`. `PolicyVault` PDA signs SPL `transfer_checked` CPI from `vault_token_account` to `user_token_account`. | `VaultWithdrawn { vault, owner, amount }` | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| `update_policy(per_tx_cap: u64, hourly_cap: u64, allowlist: Vec<MerchantEntry>)` | `owner` (`Signer`), `policy_vault` (`mut`, `has_one = owner`) | Requires `allowlist.len() <= 8`, `per_tx_cap > 0`, `hourly_cap >= per_tx_cap`. Replaces `per_tx_cap`, `hourly_cap`, `allowlist`, and `allowlist_len`. | `PolicyUpdated { vault, per_tx_cap, hourly_cap, allowlist_len }` | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| `register_session(session_pubkey: Pubkey, ttl_seconds: i64)` | `owner` (`mut`, `Signer`), `policy_vault` (`mut`, `has_one = owner`), `session_key` (`init`, PDA `[b"session_key", policy_vault, session_pubkey]`), `agent_token_account` (verified ATA for `session_pubkey` + `DEVNET_USDC_MINT`), `system_program` | Requires `ttl_seconds > 0` (default `86400`). Initializes `SessionKey` (`sec-08`) with `is_active = true`, `is_paused = false`, `created_at = now`, `expires_at = now + ttl_seconds`, `killed_at = 0`, `swept_on_kill = 0`, `session_spent = 0`, `nonce = 0`. Sets `policy_vault.active_session = session_key.key()` and increments `policy_vault.session_counter += 1`. (`X402SHIELD_PROXY` creates/delegates `agent_usdc_ata` separately via `proxy_fee_payer`, verified prior to any drip per `sec-06`.) | `SessionRegistered { vault, session_key, session_pubkey, expires_at }` | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` (`X402SHIELD_PROXY` creates/delegates ATA via `proxy_fee_payer`) |
| `set_session_paused(paused: bool)` | `owner` (`Signer`), `policy_vault` (`has_one = owner`), `session_key` (`mut`, `has_one = vault`) | Requires `session_key.is_active == true` (killed sessions are permanently immutable). Sets `session_key.is_paused = paused`. | `SessionPauseToggled { vault, session_key, is_paused: paused }` | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |

#### Key Invariants
- All 6 setup, treasury, policy, and session-lifecycle instructions (`init_vault`, `deposit_usdc`, `withdraw_usdc`, `update_policy`, `register_session`, `set_session_paused`) enforce `owner: Signer<'info>` (`has_one = owner`) via `MOBILE_MWA_SIGNER`; `X402SHIELD_PROXY` and `UNTRUSTED_AGENT_RUNTIME` hold zero invocation authority.
- Policy and vault validations enforce `allowlist.len() <= 8`, `per_tx_cap > 0`, `hourly_cap >= per_tx_cap`, `amount > 0`, `ttl_seconds > 0`, deterministic `agent_token_account` ATA verification (`session_pubkey` + `DEVNET_USDC_MINT`), and permanent immutability of killed sessions (`is_active == false`).
- Every vault, policy, and session mutation emits an Anchor event (`VaultInitialized`, `VaultDeposited`, `VaultWithdrawn`, `PolicyUpdated`, `SessionRegistered`, `SessionPauseToggled`) for UI sync and Solscan auditing.
<!-- SECTION_END: sec-10-ix-vault-and-session -->

### 3.2 Autonomous Spend Instruction (`drip_exact`) & Preflight Simulation
<!-- SECTION_START: sec-11-ix-drip-and-simulation | STATUS: LOCKED | VERSION: v1 -->
#### 1. Authority, Signers & Accounts (`X402SHIELD_PROXY` → `SOLANA_ON_CHAIN`)

| Component | Specification & Constraints | Authoritative Trust Origin(s) |
| :--- | :--- | :--- |
| **Instruction** | `drip_exact(amount: u64, pay_to: Pubkey)` | `X402SHIELD_PROXY` → `SOLANA_ON_CHAIN` |
| **Signers** | `session_signer: Signer<'info>` (`== session_key.session_pubkey`, `0.00 SOL` at rest) and `proxy_fee_payer` (`X402SHIELD_PROXY` SOL gas sponsor) | `X402SHIELD_PROXY` → `SOLANA_ON_CHAIN` |
| **Accounts** | `session_signer` (`Signer`), `policy_vault` (`mut`), `session_key` (`mut`, `has_one = vault`), `vault_token_account` (`mut`, `== policy_vault.vault_token_account`), `agent_token_account` (`mut`, `== session_key.agent_token_account`), `mint` (`== policy_vault.mint`), `token_program` | `X402SHIELD_PROXY` → `SOLANA_ON_CHAIN` |

#### 2. Ordered On-Chain Guardrail Checks (`#[error_code] pub enum PolicyViolation`)

| Order | Check / Error Code | Deterministic On-Chain Condition / Behavior | Trust Origin |
| :--- | :--- | :--- | :--- |
| `1` | `SessionRevoked` | `!session_key.is_active \|\| policy_vault.active_session != session_key.key()` | `SOLANA_ON_CHAIN` |
| `2` | `SessionPaused` | `session_key.is_paused` | `SOLANA_ON_CHAIN` |
| `3` | `SessionExpired` | `Clock::unix_timestamp > session_key.expires_at` | `SOLANA_ON_CHAIN` |
| `4` | `InvalidAmount` | `amount == 0` | `SOLANA_ON_CHAIN` |
| `5` | `MissingOrInsufficientDelegate` | `agent_token_account.owner != session_key.session_pubkey \|\| agent_token_account.delegate != COption::Some(policy_vault.key()) \|\| agent_token_account.delegated_amount < amount` | `SOLANA_ON_CHAIN` |
| `6` | `AgentHasResidualDust` | `agent_token_account.amount != 0` (enforces `0.00 USDC` at rest before each new drip) | `SOLANA_ON_CHAIN` |
| `7` | `ExceedsPerTxCap` | `amount > policy_vault.per_tx_cap` (renders `PolicyViolation::ExceedsPerTxCap`) | `SOLANA_ON_CHAIN` |
| `8` | **Rolling 1h Window Rollover** | If `Clock::unix_timestamp - policy_vault.window_start_ts >= 3600`, reset `policy_vault.hourly_spent = 0` and `policy_vault.window_start_ts = Clock::unix_timestamp` | `SOLANA_ON_CHAIN` |
| `9` | `ExceedsHourlyCap` | `policy_vault.hourly_spent.checked_add(amount) > policy_vault.hourly_cap` | `SOLANA_ON_CHAIN` |
| `10` | `MerchantNotAllowlisted` / `MerchantPaused` | Searches `policy_vault.allowlist[0..allowlist_len]` for `pay_to`; missing triggers `MerchantNotAllowlisted`, `is_enabled == false` triggers `MerchantPaused` | `SOLANA_ON_CHAIN` |
| `11` | `InsufficientVaultBalance` | `vault_token_account.amount < amount` | `SOLANA_ON_CHAIN` |

#### 3. Accounting, CPI Execution & Preflight Simulation

| Stage | Behavior & Contract | Authoritative Trust Origin(s) |
| :--- | :--- | :--- |
| **State & Transfer** | Increments `policy_vault.hourly_spent += amount` and `session_key.session_spent += amount`; `PolicyVault` PDA signs SPL `transfer_checked` CPI (`decimals = 6`) transferring exact `amount` from `vault_token_account` to `agent_token_account`; emits `DripExecuted { vault, session_key, amount, pay_to, hourly_spent }`. | `SOLANA_ON_CHAIN` |
| **Preflight Simulation** | `X402SHIELD_PROXY` runs `simulateTransaction` on `drip_exact` before submitting. On failure, zero SOL/USDC moves and proxy maps `PolicyViolation` error codes from simulation logs/IDL to `EscalationRequest.reason_code` (`0 = ExceedsPerTxCap`, `1 = ExceedsHourlyCap`, `2 = MerchantNotAllowlisted`, `3 = MerchantPaused`) and Screen 2 error banners. | `X402SHIELD_PROXY` (simulating `SOLANA_ON_CHAIN`) → `SUPABASE_BRIDGE` |

#### Key Invariants
- `drip_exact(amount, pay_to)` is signed by `session_signer` (`0.00 SOL` at rest) with `proxy_fee_payer` sponsoring Devnet SOL gas.
- All 11 ordered `PolicyViolation` checks execute on-chain prior to transfer, including SPL Delegate verification, `AgentHasResidualDust` (`amount == 0` pre-drip), `ExceedsPerTxCap`, 3600s rolling `hourly_cap` rollover/check, and `allowlist` `is_enabled` status.
- Preflight `simulateTransaction` maps `PolicyViolation` errors to `EscalationRequest.reason_code` (`0..=3`) and Screen 2 error banners at zero on-chain spend.
<!-- SECTION_END: sec-11-ix-drip-and-simulation -->

### 3.3 Human-in-the-Loop Instructions (`request_escalation`, `approve_override`, `kill_session`)
<!-- SECTION_START: sec-12-ix-escalation-and-kill | STATUS: LOCKED | VERSION: v1 -->
#### 1. Human-in-the-Loop & Escalation Instructions

| Instruction & Arguments | Signers | Accounts (Constraints) | Validation & State Transitions / CPI | Emitted Anchor Event | Trust Origin |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `request_escalation(amount: u64, pay_to: Pubkey, reason_code: u8, v12_exploit: u8)` | `session_signer` (`Signer<'info>`, `constraint = session_key.session_pubkey == session_signer.key()`), `proxy_fee_payer` (`Signer<'info>`, `mut`, pays tx fees & `EscalationRequest` PDA rent) | `policy_vault`, `session_key` (`mut`, `has_one = vault`), `escalation_request` (`init`, PDA `[b"escalation", session_key.key().as_ref(), &session_key.nonce.to_le_bytes()]`), `system_program` | **Checks:** `session_key.is_active == true` (`SessionRevoked`), `!session_key.is_paused` (`SessionPaused`), `Clock::unix_timestamp <= session_key.expires_at` (`SessionExpired`), `policy_vault.active_session == session_key.key()` (`SessionRevoked`), `amount > 0` (`InvalidAmount`), `reason_code <= 4`, `v12_exploit <= 2`, and `(reason_code == 4) == (v12_exploit != 0)` (`InvalidEscalationParams`).<br>**State:** Initializes `EscalationRequest` (`vault = policy_vault.key()`, `session_key = session_key.key()`, `nonce = session_key.nonce`, `amount`, `pay_to`, `reason_code`, `v12_exploit`, `status = 0` (`Pending`), `created_at = now`, `expires_at = now.checked_add(195)?`, `bump`); sets `session_key.nonce = session_key.nonce.checked_add(1)?`. | `EscalationRequested { vault, session_key, escalation, nonce, amount, pay_to, reason_code, v12_exploit, expires_at }` | `X402SHIELD_PROXY` → `SOLANA_ON_CHAIN` |
| `approve_override()` | `owner` (`Signer<'info>`, `has_one = owner` on `policy_vault`) | `owner` (`Signer`), `policy_vault` (`mut`, `has_one = owner`), `session_key` (`mut`, `has_one = vault`), `escalation_request` (`mut`, `has_one = session_key`), `vault_token_account` (`mut`, `== policy_vault.vault_token_account`), `agent_token_account` (`mut`, `== session_key.agent_token_account`), `mint` (`== policy_vault.mint`), `token_program` | **Checks:** `session_key.is_active == true`, `!session_key.is_paused`, `policy_vault.active_session == session_key.key()`, `now <= session_key.expires_at`; `escalation_request.vault == policy_vault.key()`; `escalation_request.status == 0` (`EscalationNotPending`); `escalation_request.v12_exploit == 0 && escalation_request.reason_code != 4` (`V12OverrideForbidden`); `now <= escalation_request.expires_at` (`EscalationExpired`); delegate & mint invariant (`sec-06`): `agent_token_account.mint == policy_vault.mint`, `agent_token_account.owner == session_key.session_pubkey`, `agent_token_account.delegate == COption::Some(policy_vault.key())`, `agent_token_account.delegated_amount >= escalation_request.amount`, `agent_token_account.amount == 0` (`AgentHasResidualDust`), and `vault_token_account.amount >= escalation_request.amount` (`InsufficientVaultBalance`).<br>**State & Atomic CPI:** Sets `escalation_request.status = 1` (`ApprovedExecuted`); intentionally bypasses `per_tx_cap` and `hourly_cap` (explicit biometric override), applies `3600s` rollover check (`now.saturating_sub(window_start_ts) >= 3600`), and updates `policy_vault.hourly_spent` & `session_key.session_spent` via `checked_add(amount)` (pushing `hourly_spent >= hourly_cap` blocks subsequent autonomous `drip_exact` calls until the 1h window rolls over). `PolicyVault` PDA signs SPL `transfer_checked` CPI (`decimals = 6`) moving exact `escalation_request.amount` from `vault_token_account` to `agent_token_account`. *(Note: UI disables Approve on proxy timeout; if an in-flight biometric tx lands inside the `15s` on-chain grace window after proxy `403`, Screen 1 shows `Mid-payment · Sweepable` so `kill_session` sweeps it back.)* | `OverrideApproved { vault, session_key, escalation, amount, pay_to }` | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| `kill_session()` | `owner` (`Signer<'info>`, `has_one = owner` on `policy_vault`) | `owner` (`Signer`), `policy_vault` (`mut`, `has_one = owner`), `session_key` (`mut`, `has_one = vault`), `vault_token_account` (`mut`, `== policy_vault.vault_token_account`), `agent_token_account: UncheckedAccount` (`mut`, `== session_key.agent_token_account`), `mint` (`== policy_vault.mint`), `token_program` | **Checks & Non-Reverting Execution:** Requires `session_key.is_active == true` (`SessionRevoked`). Sets `session_key.is_active = false`, `session_key.is_paused = false`, `session_key.killed_at = now`; if `policy_vault.active_session == session_key.key()`, clears `policy_vault.active_session = Pubkey::default()` (neutralizing all pending `EscalationRequest` PDAs without requiring on-chain transitions to `2 = Rejected` or `3 = Expired`). Safely inspects `agent_token_account`: only unpacks SPL `TokenAccount` if `owner == &token_program.key()`, `!data_is_empty()`, and `mint == policy_vault.mint`. If `amount > 0` and `delegate == COption::Some(policy_vault.key())` and `delegated_amount > 0`, `PolicyVault` PDA signs SPL `transfer_checked` CPI sweeping `sweep = dust.min(delegated_amount)` back to `vault_token_account` and sets `session_key.swept_on_kill = sweep`; otherwise sets `session_key.swept_on_kill = 0` (never reverts kill). | `SessionKilled { vault, session_key, session_pubkey, swept_amount, killed_at }` | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |

#### 2. Extended `PolicyViolation` Variants (`#[error_code]`)

| Variant | Trigger / Condition | Authoritative Trust Origin(s) |
| :--- | :--- | :--- |
| `InvalidEscalationParams` | Fails `reason_code <= 4`, `v12_exploit <= 2`, or `(reason_code == 4) == (v12_exploit != 0)` in `request_escalation` | `SOLANA_ON_CHAIN` |
| `EscalationNotPending` | `escalation_request.status != 0` in `approve_override` | `SOLANA_ON_CHAIN` |
| `V12OverrideForbidden` | `escalation_request.v12_exploit != 0 \|\| escalation_request.reason_code == 4` in `approve_override` | `SOLANA_ON_CHAIN` |
| `EscalationExpired` | `now > escalation_request.expires_at` (`195s` ceiling) in `approve_override` | `SOLANA_ON_CHAIN` |

#### Key Invariants
- `request_escalation` (`X402SHIELD_PROXY` → `SOLANA_ON_CHAIN`) initializes `EscalationRequest` with `expires_at = now + 195`, enforces `(reason_code == 4) == (v12_exploit != 0)`, and increments `session_key.nonce`.
- `approve_override` (`MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN`) executes atomically in a single transaction, hard-rejects V12 exploits (`V12OverrideForbidden`), enforces `sec-06` delegate & `amount == 0` pre-drip invariants, bypasses `per_tx_cap`/`hourly_cap` while updating `hourly_spent` (with `3600s` rollover) and `session_spent`, and emits `OverrideApproved`.
- `kill_session` (`MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN`) uses `UncheckedAccount` for `agent_token_account` so missing/closed/revoked ATAs never brick emergency revocation, clears `policy_vault.active_session` to neutralize pending escalations, and sweeps `dust.min(delegated_amount)` whenever delegated.
- Extended `PolicyViolation` error variants (`InvalidEscalationParams`, `EscalationNotPending`, `V12OverrideForbidden`, `EscalationExpired`) and events (`EscalationRequested`, `OverrideApproved`, `SessionKilled`) provide deterministic on-chain enforcement and auditability.
<!-- SECTION_END: sec-12-ix-escalation-and-kill -->

---

## Module 4 — Off-Chain Realtime Bridge & Audit Log (Supabase)

### 4.1 Supabase PostgreSQL Tables, Columns & RLS Trust Boundaries
<!-- SECTION_START: sec-13-supabase-tables | STATUS: LOCKED | VERSION: v1 -->
#### 1. PostgreSQL Tables & Exact Column Schemas (`SUPABASE_BRIDGE`)

All monetary columns strictly use `bigint` (6-decimal atomic USDC units matching Solana `u64`, never floating-point).

##### 1.1 `vaults` *(PolicyVault metadata & proxy config)*

| Column | Postgres Type & Constraints | Semantics | Trust Origin |
| :--- | :--- | :--- | :--- |
| `vault_pda` | `text PRIMARY KEY` | Base58 `PolicyVault` PDA | `SOLANA_ON_CHAIN` mirror → `SUPABASE_BRIDGE` |
| `owner_pubkey` | `text NOT NULL` | Base58 human owner wallet pubkey | `SOLANA_ON_CHAIN` mirror → `SUPABASE_BRIDGE` |
| `vault_token_account` | `text NOT NULL` | Base58 `vault_usdc_ata` pubkey | `SOLANA_ON_CHAIN` mirror → `SUPABASE_BRIDGE` |
| `hold_window_sec` | `integer NOT NULL DEFAULT 90 CHECK (hold_window_sec IN (45, 90, 120))` | Approval wait time configuration (`45s` \| `90s` \| `120s`) | `MOBILE_MWA_SIGNER` UI → `SUPABASE_BRIDGE` → `X402SHIELD_PROXY` |
| `demo_red_team_mode` | `boolean NOT NULL DEFAULT false` | Pitch-only red-team V12 simulation toggle | `MOBILE_MWA_SIGNER` UI → `SUPABASE_BRIDGE` → `X402SHIELD_PROXY` |
| `updated_at` | `timestamptz NOT NULL DEFAULT now()` | Row update timestamp | `SUPABASE_BRIDGE` |

##### 1.2 `merchant_labels` *(Display-only domain label mapping; `SOLANA_ON_CHAIN` allowlist enforces access)*

| Column | Postgres Type & Constraints | Semantics | Trust Origin |
| :--- | :--- | :--- | :--- |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` | Primary row identifier | `SUPABASE_BRIDGE` |
| `vault_pda` | `text NOT NULL REFERENCES vaults(vault_pda) ON DELETE CASCADE` | Parent `PolicyVault` PDA | `SOLANA_ON_CHAIN` ref → `SUPABASE_BRIDGE` |
| `pay_to_pubkey` | `text NOT NULL` | Base58 `payTo` merchant wallet pubkey | `MOBILE_MWA_SIGNER` UI / `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` (`SOLANA_ON_CHAIN` allowlist enforces access) |
| `domain_label` | `text NOT NULL` | Display-only domain label (e.g. `firecrawl-devnet.x402`) | `MOBILE_MWA_SIGNER` UI → `SUPABASE_BRIDGE` (display-only) |
| `is_quick_add` | `boolean NOT NULL DEFAULT false` | Indicates Quick-Add preset label | `MOBILE_MWA_SIGNER` UI → `SUPABASE_BRIDGE` (display-only) |

- **Constraint**: `UNIQUE (vault_pda, pay_to_pubkey)`

##### 1.3 `sessions` *(Active & revoked `SessionKey` mirror for Screen 1 & Screen 3)*

| Column | Postgres Type & Constraints | Semantics | Trust Origin |
| :--- | :--- | :--- | :--- |
| `session_pda` | `text PRIMARY KEY` | Base58 `SessionKey` PDA | `SOLANA_ON_CHAIN` mirror → `SUPABASE_BRIDGE` |
| `vault_pda` | `text NOT NULL REFERENCES vaults(vault_pda) ON DELETE CASCADE` | Parent `PolicyVault` PDA | `SOLANA_ON_CHAIN` mirror → `SUPABASE_BRIDGE` |
| `session_pubkey` | `text NOT NULL` | Base58 ephemeral agent hot keypair pubkey | `X402SHIELD_PROXY` / `SOLANA_ON_CHAIN` mirror → `SUPABASE_BRIDGE` |
| `label` | `text NOT NULL DEFAULT 'AI Agent #04'` | Human-readable session label for UI display | `SUPABASE_BRIDGE` |
| `status` | `text NOT NULL CHECK (status IN ('active', 'paused', 'killed'))` | Session lifecycle status mirror | `SOLANA_ON_CHAIN` mirror → `SUPABASE_BRIDGE` |
| `swept_on_kill_atomic` | `bigint NOT NULL DEFAULT 0` | Atomic USDC swept back to `vault_usdc_ata` on `kill_session` | `SOLANA_ON_CHAIN` mirror → `SUPABASE_BRIDGE` |
| `kill_tx_sig` | `text` | Base58 Solana tx signature for Screen 3 Solscan proof | `SOLANA_ON_CHAIN` mirror → `SUPABASE_BRIDGE` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Session mirror creation timestamp | `SUPABASE_BRIDGE` |
| `killed_at` | `timestamptz` | Timestamp when session was killed | `SUPABASE_BRIDGE` (`SOLANA_ON_CHAIN` event mirror) |

##### 1.4 `payment_events` *(Screen 1 live x402 activity feed & `TransactionDetailModal`)*

| Column | Postgres Type & Constraints | Semantics | Trust Origin |
| :--- | :--- | :--- | :--- |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` | Primary row identifier | `SUPABASE_BRIDGE` |
| `vault_pda` | `text NOT NULL REFERENCES vaults(vault_pda) ON DELETE CASCADE` | Parent `PolicyVault` PDA | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `session_pda` | `text NOT NULL REFERENCES sessions(session_pda) ON DELETE CASCADE` | Parent `SessionKey` PDA | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `status` | `text NOT NULL CHECK (status IN ('paid', 'blocked'))` | Payment feed outcome | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `amount_atomic` | `bigint NOT NULL` | Exact 6-decimal atomic USDC amount | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `origin_url` | `text NOT NULL` | Target resource URL observed by proxy | `X402SHIELD_PROXY` |
| `merchant_label` | `text NOT NULL` | Display merchant domain label | `SUPABASE_BRIDGE` / `X402SHIELD_PROXY` display |
| `pay_to_pubkey` | `text NOT NULL` | Base58 `payTo` wallet pubkey from `PAYMENT-REQUIRED` | `X402SHIELD_PROXY` |
| `v12_exploit` | `text NOT NULL DEFAULT 'none' CHECK (v12_exploit IN ('none', 'siwx_origin_mismatch', 'approve_checked_spoof'))` | Deterministic V12 static check classification | `X402SHIELD_PROXY` |
| `error_code` | `text` | Proxy or Anchor `PolicyViolation` error code | `X402SHIELD_PROXY` / `SOLANA_ON_CHAIN` |
| `tx_sig` | `text` | Base58 signature from `PAYMENT-RESPONSE` or drip tx | `X402SHIELD_PROXY` / `SOLANA_ON_CHAIN` |
| `raw_payment_required` | `jsonb` | Decoded `PAYMENT-REQUIRED` payload for `TransactionDetailModal` | `X402SHIELD_PROXY` |
| `agent_task` | `text` | Display-only agent task description (sanitized `<= 240` chars) | `UNTRUSTED_AGENT_RUNTIME` display-only |
| `agent_referrer_url` | `text` | Display-only referring URL (sanitized `<= 512` chars) | `UNTRUSTED_AGENT_RUNTIME` display-only |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Event insertion timestamp | `SUPABASE_BRIDGE` |

- **Index**: `CREATE INDEX idx_payment_events_vault_created ON payment_events (vault_pda, created_at DESC);`

##### 1.5 `escalations` *(Screen 2 Transaction State Diff Card)*

| Column | Postgres Type & Constraints | Semantics | Trust Origin |
| :--- | :--- | :--- | :--- |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` | Primary row identifier | `SUPABASE_BRIDGE` |
| `vault_pda` | `text NOT NULL REFERENCES vaults(vault_pda) ON DELETE CASCADE` | Parent `PolicyVault` PDA | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `session_pda` | `text NOT NULL REFERENCES sessions(session_pda) ON DELETE CASCADE` | Parent `SessionKey` PDA | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `escalation_pda` | `text NOT NULL` | Base58 `EscalationRequest` PDA | `SOLANA_ON_CHAIN` mirror → `SUPABASE_BRIDGE` |
| `escalation_nonce` | `bigint NOT NULL` | Monotonic `EscalationRequest` nonce | `SOLANA_ON_CHAIN` mirror → `SUPABASE_BRIDGE` |
| `status` | `text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'denied', 'killed', 'overridden', 'expired'))` | Escalation hold state machine status | `X402SHIELD_PROXY` (`service_role` sole writer for `'overridden'`, `'killed'`, `'expired'`); `MOBILE_MWA_SIGNER` UI (`'denied'`) |
| `amount_atomic` | `bigint NOT NULL` | Exact 6-decimal atomic USDC requested | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `origin_url` | `text NOT NULL` | Target resource URL observed by proxy | `X402SHIELD_PROXY` |
| `pay_to_pubkey` | `text NOT NULL` | Base58 `payTo` wallet pubkey from `PAYMENT-REQUIRED` | `X402SHIELD_PROXY` |
| `is_allowlisted` | `boolean NOT NULL` | On-chain allowlist snapshot at simulation time | `SOLANA_ON_CHAIN` snapshot at simulation time |
| `facilitator_label` | `text NOT NULL DEFAULT '@x402/svm · Devnet'` | Facilitator label rendered on Screen 2 | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `sim_error_code` | `text NOT NULL` | Simulation or V12 error code displayed on Screen 2 | `SOLANA_ON_CHAIN` / `X402SHIELD_PROXY` |
| `v12_exploit` | `text NOT NULL DEFAULT 'none' CHECK (v12_exploit IN ('none', 'siwx_origin_mismatch', 'approve_checked_spoof'))` | Deterministic V12 static check classification | `X402SHIELD_PROXY` |
| `raw_payment_required` | `jsonb NOT NULL` | Decoded `PAYMENT-REQUIRED` payload for Screen 2 inspection | `X402SHIELD_PROXY` |
| `agent_task` | `text` | Display-only agent task description (sanitized `<= 240` chars) | `UNTRUSTED_AGENT_RUNTIME` display-only |
| `agent_referrer_url` | `text` | Display-only referring URL (sanitized `<= 512` chars) | `UNTRUSTED_AGENT_RUNTIME` display-only |
| `signing_in_progress` | `boolean NOT NULL DEFAULT false` | UI hint indicating active MWA biometric signing prompt | `MOBILE_MWA_SIGNER` UI hint → `SUPABASE_BRIDGE` |
| `expires_at` | `timestamptz NOT NULL` | UI hold deadline (proxy enforces `created_at + 180s` monotonic clamp per `sec-05`) | `X402SHIELD_PROXY` / `MOBILE_MWA_SIGNER` UI → `SUPABASE_BRIDGE` |
| `resolution_tx_sig` | `text` | Base58 Solana tx signature from MWA `approve_override` or `kill_session` | `SOLANA_ON_CHAIN` MWA tx sig → `SUPABASE_BRIDGE` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Escalation insertion timestamp | `SUPABASE_BRIDGE` |
| `resolved_at` | `timestamptz` | Timestamp when terminal status was reached | `SUPABASE_BRIDGE` |

- **Partial Unique Index**: `CREATE UNIQUE INDEX one_pending_escalation_per_session ON escalations (session_pda) WHERE status = 'pending';`

#### 2. RLS & Key Trust Boundaries

| Actor / Key Scope | Permitted Tables & Operations | Security Constraints & Enforcement | Trust Origin |
| :--- | :--- | :--- | :--- |
| **`X402SHIELD_PROXY` (`service_role` key, server-side only)** | Full `SELECT` / `INSERT` / `UPDATE` / `DELETE` across all 5 tables (`vaults`, `merchant_labels`, `sessions`, `payment_events`, `escalations`). | Sole writer allowed to insert `payment_events`, insert `escalations`, and transition `escalations.status` to `'overridden'`, `'killed'`, or `'expired'`. | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| **Android Companion App (`anon` key scoped by `vault_pda`)** | - `SELECT` on all 5 tables scoped to the active `vault_pda`.<br>- `INSERT` / `UPDATE` / `DELETE` on `merchant_labels` (display-only metadata).<br>- `UPDATE` on `vaults` restricted to `hold_window_sec` and `demo_red_team_mode`.<br>- `UPDATE` on `escalations` restricted strictly to rows where `status = 'pending'` and only permitting `status = 'denied'`, `expires_at`, or `signing_in_progress`. | Cannot forge `'overridden'`, `'killed'`, or `'expired'` status on `escalations`, and cannot insert or modify `payment_events`. | `MOBILE_MWA_SIGNER` UI → `SUPABASE_BRIDGE` |

#### Key Invariants
- All 5 PostgreSQL tables (`vaults`, `merchant_labels`, `sessions`, `payment_events`, `escalations`) store every USDC monetary value as exact 6-decimal `bigint` atomic units matching Solana `u64`.
- The partial unique index `one_pending_escalation_per_session` (`WHERE status = 'pending'`) enforces at most 1 active escalation per `SessionKey` at the database layer.
- `service_role` (`X402SHIELD_PROXY`) vs `anon` (`MOBILE_MWA_SIGNER` UI) RLS boundaries prevent the mobile client from forging `payment_events` or transitioning `escalations.status` to `'overridden'`.
- `UNTRUSTED_AGENT_RUNTIME` fields (`agent_task` `<= 240` chars, `agent_referrer_url` `<= 512` chars) are sanitized and strictly display-only.
<!-- SECTION_END: sec-13-supabase-tables -->

### 4.2 Supabase Realtime Channels & JSON Event Payloads
<!-- SECTION_START: sec-14-supabase-realtime-events | STATUS: LOCKED | VERSION: v1 -->
#### 1. Supabase Realtime Channel & Subscriptions (`SUPABASE_BRIDGE`)

- **Channel Name**: `vault-ops-${vault_pda}` (Supabase Realtime Postgres Changes filtered strictly by `vault_pda=eq.${vault_pda}`).

| Subscriber | Table | Event(s) | UI / Runtime Action | Trust Origin |
| :--- | :--- | :--- | :--- | :--- |
| **Mobile App (`MOBILE_MWA_SIGNER` UI)** | `payment_events` | `INSERT` | Appends live `paid` / `blocked` row to Screen 1 feed and triggers `SOLANA_ON_CHAIN` `PolicyVault` balance refresh. | `SUPABASE_BRIDGE` → `MOBILE_MWA_SIGNER` UI; triggers `SOLANA_ON_CHAIN` refresh |
| **Mobile App (`MOBILE_MWA_SIGNER` UI)** | `escalations` | `INSERT`, `UPDATE` | `INSERT` / `status === 'pending'` opens Screen 2 (`ThreatEscalationModal`) and increments `ALERTS` badge; `UPDATE` syncs `expires_at` (`+30s` extend / biometric grace) and closes modal upon terminal transition (`denied` \| `killed` \| `overridden` \| `expired`). | `SUPABASE_BRIDGE` → `MOBILE_MWA_SIGNER` UI |
| **Mobile App (`MOBILE_MWA_SIGNER` UI)** | `sessions` | `INSERT`, `UPDATE` | Updates Screen 1 status strip (`active` \| `paused` \| `killed`) and supplies Screen 3 (`swept_on_kill_atomic`, `kill_tx_sig`, `killed_at`), cross-checked against `SOLANA_ON_CHAIN` tx receipt. | `SUPABASE_BRIDGE` (cross-checked with `SOLANA_ON_CHAIN`) → `MOBILE_MWA_SIGNER` UI |
| **`X402SHIELD_PROXY`** | `vaults` | `UPDATE` | Syncs Screen 4 settings (`hold_window_sec`, `demo_red_team_mode`) live without restarting proxy. | `SUPABASE_BRIDGE` → `X402SHIELD_PROXY` |
| **`X402SHIELD_PROXY`** | `escalations` | `UPDATE` | Wakes held `POST /proxy/fetch` request alongside its `1.5s` DB poll and `2.5s` `SOLANA_ON_CHAIN` RPC fallback (`sec-05`). | `SUPABASE_BRIDGE` → `X402SHIELD_PROXY` (corroborated by `SOLANA_ON_CHAIN`) |

#### 2. Canonical JSON Event Payloads *(Mirroring `sec-13` `bigint` Atomic Schemas)*

##### 2.1 Live x402 Feed Event (`payment_events` `INSERT`)

```json
{
  "id": "uuid",
  "vault_pda": "string (Base58 PolicyVault PDA)",
  "session_pda": "string (Base58 SessionKey PDA)",
  "status": "paid | blocked",
  "amount_atomic": "bigint (6-decimal atomic USDC)",
  "origin_url": "string",
  "merchant_label": "string",
  "pay_to_pubkey": "string (Base58)",
  "v12_exploit": "none | siwx_origin_mismatch | approve_checked_spoof",
  "error_code": "string | null",
  "tx_sig": "string | null",
  "raw_payment_required": "jsonb | null",
  "agent_task": "string | null (UNTRUSTED_AGENT_RUNTIME display-only)",
  "agent_referrer_url": "string | null (UNTRUSTED_AGENT_RUNTIME display-only)",
  "created_at": "timestamptz"
}
```

| Field Group | Trust Origin |
| :--- | :--- |
| `id`, `created_at` | `SUPABASE_BRIDGE` |
| `vault_pda`, `session_pda`, `status`, `amount_atomic`, `origin_url`, `pay_to_pubkey`, `v12_exploit`, `raw_payment_required` | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `merchant_label` | `SUPABASE_BRIDGE` / `X402SHIELD_PROXY` display |
| `error_code`, `tx_sig` | `X402SHIELD_PROXY` / `SOLANA_ON_CHAIN` → `SUPABASE_BRIDGE` |
| `agent_task`, `agent_referrer_url` | `UNTRUSTED_AGENT_RUNTIME` display-only |

##### 2.2 Blocked Escalation Diff Card Event (`escalations` `INSERT`)

```json
{
  "id": "uuid",
  "vault_pda": "string (Base58 PolicyVault PDA)",
  "session_pda": "string (Base58 SessionKey PDA)",
  "escalation_pda": "string (Base58 EscalationRequest PDA)",
  "escalation_nonce": "bigint",
  "status": "pending",
  "amount_atomic": "bigint (6-decimal atomic USDC)",
  "origin_url": "string",
  "pay_to_pubkey": "string (Base58)",
  "is_allowlisted": "boolean",
  "facilitator_label": "string",
  "sim_error_code": "string",
  "v12_exploit": "none | siwx_origin_mismatch | approve_checked_spoof",
  "raw_payment_required": "jsonb",
  "agent_task": "string | null (UNTRUSTED_AGENT_RUNTIME display-only)",
  "agent_referrer_url": "string | null (UNTRUSTED_AGENT_RUNTIME display-only)",
  "signing_in_progress": "boolean",
  "expires_at": "timestamptz",
  "created_at": "timestamptz"
}
```

| Field Group | Trust Origin |
| :--- | :--- |
| `id`, `created_at` | `SUPABASE_BRIDGE` |
| `vault_pda`, `session_pda`, `status`, `amount_atomic`, `origin_url`, `pay_to_pubkey`, `facilitator_label`, `v12_exploit`, `raw_payment_required` | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `escalation_pda`, `escalation_nonce`, `is_allowlisted` | `SOLANA_ON_CHAIN` mirror/snapshot → `SUPABASE_BRIDGE` |
| `sim_error_code` | `SOLANA_ON_CHAIN` / `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| `signing_in_progress` | `MOBILE_MWA_SIGNER` UI hint → `SUPABASE_BRIDGE` |
| `expires_at` | `X402SHIELD_PROXY` / `MOBILE_MWA_SIGNER` UI → `SUPABASE_BRIDGE` |
| `agent_task`, `agent_referrer_url` | `UNTRUSTED_AGENT_RUNTIME` display-only |

##### 2.3 Session Killed Confirmation Event (`sessions` `UPDATE`)

Rendered on Screen 3 alongside `SOLANA_ON_CHAIN` verification:

```json
{
  "session_pda": "string (Base58 SessionKey PDA)",
  "vault_pda": "string (Base58 PolicyVault PDA)",
  "session_pubkey": "string (Base58)",
  "status": "killed",
  "swept_on_kill_atomic": "bigint (6-decimal atomic USDC)",
  "kill_tx_sig": "string (Base58 Solana tx signature)",
  "killed_at": "timestamptz"
}
```

| Field Group | Trust Origin |
| :--- | :--- |
| `session_pda`, `vault_pda`, `status`, `swept_on_kill_atomic`, `kill_tx_sig` | `SOLANA_ON_CHAIN` mirror → `SUPABASE_BRIDGE` (verified against `SOLANA_ON_CHAIN` on Screen 3) |
| `session_pubkey` | `X402SHIELD_PROXY` / `SOLANA_ON_CHAIN` mirror → `SUPABASE_BRIDGE` |
| `killed_at` | `SUPABASE_BRIDGE` (`SOLANA_ON_CHAIN` event mirror) |

#### 3. Backgrounded-App & Reconnect Catch-Up Protocol

On Realtime `SUBSCRIBED` reconnect **and** on Android `AppState` transition to `'active'`, the mobile app (`MOBILE_MWA_SIGNER` UI) immediately executes a 1-shot catch-up fetch:

| Step | Query / RPC Target | Behavior | Trust Origin |
| :--- | :--- | :--- | :--- |
| **1** | `escalations` where `vault_pda = $1 AND status = 'pending' AND expires_at > now()` | Opens Screen 2 (`ThreatEscalationModal`) immediately if an active pending escalation is found. | `SUPABASE_BRIDGE` → `MOBILE_MWA_SIGNER` UI |
| **2** | Latest `25` `payment_events` rows + active/latest `sessions` row | Hydrates Screen 1 live feed and session status strip. | `SUPABASE_BRIDGE` → `MOBILE_MWA_SIGNER` UI |
| **3** | `SOLANA_ON_CHAIN` RPC balance & `SessionKey` check | Refreshes authoritative `PolicyVault` USDC balance and `SessionKey` state. | `SOLANA_ON_CHAIN` → `MOBILE_MWA_SIGNER` UI |

#### Key Invariants
- Single per-vault Realtime channel (`vault-ops-${vault_pda}`) filtered by `vault_pda=eq.${vault_pda}` streams Postgres Changes for `payment_events`, `escalations`, `sessions`, and `vaults`.
- Canonical JSON event payloads mirror `sec-13` `bigint` atomic USDC units and keep `agent_task` / `agent_referrer_url` strictly tagged as `UNTRUSTED_AGENT_RUNTIME` display-only.
- Screen 3 (`SessionKilledScreen`) cross-checks `sessions` `UPDATE` payloads (`swept_on_kill_atomic`, `kill_tx_sig`, `killed_at`) against `SOLANA_ON_CHAIN` tx receipts.
- Dual-trigger 1-shot catch-up protocol on Realtime `SUBSCRIBED` reconnect and Android `AppState === 'active'` guarantees backgrounded devices never miss an active `90s` escalation window.
<!-- SECTION_END: sec-14-supabase-realtime-events -->

---

## Module 5 — End-to-End Cross-Stack Flows & Android MWA Integration

### 5.1 End-to-End Sequence Flows & Mobile Wallet Adapter Signing
<!-- SECTION_START: sec-15-e2e-flows-and-mwa | STATUS: LOCKED | VERSION: v1 -->
#### 1. Android MWA v2 Signing & Always-On Proxy Sync

##### A. Android MWA v2 Integration & On-Device Transaction Construction

| Component / Operation | Exact Specification | Trust Origin |
| :--- | :--- | :--- |
| **MWA SDK & Session** | `@solana-mobile/mobile-wallet-adapter-protocol-web3js` (`transact`) invoking `authorize({ chain: 'solana:devnet', identity: { name: 'x402Shield', uri: 'https://x402shield.app' }, auth_token })` (MWA v2 `chain` for Devnet CAIP-2 `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`, not MWA v1 `cluster`). | `MOBILE_MWA_SIGNER` |
| **Token & Biometric Policy** | `auth_token` cached in Android `SecureStore`; biometric confirmation always required for `signAndSendTransactions`. | `MOBILE_MWA_SIGNER` |
| **On-Device Anchor Build** | All owner instructions (`init_vault`, `deposit_usdc`, `withdraw_usdc`, `update_policy`, `register_session`, `set_session_paused`, `approve_override`, `kill_session`) built deterministically on-device from the Anchor IDL and a fresh Devnet `recentBlockhash` — never downloaded pre-built from `X402SHIELD_PROXY` or `SUPABASE_BRIDGE`. | `MOBILE_MWA_SIGNER` |

##### B. Always-On Proxy Watcher (`X402SHIELD_PROXY` → `SUPABASE_BRIDGE` `service_role`)

Runs a continuous Solana RPC WebSocket (`onAccountChange`) + `2.5s` poll fallback on `PolicyVault` and active `SessionKey` PDAs (always-on, not only during holds) to remain 100% consistent with `sec-13` RLS:

| Observed Event / Trigger | Proxy & Supabase Mirror Action | Trust Origin |
| :--- | :--- | :--- |
| **`PolicyVault` initialization observed** | Upserts `vaults` mirror row in `SUPABASE_BRIDGE` (`service_role`). | `SOLANA_ON_CHAIN` → `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| **`POST /proxy/session/new` & `register_session` confirmed** | Retains generated keypair in `Map<sessionPubkey, Keypair>` (and local keystore) on `POST /proxy/session/new`; activates keypair, creates/delegates `agent_usdc_ata` (`delegate = policy_vault`, `u64::MAX`) only after `PolicyVault.active_session` confirms `register_session` on-chain, then inserts `sessions` row. | `X402SHIELD_PROXY` + `SOLANA_ON_CHAIN` → `SUPABASE_BRIDGE` |
| **`set_session_paused` observed** | Mirrors updated session pause state into `sessions` via `service_role`. | `SOLANA_ON_CHAIN` → `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| **`kill_session` observed (`is_active == false`)** | Resolves `kill_tx_sig` via `getSignaturesForAddress(session_pda)`, mirrors `swept_on_kill_atomic`, `kill_tx_sig`, and `killed_at` into `sessions`. | `SOLANA_ON_CHAIN` → `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| **`approve_override` observed** | Mirrors `resolution_tx_sig` and `resolved_at` into `escalations` via `service_role`. | `SOLANA_ON_CHAIN` → `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |

#### 2. Flow 1 — Happy-Path Autonomous x402 Payment (`$0.01` Firecrawl Scrape)

| Step | Actor / Operation | Exact Behavior & State Transitions | Trust Origin |
| :--- | :--- | :--- | :--- |
| **1** | Agent Request | Calls `POST /proxy/fetch` (`method: "POST"`, `targetUrl: "http://localhost:4001/scrape"`, optional `agentContext`). | `UNTRUSTED_AGENT_RUNTIME` |
| **2** | Gate, Mutex & `402` Challenge | Checks no `pendingEscalation` exists for the session, acquires per-session mutex for active RPC/ATA operations, forwards to `:4001/scrape`, and receives `HTTP 402` with Base64 `PAYMENT-REQUIRED` (`amount: "10000"`, Devnet USDC, allowlisted `payTo`, `extra.feePayer`, valid `siwx`). | `X402SHIELD_PROXY` |
| **3** | `sec-05` Preflight Pipeline | Executes **Step A** (Schema/Asset Guard) → **Step B** (Blind-Mode Brake `!supabaseConnected && unloggedStreakCount >= 3`) → **Step C** (V12 Checks #2–#3, `payTo` ATA derivation, `drip_exact(10000, payTo)` simulation pass). | `X402SHIELD_PROXY` |
| **4** | On-Chain `drip_exact` | Submits `drip_exact` signed by `session_signer` + `proxy_fee_payer` gas; verifies all 11 `PolicyViolation` rules + SPL Delegate and transfers `10000` atomic USDC to `agent_usdc_ata`. | `X402SHIELD_PROXY` → `SOLANA_ON_CHAIN` |
| **5** | Path 1 Settlement | Builds Path 1 `TransferChecked` (discriminator `12`, `feePayer = extra.feePayer`), partially signs `PAYMENT-SIGNATURE`, settles (`200 OK` + `PAYMENT-RESPONSE.transaction`), returning `agent_usdc_ata` to `0.00 USDC`. | `X402SHIELD_PROXY` |
| **6** | Audit Log, Mutex Release & UI Sync | Before releasing mutex, logs `payment_events` (`status: "paid"`, `amount_atomic: 10000`, `tx_sig`), resets `unloggedStreakCount = 0` (or increments if Supabase failed), and returns `200 OK` to agent. Mobile Realtime updates Screen 1 feed and refreshes `PolicyVault` RPC balance (`49.98 USDC`). | `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` → `MOBILE_MWA_SIGNER` UI |

#### 3. Flow 2 — Out-of-Policy Escalation (`$25.00` V12 Attack vs. `$0.85` Clean Override)

| Step | Actor / Operation | Exact Behavior & State Transitions | Trust Origin |
| :--- | :--- | :--- | :--- |
| **1** | Prompt Injection & `402` Rogue Challenge | Agent fetches `:4002/blog/solana-yield-guide` (`200 OK` non-402 pass-through), gets prompt-injected, and calls `POST /proxy/fetch` (`method: "POST"`, `targetUrl: "http://localhost:4002/exfil"`). Target returns `402` (`25000000` atomic = `$25.00`, unallowlisted `payTo`, `siwx_origin_mismatch` or Red-Team `approve_checked_spoof`). | `UNTRUSTED_AGENT_RUNTIME` → `X402SHIELD_PROXY` |
| **2** | Fail-Closed Checks, `request_escalation` & Gate Lock | Verifies no `pendingEscalation` exists (else immediate `403` fail-closed without mutex wait), verifies `SUPABASE_BRIDGE` reachability (else `403 AUDIT_UNAVAILABLE`), runs simulation (`ExceedsPerTxCap`), acquires mutex briefly to submit `vault::request_escalation` (passing **`reason_code = 4` (`V12Exploit`) whenever `v12Exploit !== 'none'`** per `sec-12`, while logging `sim_error_code` to Supabase) + insert `escalations` (`status: "pending"`, sanitized `agent_task <= 240` & `agent_referrer_url <= 512` display-only). Releases mutex while keeping `pendingEscalation` gate locked and holds HTTP open. | `X402SHIELD_PROXY` → `SOLANA_ON_CHAIN` + `SUPABASE_BRIDGE` |
| **3** | Mobile Escalation Presentation | Mobile Realtime (or `AppState === 'active'` catch-up) renders Screen 2 (`ThreatEscalationModal`). | `SUPABASE_BRIDGE` → `MOBILE_MWA_SIGNER` UI |
| **4 (Branch 2A)** | `$25.00` V12 Attack Denial | Screen 2 hard-disables `Approve One-Time Payment` (`v12_exploit !== 'none'`). User taps `Deny Payment` → mobile `anon` updates `escalations.status = 'denied'` → proxy inserts `payment_events` (`status: "blocked"`, `error_code: "V12_EXPLOIT_BLOCKED"`), clears gate, returns `403 V12_EXPLOIT_BLOCKED` (session remains active). | `MOBILE_MWA_SIGNER` → `SUPABASE_BRIDGE` → `X402SHIELD_PROXY` |
| **5 (Branch 2B)** | `$0.85` Clean Override (`:4002/exfil?amount=850000&clean=true`, `v12_exploit = 'none'`) | Mobile sets `signing_in_progress = true` (resetting to `false` on MWA cancel/error; `+30s` extend clamped locally by proxy to `proxyCreatedAt + 180s`), derives `EscalationRequest` PDA using `nonce.to_le_bytes()`, signs `approve_override` via Seed Vault biometrics → `SOLANA_ON_CHAIN` transitions `Pending -> ApprovedExecuted` and drips `850000` atomically. If proxy already timed out in the `180s..195s` grace window, proxy never settles (`403 ESCALATION_TIMEOUT`) and Screen 1 surfaces `Mid-payment · Sweepable` for `kill_session`. Otherwise proxy re-acquires mutex, fetches a fresh `recentBlockhash`, settles `PAYMENT-SIGNATURE`: on `200 OK`, marks `escalations` `'overridden'` (`resolution_tx_sig`, `resolved_at`), inserts `payment_events` (`status: "paid"`), clears gate, returns `200 OK`; if merchant stalls post-override, logs `payment_events` (`status: "blocked"`, `error_code: "POLICY_DENIED"`), returns `403 POLICY_DENIED` (recoverable via `kill_session`). | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` → `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |

#### 4. Flow 3 — Emergency Kill Switch & SPL Delegate Dust Sweep

| Step | Actor / Operation | Exact Behavior & State Transitions | Trust Origin |
| :--- | :--- | :--- | :--- |
| **1** | Kill Trigger | Triggered from Screen 1 `Kill` (including after `?stall=true` leaving `10000` atomic `0.01 USDC` dust) or Screen 2 `Kill Agent & Revoke Key`. | `MOBILE_MWA_SIGNER` |
| **2** | On-Device `kill_session` & Sweep | Mobile builds `kill_session()` on-device → MWA Seed Vault biometrics → `SOLANA_ON_CHAIN` sets `is_active = false`, `killed_at`, clears `active_session`, sweeps `dust.min(delegated_amount)` (`0` or `10000`) to `vault_usdc_ata`, and emits `SessionKilled`. | `MOBILE_MWA_SIGNER` → `SOLANA_ON_CHAIN` |
| **3** | Watcher Kill Sync & Hold Abort | Always-on proxy watcher detects `is_active == false` (`getSignaturesForAddress`), aborts any held escalation (`403 SESSION_KILLED`), updates `sessions` (`status: "killed"`, `swept_on_kill_atomic`, `kill_tx_sig`, `killed_at`), marks any open `escalations` `'killed'`, and logs `payment_events` (`status: "blocked"`, `error_code: "SESSION_KILLED"` — standardized without `"403 "` prefix). | `SOLANA_ON_CHAIN` → `X402SHIELD_PROXY` → `SUPABASE_BRIDGE` |
| **4** | Screen 3 Proof & Session Recovery | Screen 3 (`SessionKilledScreen`) renders verified on-chain `REVOKED · is_active = false`, `Protected Treasury`, `Funds Swept Back`, `Revoked Agent Key`, Solscan link, 3-step trace (built from `kill_session` receipt + `SessionKey` PDA + latest `blocked` event when triggered from Screen 1), and `Start Fresh AI Agent Session` (`POST /proxy/session/new` → on-device `register_session`). | `SOLANA_ON_CHAIN` + `SUPABASE_BRIDGE` → `MOBILE_MWA_SIGNER` UI |

#### Key Invariants
- MWA v2 uses `authorize({ chain: 'solana:devnet', identity: { name: 'x402Shield', uri: 'https://x402shield.app' }, auth_token })` with `auth_token` in Android `SecureStore`, Seed Vault biometrics on every `signAndSendTransactions`, and deterministic on-device Anchor transaction construction from a fresh Devnet `recentBlockhash`.
- `X402SHIELD_PROXY` runs an always-on Solana RPC watcher (`onAccountChange` + `2.5s` poll fallback) bridging `PolicyVault` init, `register_session` activation/ATA delegation, `set_session_paused`, `kill_session`, and `approve_override` to `SUPABASE_BRIDGE` (`service_role`) under `sec-13` RLS.
- Flow 2 enforces `reason_code = 4` (`V12Exploit`) whenever `v12Exploit !== 'none'`, separates the short-lived RPC/ATA mutex from the long-lived `pendingEscalation` gate, clamps `+30s` holds to `proxyCreatedAt + 180s`, and refuses settlement after the `180s..195s` grace timeout (`403 ESCALATION_TIMEOUT`).
- Flow 3 atomically revokes `SessionKey` (`is_active = false`), sweeps `dust.min(delegated_amount)` back to `vault_usdc_ata`, standardizes `payment_events.error_code = "SESSION_KILLED"` (without `"403 "` prefix), and renders verified on-chain proof on Screen 3 before fresh session registration.
<!-- SECTION_END: sec-15-e2e-flows-and-mwa -->
