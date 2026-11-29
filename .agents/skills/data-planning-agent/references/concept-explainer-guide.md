# Concept Explainer & Plain-English Analogy Guide

Use this guide whenever introducing a backend, protocol, database, or Solana concept during planning.
**Golden Rule**: Explain the *real-world job* first in 2–3 friendly sentences (so the non-technical co-builder gets it immediately), then attach the *engineering term* (so both co-builders level up their vocabulary). Follow with a quick check-in before piling on more jargon.

---

## Part 1: Web2 Backend & Data Concepts

| Concept | Plain-English Analogy | Key Takeaway for x402Shield |
| :--- | :--- | :--- |
| **JSON** | A neatly labeled shipping manifest (`{"amount": 50000, "currency": "USDC"}`) that any computer language can read without guessing what each value means. | Every message between the AI agent, proxy, Supabase, and mobile app uses a strict JSON shape so nothing gets misread. |
| **HTTP Request / Response & Headers** | Like mailing a letter: the **envelope** has routing stickers and stamps (**Headers**), and the **letter inside** is the actual content (**Body**). | HTTP `402 Payment Required` puts the "bill" and the "payment receipt" right on the envelope (headers) so servers and proxies can handle payments automatically. |
| **Proxy Server** | A security checkpoint / receptionist sitting between your AI intern and the outside internet. Every request must walk through the checkpoint first. | The AI agent never holds keys or talks to the wallet directly — the deterministic proxy intercepts `402` bills and checks the rules first. |
| **Deterministic Code vs. LLM** | A calculator vs. a creative intern. A calculator always gives `4` for `2 + 2`; an intern might get tricked by a persuasive note hidden on a webpage (prompt injection). | Security checks and money movement live in deterministic code (proxy + Solana program), never inside the LLM prompt. |
| **Database Table, Primary Key & Foreign Key** | A spreadsheet tab (**Table**) where every row has a unique barcode (**Primary Key**), and one tab can point to a row in another tab using that barcode (**Foreign Key**). | Supabase links every payment log and escalation card back to a specific vault and session cleanly. |
| **Realtime Channel / WebSocket** | Instead of refreshing your phone every second asking "anything new?", you keep a walkie-talkie open and the server buzzes you the instant an alert happens. | That's how the Transaction Diff Card pops onto the Android screen within milliseconds of a blocked payment. |
| **Row-Level Security (RLS)** | Putting a bouncer on every row of the database who checks your ID badge before letting you read or write that row. | Prevents any random client from reading another user's vault feed or faking an audit entry. |
| **State Machine & Idempotency** | A traffic light that only moves in legal order (`Pending → Approved` or `Pending → Expired`, never back to `Pending`), and pressing the crosswalk button twice still only triggers one green light. | Stops double-spending or weird glitches if the agent retries a request or the user double-taps. |

---

## Part 2: Solana & Crypto Concepts

| Concept | Plain-English Analogy | Key Takeaway for x402Shield |
| :--- | :--- | :--- |
| **Solana Program vs. Account** | On Solana, **code** (Programs) and **data** (Accounts) live in separate lockers. The Anchor program is the rulebook; accounts are the locked filing cabinets it reads and updates. | `PolicyVault`, `SessionKey`, and `EscalationRequest` are separate data accounts owned by our Anchor program. |
| **PDA (Program Derived Address)** | A locker address computed from a predictable recipe (e.g., `"policy_vault"` + owner's public key) that has **no private key** — only the smart contract program itself is allowed to sign for it. | Means nobody (not even the proxy or a hacker) can forge a vault's signature; only the on-chain rules in Rust can unlock it. |
| **ATA (Associated Token Account)** | Your main Solana wallet address holds SOL, while each token (like USDC) gets its own dedicated sub-pocket (**ATA**) derived predictably from your wallet + the USDC token mint. | You don't send USDC "to a wallet" directly — you send it from one USDC ATA to another USDC ATA. |
| **USDC Atomic Units (`u64`)** | Like counting everything in **cents** (actually **micro-cents**: USDC has 6 decimals, so `$1.00 = 1,000,000` atomic units) to avoid rounding bugs. | On-chain Rust code and Postgres money columns store whole integers (`u64` / `bigint`), never decimals/floats. |
| **SPL Token Delegate** | Giving a trusted valet a **spending allowance key** for a specific sub-account with a hard cap — they can spend up to the limit, but they still don't own the account and you can revoke the key anytime. | Lets the session operate smoothly within policy while you stay non-custodial and keep a one-tap Kill Switch. |
| **Transaction Simulation (Preflight)** | A dress rehearsal on a Solana node before spending real money or waiting for a block: *"If I ran this exact payment right now, would the smart contract approve or reject it, and why?"* | When `drip_exact` simulation fails a policy check, the proxy catches the exact error *before* paying and immediately triggers an escalation to your phone! |
| **MWA (Mobile Wallet Adapter) & Seed Vault** | The secure bridge on Solana Mobile (Saga / Seeker) that hands a transaction to the phone's hardware vault so your **fingerprint/biometrics** sign it without the app ever seeing your secret seed phrase. | Powers biometric 2FA for `approve_override`, `update_policy`, and the emergency `kill_session` button. |
| **CPI (Cross-Program Invocation)** | One smart contract calling another official smart contract (like our Policy Engine calling Solana's official SPL Token program to actually move USDC). | Our program checks all guardrails first, then calls the SPL Token program via CPI only if every rule passes. |
| **Rent & Account Space** | A small refundable SOL deposit required to store bytes of data on Solana; Anchor accounts also reserve 8 invisible header bytes (the **discriminator**) to identify the account type. | Why we specify exact Rust field types & max lengths (no unbounded strings!) when designing PDAs. |

---

## Calculated Pause Patterns

Use one of these natural pauses whenever a new concept lands or before transitioning from explanation to design:

1. **Both-of-You Check**: *"Before we pick the exact fields here — quick check-in for both of you: does that mental model feel solid, or should we walk through a concrete `$0.05` API call example?"*
2. **Non-Tech Translation Check**: *"Let me pause there — I just dropped two Solana words (`PDA` and `ATA`). Want a quick 20-second plain-English recap of how they team up, or are we feeling good?"*
3. **Evil-Hacker Check**: *"Wait — let's freeze right here and put on our hacker hoodies. If the AI agent gets prompt-injected, could it trick *this* field? What do you two think?"*
4. **Pre-Lock Check**: *"Here's our Lock Preview for `<section-id>`. Look it over together — if everything clicks and feels airtight, say **'lock it in'** and I'll hand it off to `spec-scribe`!"*
