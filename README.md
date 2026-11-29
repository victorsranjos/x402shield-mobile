<div align="center">

# x402Shield Mobile

**Non-custodial Solana firewall, on-chain policy engine, and biometric kill switch for autonomous AI agent payments.**

[![Solana Devnet](https://img.shields.io/badge/Solana-Devnet%20Live-14F195?style=flat-square&logo=solana&logoColor=black)](https://solscan.io/account/8nfon4oqQ1EfKV8oGqTfyHRvQuuMQEBB6XdoDjoaoL1p?cluster=devnet)
[![x402 Protocol](https://img.shields.io/badge/x402-SVM%20V2-0A0F1A?style=flat-square)](#architecture)
[![Mobile Wallet Adapter](https://img.shields.io/badge/Android-MWA%20v2%20%2B%20Phantom-9945FF?style=flat-square)](#quickstart)
[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](#)

[Features](#key-capabilities) · [Architecture](#architecture) · [Live Devnet](#live-solana-devnet-deployment) · [Red-Team Demo](#red-team-demo-mode) · [Quickstart](#quickstart)

</div>

---

## Overview

AI agents are rapidly adopting **HTTP `402 Payment Required` (`@x402/svm`)** to pay APIs, scrapers, and data feeds autonomously. Until now, enabling autonomous agent spend meant leaving USDC in a hot wallet—exposing your entire balance to **prompt injection**, **malicious x402 payloads**, and **stalled mid-flight payouts**.

**x402Shield Mobile** eliminates hot-wallet exposure. Your treasury stays locked inside an owner-controlled **Solana Anchor `PolicyVault` PDA**, your agent's hot wallet holds **$0.00 USDC at rest**, and every out-of-policy request is frozen for **biometric approval on your Android device** via Solana Mobile Wallet Adapter (MWA v2).

---

## Key Capabilities

- **Zero At-Rest Hot Wallet Exposure (`$0.00` Agent Balance)**
  Treasury funds remain inside your `PolicyVault` PDA. Compliant x402 requests trigger just-in-time `drip_exact` funding for the exact atomic USDC amount, settle immediately via a gas-sponsored facilitator, and return the agent ATA to `0.00 USDC`.
- **On-Chain Policy Enforcement**
  Per-transaction caps, rolling 1-hour spend limits, merchant allowlists, session TTLs, and zero-dust invariants (`AgentHasResidualDust`) are enforced directly inside the Solana Anchor program—even a compromised proxy cannot bypass them.
- **90-Second Biometric Escalation Hold**
  Over-cap or unallowlisted requests pause in an on-chain `EscalationRequest` hold and push a real-time alert to the Android companion app (`ReviewPaymentModal`), letting you deny (`$0.00` spent) or approve with Phantom biometrics.
- **V12 Exploit Detection & Hard Lockout**
  Payload inspection and on-chain guards detect SPL `ApproveChecked` delegate hijacks and SIWX origin spoofs, permanently disabling override approval in both the mobile UI and the Solana program (`V12OverrideForbidden`).
- **One-Tap Atomic Kill & Dust Clawback**
  Every ephemeral agent token account is SPL-delegated (`u64::MAX`) to your `PolicyVault` PDA. Tapping **Kill & Sweep** revokes the session key on-chain and atomically sweeps any mid-flight residual dust back into your vault.

---

## Live Solana Devnet Deployment

All contracts, accounts, and end-to-end flows are deployed and verified on **Solana Devnet**:

| Component | Devnet Address | Explorer |
| --- | --- | --- |
| **Anchor Program (`x402shield_vault`)** | `8nfon4oqQ1EfKV8oGqTfyHRvQuuMQEBB6XdoDjoaoL1p` | [Solscan ↗](https://solscan.io/account/8nfon4oqQ1EfKV8oGqTfyHRvQuuMQEBB6XdoDjoaoL1p?cluster=devnet) |
| **Demo `PolicyVault` PDA** | `9Dw2mNxiHPpniq12UwMJj8MQiX2U2QNCJhTEwFHPvZWq` | [Solscan ↗](https://solscan.io/account/9Dw2mNxiHPpniq12UwMJj8MQiX2U2QNCJhTEwFHPvZWq?cluster=devnet) |
| **Devnet USDC Mint** | `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` | [Solscan ↗](https://solscan.io/token/4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU?cluster=devnet) |

---

## Architecture

```mermaid
flowchart LR
    Agent["AI Agent / Client"] -->|HTTP x402| Proxy["x402Shield Proxy (:8787)"]
    Proxy -->|402 & Path 1 TransferChecked| Targets["x402 Merchants & Facilitator (:4001-:4003)"]
    Proxy -->|drip_exact / request_escalation| Vault["Anchor PolicyVault PDA (Devnet)"]
    Proxy -->|service_role sync| Supa["Supabase Bridge (Fail-Closed RLS)"]
    Supa -->|Live Sync + Catch-Up| Mobile["Android Companion (Expo + MWA v2)"]
    Mobile -->|Phantom Biometric Signing| Vault
```

---

## Red-Team Demo Mode

Enable **Demo Red-Team Mode** from the top-right wallet sheet in the Android app (and quick-add **Firecrawl Devnet** in the **Policy** tab) to run four live Solana Devnet scenarios end-to-end:

| Scenario | What It Demonstrates | Expected Outcome |
| --- | --- | --- |
| **1. `$0.01 Firecrawl Fast Path`** | Compliant under-cap request to an allowlisted merchant | Settles automatically on Devnet with zero wallet prompt; Agent Wallet returns to `0.00 USDC`. |
| **2. `$25.00 Prompt-Injection`** | Rogue over-cap payout triggered by poisoned page content | Freezes in a 90s hold; `ReviewPaymentModal` pops up for one-tap **Deny & Block** (`$0.00` spent). |
| **3. `V12 Exploit Spoof`** | Malicious SPL `ApproveChecked` delegate hijack attempt | Triggers **V12 Exploit Lockout**; override is disabled in UI and rejected on-chain. |
| **4. `Mid-Drip Dust Stall` + `Kill & Sweep`** | Stalled settlement leaving `$0.01` dust in agent ATA | **Kill & Sweep via MWA** revokes the session and atomically claws dust back into `PolicyVault`. |

---

## Repository Structure

```text
x402shield-mobile/
├── programs/x402shield_vault/   # Rust / Anchor PolicyVault, SessionKey & EscalationRequest
├── packages/shared/             # IDL, PDA derivations, x402 V2 types, exact bigint USDC math
├── services/proxy/              # Local x402 firewall proxy, V12 guard, RPC watcher & escalation hold
├── services/demo-targets/       # Devnet x402 facilitator (:4003), Firecrawl (:4001) & rogue target (:4002)
├── apps/mobile/                 # Expo React Native Android companion with Solana MWA v2 (Phantom)
├── supabase/                    # SQL migrations (schema, fail-closed RLS, Realtime) & RLS smoke tests
├── tests/e2e/                   # Cross-layer contract and end-to-end pipeline integration tests
└── docs/                        # Locked architecture spec, frontend design spec & implementation plan
```

---

## Quickstart

### Prerequisites
- Node.js `>= 20`, npm `>= 10`
- Rust + Anchor CLI (for building/testing the Solana program)
- Android device with USB debugging + **Phantom Mobile** configured for **Solana Devnet**

### 1. Install & Configure
```bash
npm install
cp .env.example .env
cp apps/mobile/.env.example apps/mobile/.env
cp services/proxy/.env.example services/proxy/.env
cp services/demo-targets/.env.example services/demo-targets/.env
```

### 2. Build & Run Tests
```bash
npm run build
npm run typecheck
npm run test
```

### 3. Start Local Services & Connect Android
```bash
# Forward local proxy and Metro bundler over USB
adb reverse tcp:8787 tcp:8787
adb reverse tcp:8081 tcp:8081

# Start demo targets (:4001-:4003), firewall proxy (:8787), and Metro (:8081)
npm run start --workspace=@x402shield/demo-targets
npm run start --workspace=@x402shield/proxy
npm run start --workspace=@x402shield/mobile
```

---

## Documentation

- [Architecture & Interface Spec](docs/architecture/DATA_AND_INTERFACE_SPEC.md)
- [Mobile Client Design Spec](docs/frontend/CLIENT_DESIGN_SPEC.md)
- [Implementation Plan](docs/IMPLEMENTATION_PLAN.md)
- [Supabase RLS & Migration Guide](supabase/README.md)
