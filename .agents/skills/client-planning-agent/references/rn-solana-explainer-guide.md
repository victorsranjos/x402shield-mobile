# React Native & Solana Mobile — Plain-English Analogy Guide

Use this guide whenever introducing a mobile front-end, state management, Realtime, or Solana Mobile concept during planning.
**Golden Rule**: Explain what it does in everyday life first (2–3 friendly sentences), then name the engineering term so both co-builders grow their vocabulary together. Follow with a **Calculated Pause** before moving forward.

---

## Part 1: React Native App Structure & Navigation

| Concept | Plain-English Analogy | How It Applies to x402Shield Mobile |
| :--- | :--- | :--- |
| **Screen vs. Component** | A **Screen** is an entire room in a house (like the Kitchen); **Components** are the individual appliances inside it (the Fridge, Toaster, Microwave) that you can design once and even reuse in another room. | `Vault` is a Screen; a `Base58 Address Pill` or `Status Badge` is a reusable Component we design once and drop into `Vault`, `Alerts`, `Review Payment`, and `Policy`. |
| **Bottom Tabs vs. Native Stack** | **Bottom Tabs** are like TV channels at the bottom of your remote — you can hop between `Vault`, `Alerts`, and `Policy` anytime. A **Stack** is like a stack of index cards inside a tab — tapping a detail places a new card on top, and hitting Back slides it off. | The 3 main areas (`Vault`, `Alerts`, `Policy`) live on Bottom Tabs so you can switch instantly, while flows like connecting a wallet or viewing a detail push onto a Stack. |
| **Fullscreen Modal** | An urgent pop-up clipboard someone hands right in front of your face, covering the tab bar so you can't get distracted until you deal with it or dismiss it. | The `Review Payment` Diff Card (90-second urgent alert!) and `Session Revoked` proof screen are Fullscreen Modals — they demand full focus and hide the bottom tabs. |
| **Conditional Rendering (Show / Hide / Disabled)** | Like a dashboard light in your car that only lights up when fuel is low, or a "Start Engine" button that stays locked until your seatbelt is clicked. | The `ALERTS` red badge only appears when a pending escalation exists; `Approve Override` turns locked/disabled if a V12 exploit is detected. |

---

## Part 2: Data, State & Live Updates

| Concept | Plain-English Analogy | How It Applies to x402Shield Mobile |
| :--- | :--- | :--- |
| **Props vs. Local State** | **Props** are instructions handed down from a parent to a child (*"Display the number `$0.01`"*). **Local State** is a notepad the component keeps in its own pocket (*"The user is currently typing `$5.00` into the form, or 74 seconds are left on the countdown"*). | On `Policy`, the saved on-chain cap arrives as data/props, while your half-typed edits live in Local State until you actually tap `Sign Policy Update`. |
| **Derived State** | Instead of writing down both your birthday *and* your age and risking them going out of sync, you store your birthday and calculate your age on the fly. | Whether the `Sign Policy Update` button should be enabled is *derived* by comparing your local form draft against the real on-chain `PolicyVault` values. |
| **RPC Read (Polling / Refresh)** | Walking up to the bank teller (`Solana Devnet RPC`) and asking, *"What is my exact vault balance and active session status right now?"* | Used on startup, pull-to-refresh, and right after an MWA biometric transaction confirms so the UI always shows cryptographic truth. |
| **Supabase Realtime Subscription** | Leaving a two-way radio tuned to your vault's channel instead of calling the server every second. The instant the proxy blocks a `$25.00` attack, Supabase pushes the alert straight to the phone. | Powers the instant live x402 feed rows on `Vault` and pops open the `Review Payment` Diff Card within milliseconds of an HTTP 402 hold. |
| **Event Listener & Lifecycle (`useEffect`)** | Setting up a doorbell chime when you walk into a room, and **unplugging** it when you leave so you don't end up with 10 chimes ringing at once. | When the app opens (or comes back from Android background), we subscribe to Supabase Realtime and start the 1-second timer tick; when the modal closes, we clean up the timer. |
| **Optimistic UI vs. Confirmed UI** | **Optimistic** is crossing an item off your to-do list the moment you click send; **Confirmed** is waiting for the bank receipt first. | For **money & security** (`Kill Session`, `Approve Override`, `Update Policy`), we NEVER fake success optimistically — we show a spinner (`Confirming on Devnet...`) until Solana actually confirms the transaction! |

---

## Part 3: Solana Mobile Wallet Adapter (MWA) & Biometrics

| Concept | Plain-English Analogy | How It Applies to x402Shield Mobile |
| :--- | :--- | :--- |
| **MWA Session / Auth Token** | Showing your VIP wristband once when entering a venue so your wallet app recognizes x402Shield Mobile without asking "who are you?" from scratch every minute. | Lets the app know which human wallet pubkey is connected so it can look up their `PolicyVault` PDA and build transactions for them. |
| **Biometric Signing (Seed Vault)** | Opening a separate, tamper-proof Android hardware vault where your fingerprint physically stamps a specific transaction without x402Shield ever touching your secret recovery words. | Required for `Kill Session & Revoke Key`, guarded `Approve Override`, `Sign Policy Update`, and `Provision New Ephemeral Session`. |
| **Off-Chain vs. On-Chain Action** | Clicking "Decline" on an incoming call (`Deny Payment` tells the proxy to hang up on that held HTTP request) vs. signing a notarized bank order (`Kill Session` changes Solana blockchain state permanently). | `Deny Payment` and `Demo Red-Team Mode` are fast off-chain actions; `Kill`, `Override`, `Policy Update`, and `New Session` trigger the MWA biometric prompt and write to Solana Devnet. |

---

## Calculated Pause Prompts

Drop one of these natural check-ins whenever a concept is introduced or before locking a piece:

1. **Co-Builder Sync**: *"Quick pause for both of you — does the difference between **On-Chain RPC truth** and **Local Client State** feel crystal clear here, or should we trace an example with the Policy form?"*
2. **Navigation Check**: *"Before we list the components inside this screen, want a quick gut-check on why this one is a **Fullscreen Modal** instead of a regular tab?"*
3. **Failure-Mode Check**: *"Let's pause and try to break this! What should the screen show if the user taps `Kill Session`, approves the fingerprint prompt, and Devnet takes 4 seconds to confirm?"*
4. **Pre-Lock Check**: *"Here is our Lock Preview for `<section-id>`, including the plain-English test cases. Do both of you feel 100% clear on how it looks, where its data comes from, and how every button behaves? If yes, say **'lock it in'** and I'll pass it to `client-spec-scribe`!"*
