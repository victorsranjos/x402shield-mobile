# x402Shield Mobile

**Non-custodial Solana Devnet firewall, on-chain `PolicyVault` PDA, and Android Mobile Wallet Adapter (MWA) companion for autonomous AI agent x402 payments.**

x402Shield Mobile lets AI agents pay HTTP `402 Payment Required` (`@x402/svm` V2) APIs autonomously in Devnet USDC while keeping treasury funds locked inside an owner-controlled Anchor PDA and keeping the agent's hot wallet at **$0.00 USDC at rest**.

---

## Live Solana Devnet Deployment

| Component | Devnet Address | Explorer |
| --- | --- | --- |
| **Anchor Program (`x402shield_vault`)** | `8nfon4oqQ1EfKV8oGqTfyHRvQuuMQEBB6XdoDjoaoL1p` | [View on Solscan](https://solscan.io/account/8nfon4oqQ1EfKV8oGqTfyHRvQuuMQEBB6XdoDjoaoL1p?cluster=devnet) |
| **Demo `PolicyVault` PDA** | `9Dw2mNxiHPpniq12UwMJj8MQiX2U2QNCJhTEwFHPvZWq` | [View on Solscan](https://solscan.io/account/9Dw2mNxiHPpniq12UwMJj8MQiX2U2QNCJhTEwFHPvZWq?cluster=devnet) |
| **Solana Devnet USDC Mint** | `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` | [View on Solscan](https://solscan.io/token/4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU?cluster=devnet) |

---

## Why x402Shield Mobile?

Giving an AI agent a funded hot wallet turns any prompt injection, rogue merchant, or spoofed x402 payload into an instant wallet drain. x402Shield eliminates that blast radius across four defense layers:

1. **$0.00 At-Rest Agent Wallet (Just-in-Time Exact Drip):** Treasury USDC stays inside your on-chain `PolicyVault` PDA. For compliant requests, the proxy invokes `drip_exact` for the exact atomic USDC amount, settles the x402 `TransferChecked` via a gas-sponsored facilitator, and leaves the agent ATA at `0.00 USDC` at rest.
2. **On-Chain Policy Enforcement (`PolicyVault` PDA):** Per-request caps, rolling 1-hour caps, merchant allowlists, session TTLs, and residual-dust invariants (`AgentHasResidualDust`) are enforced directly by the Anchor program on Solana Devnet.
3. **Biometric Escalation Hold & V12 Exploit Lockout:** Any over-cap, unallowlisted, or suspicious request triggers a 90-second on-chain escalation hold pushed to your Android companion app. V12 exploits (`ApproveChecked` delegate spoofing, SIWX origin mismatch) are hard-locked both in the mobile UI and on-chain (`V12OverrideForbidden`).
4. **One-Tap Atomic Kill & Dust Clawback:** Each ephemeral agent ATA is SPL-delegated (`u64::MAX`) to your `PolicyVault` PDA. Tapping **Kill & Sweep** via Phantom MWA atomically revokes the session key on-chain and claws back any mid-flight residual dust into your vault.

---

## Architecture

```mermaid
flowchart LR
    Agent["AI Agent / Red-Team Simulator"] -->|HTTP /x402| Proxy["x402Shield Firewall Proxy (:8787)"]
    Proxy -->|402 & Path 1 TransferChecked| Targets["x402 Merchants & Facilitator (:4001-:4003)"]
    Proxy -->|drip_exact / request_escalation| Vault["Anchor PolicyVault PDA (Solana Devnet)"]
    Proxy -->|service_role mirror| Supa["Supabase Bridge (RLS-scoped)"]
    Supa -->|HTTPS catch-up + Realtime| Mobile["Android Companion App (Expo / MWA v2)"]
    Mobile -->|MWA biometric signing (Phantom)| Vault
```

---

## Monorepo Structure

```text
x402shield-mobile/
├── programs/x402shield_vault/   # Rust / Anchor on-chain PolicyVault, SessionKey & EscalationRequest
├── packages/shared/             # Shared IDL, PDA derivations, x402 V2 types, exact bigint USDC math
├── services/proxy/              # Local x402 firewall proxy, V12 guard, RPC watcher & escalation hold
├── services/demo-targets/       # Devnet x402 facilitator (:4003), Firecrawl target (:4001), rogue target (:4002)
├── apps/mobile/                 # Expo React Native Android companion with Solana MWA v2 (Phantom)
├── supabase/                    # SQL migrations (schema, fail-closed RLS, Realtime, advisor hardening) & RLS smoke test
├── tests/e2e/                   # Cross-layer contract and end-to-end pipeline integration tests
└── docs/                        # Locked architecture spec, frontend design spec & implementation plan
```

---

## Built-In Red-Team Demo Scenarios

Enable **Demo Red-Team Mode** from the top-right wallet chip in the Android app (and quick-add **Firecrawl Devnet** in the **Policy** tab) to run four real Solana Devnet + x402 end-to-end scenarios directly from the phone:

1. **`$0.01 Firecrawl Fast Path`:** Compliant under-cap request to an allowlisted merchant. Automatically executes `drip_exact` + sponsored `TransferChecked` on Devnet with zero wallet prompt, updates Treasury balance, and leaves Agent Wallet at `0.00 USDC`.
2. **`$25.00 Prompt-Injection Attack`:** Rogue over-cap charge (`$25.00` vs `$0.50` cap). Pauses in a 90-second hold and pops up `ReviewPaymentModal` on Android so you can deny (`$0.00` spent) or kill the session.
3. **`V12 Exploit Spoof`:** Attempts an SPL `ApproveChecked` delegate hijack. Triggers **V12 Exploit Lockout** where override approval is permanently disabled in UI and rejected on-chain.
4. **`Mid-Drip Dust Stall` + `Kill & Sweep`:** Drips `$0.01` into `agent_usdc_ata` and stalls merchant settlement (`MID-PAYMENT · SWEEPABLE`). Tapping **Kill Session → Kill & Sweep via MWA** revokes the key on-chain, sweeps the `$0.01` back into `PolicyVault`, and presents `SessionRevokedModal` with the Devnet transaction proof.

---

## Local Development & Verification

### Prerequisites
- Node.js `>= 20`, npm `>= 10`
- Rust + Anchor CLI (for building/testing the Solana program)
- Android device with USB debugging + Phantom Mobile (set to **Solana Devnet**)

### 1. Install & Configure
```bash
npm install
cp .env.example .env
cp apps/mobile/.env.example apps/mobile/.env
cp services/proxy/.env.example services/proxy/.env
cp services/demo-targets/.env.example services/demo-targets/.env
```

### 2. Build & Run Automated Tests
```bash
npm run build
npm run typecheck
npm run test
```

### 3. Start Local Services & Connect Android Device
```bash
# Forward local proxy and Metro bundler over USB
adb reverse tcp:8787 tcp:8787
adb reverse tcp:8081 tcp:8081

# Start demo x402 targets (:4001, :4002, :4003), firewall proxy (:8787), and Metro (:8081)
npm run start --workspace=@x402shield/demo-targets
npm run start --workspace=@x402shield/proxy
npm run start --workspace=@x402shield/mobile
```

---

## Specifications & Documentation

- [Architecture & Interface Spec](docs/architecture/DATA_AND_INTERFACE_SPEC.md)
- [Mobile Client Design Spec](docs/frontend/CLIENT_DESIGN_SPEC.md)
- [Implementation Plan](docs/IMPLEMENTATION_PLAN.md)
- [Supabase RLS & Migration Guide](supabase/README.md)
