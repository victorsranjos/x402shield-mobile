# x402Shield Mobile — Front-End Client Design Specification

**Status:** Living Locked Specification  
**Target Platform:** Android (React Native / Solana Mobile Wallet Adapter) — Solana Devnet  
**Governance Rule:** Every section delimited by `<!-- SECTION_START: <id> | STATUS: LOCKED | VERSION: vN -->` and `<!-- SECTION_END: <id> -->` is strictly locked. No locked section may be modified without explicit user confirmation and a documented reopen reason.

---

## Trust-Origin & Data-Source Legend

All data displayed or mutated in the client MUST be attributed to one of the following five trust origins:

| Trust-Origin Tag | Meaning & Security Posture |
| :--- | :--- |
| `SOLANA_ON_CHAIN` | Direct Solana Devnet RPC reads (PDA state, vault USDC SPL balances, tx confirmation) and MWA-signed on-chain transactions. Authoritative source for wallet/session/vault truth. |
| `X402SHIELD_PROXY` | Authoritative x402Shield Proxy evaluation outputs, policy enforcement status, and HTTP Hold gate state. |
| `SUPABASE_BRIDGE` | Off-chain Realtime event bridge, escalation queue rows, and audit log records stored in Supabase. |
| `UNTRUSTED_AGENT_RUNTIME` | Agent-supplied runtime metadata (`x-agent-task`, `x-agent-referrer`). **Untrusted input** — display-only inside isolated untrusted containers; never trusted for policy or payment verification. |
| `LOCAL_CLIENT_STATE` | Ephemeral or locally persisted React Native client UI state (e.g., `developerMode` toggle, clipboard `"Copied"` feedback, active form inputs, loading spinners). |

---

## Module 0 — Visual System, Navigation Shell & Master Inventory

<!-- SECTION_START: fe-01-visual-system | STATUS: LOCKED | VERSION: v1 -->
### 0.1 Surgical Security-Ops Visual System & Shared Primitives

#### 1. Location & Mapping
- **Scope:** Global design-system tokens and shared UI primitives mounted across all screens, tabs, and modals in `x402Shield Mobile`.
- **Shared Primitives Inventory:**
  - `SecurityCard`
  - `Base58Pill`
  - `StatusBadge`
  - `UntrustedContextBox`
  - `DevModeToggle`
  - `ActionButton`

#### 2. Visual System & Tokens
- **Aesthetic:** Surgical security ops ("Linear meets a hardware wallet").

| Token Category | Token / Role | Value / Rule |
| :--- | :--- | :--- |
| **Surfaces** | Canvas Background | `#090B0E` (Obsidian) |
| **Surfaces** | Card Surface | `#12161C` with `1px solid #232A35` border |
| **Surfaces** | Elevated / Pressed Surface | `#1A2029` |
| **Surfaces** | Untrusted Context Surface | `#0E1217` with dashed `1px #334155` border |
| **Text** | Primary Text | `#F8FAFC` / `#FFFFFF` |
| **Text** | Secondary Text | `#94A3B8` |
| **Text** | Muted Text | `#64748B` |
| **Semantic Accents** | Safe / Active / In-Policy | `#10B981` (Emerald) |
| **Semantic Accents** | Warning / HTTP Hold / Guarded Override | `#F59E0B` (Amber) |
| **Semantic Accents** | Threat / Blocked / Revoked / Kill | `#EF4444` (Crimson) |
| **Semantic Accents** | High-Contrast Threat Banner | `#991B1B` background with `#FFFFFF` text |
| **Typography (UI)** | Font Family | `Inter` |
| **Typography (UI)** | Screen Title | `18–20sp` SemiBold |
| **Typography (UI)** | Section Header | `12sp` Uppercase, letter-spaced (tracked) |
| **Typography (UI)** | Body Copy | `14sp` |
| **Typography (UI)** | Micro-Badge | `11sp` Medium |
| **Typography (Data)** | Font Family | `JetBrains Mono` with `fontVariant: ['tabular-nums']` |
| **Typography (Data)** | Applicable Elements | Numbers, USDC/SOL money amounts, Base58 addresses & tx signatures, countdown timers, protocol/V-codes |

- **Strict Exclusions:**
  - No Ethereum `0x` hex formatting anywhere in UI or copy actions.
  - No Bitcoin UTXO terminology.
  - No neon glow gradients.
  - No decorative charts.
  - No voice/audio features.

#### 3. Shared Primitive Components & Show / Hide / Disable Rules

| Component | Styling & Layout Rules | Show / Hide / Disable & Behavioral Rules |
| :--- | :--- | :--- |
| `SecurityCard` | `#12161C` surface, `1px solid #232A35` border, `12px` border radius, `16px` padding. | Optional semantic accent border (`#EF4444` threat or `#F59E0B` warning) is **shown only** on pending (`HTTP HOLD`) or blocked/threat states; otherwise uses default `#232A35` border. |
| `Base58Pill` | Monospace (`JetBrains Mono`) truncated Solana Base58 pubkey or tx signature (e.g., `7xKp...9mQz`), copy icon, optional Solscan Devnet link icon. | Copy action **always** copies the **full** Base58 string (never the truncated display string) and shows a 2-second `"Copied"` feedback state. Optional Solscan icon opens Devnet explorer URL. |
| `StatusBadge` | Compact pill with status dot + uppercase `11sp` Medium label. | Color and label driven directly by session, transaction, or V12 status enum: `ACTIVE` (`#10B981` Emerald), `HTTP HOLD` (`#F59E0B` Amber), `BLOCKED` / `REVOKED` / `V12 LOCKED` (`#EF4444` Crimson). |
| `UntrustedContextBox` | Muted `#0E1217` container with dashed `#334155` border and explicit `"UNVERIFIED AGENT CLAIM"` pill. | **Must** wrap all `UNTRUSTED_AGENT_RUNTIME` display strings (`x-agent-task`, `x-agent-referrer`). Displays muted `"No agent context provided"` when empty or `null`. **Never** styled identically to verified proxy (`X402SHIELD_PROXY`) or on-chain (`SOLANA_ON_CHAIN`) fields. |
| `DevModeToggle` | Discrete, compact `DEV` pill toggle (replaces oversized selector from web prototype). | Defaults to `false` (Simple View). Toggling switches terminology between plain English (Simple View) and protocol/PDA identifiers (Developer View) **without** resetting active forms or countdown timers. |
| `ActionButton` | Minimum `48dp` Android touch target height. Variants: Safe Emerald (`#10B981`), Override Amber (`#F59E0B`), Kill Crimson (`#991B1B`), Neutral Outline (`#232A35`). | **Disabled / Locked state:** Renders lock icon + short block reason and **ignores all taps** (never triggers MWA). **Loading state:** Displays `"Confirming on Devnet..."` spinner and ignores repeated taps; **never** fakes optimistic success on on-chain MWA transactions. |

#### 4. Data & Source Attribution

| Primitive | Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- | :--- |
| `SecurityCard`, `StatusBadge` | Status enums, threat flags, policy state | `SOLANA_ON_CHAIN`, `X402SHIELD_PROXY`, or `SUPABASE_BRIDGE` | Driven by parent props matching the owning screen's authoritative source. |
| `UntrustedContextBox` | `x-agent-task`, `x-agent-referrer` | `UNTRUSTED_AGENT_RUNTIME` (delivered via `SUPABASE_BRIDGE`) | Strictly display-only; isolated from verified payment/policy rows. |
| `DevModeToggle` | `developerMode: boolean` | `LOCAL_CLIENT_STATE` | Local client preference controlling label mode (`Simple View` vs. `Developer View`). |
| `Base58Pill` | Full Base58 pubkey or tx signature string | `SOLANA_ON_CHAIN` or `SUPABASE_BRIDGE` | Passed via parent props. |
| `Base58Pill` | Clipboard `"Copied"` feedback timer (`2s`) | `LOCAL_CLIENT_STATE` | Ephemeral local state; Solscan link opens `https://solscan.io/tx/<sig>?cluster=devnet` or `https://solscan.io/account/<pubkey>?cluster=devnet`. |
| `ActionButton` | `loading`, `disabled`/`locked`, `lockReason` | `LOCAL_CLIENT_STATE` / parent guard state | Loading controlled by parent mutation lifecycle; lock reason driven by parent security/V12 checks. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- Shared primitives are stateless/presentational except for controlled local ephemeral UI states:
  - `Base58Pill`: 2-second `"Copied"` feedback timer stored locally (`LOCAL_CLIENT_STATE`) and cleaned up on unmount.
  - `DevModeToggle`: `developerMode` boolean persistence in `LOCAL_CLIENT_STATE` accessible across all mounted screens/modals without unmounting active forms or timers.
  - `ActionButton`: Loading spinner state driven strictly by parent async/MWA mutation lifecycle until Devnet confirmation or failure settles.

#### 6. User Actions & Side Effects
- **`Base58Pill` tap (copy):** Off-chain write of full Base58 string to Android system clipboard + activates 2-second `"Copied"` visual feedback.
- **`Base58Pill` tap (Solscan link, when present):** Off-chain external browser launch to `https://solscan.io/tx/<sig>?cluster=devnet` or `https://solscan.io/account/<pubkey>?cluster=devnet`.
- **`DevModeToggle` tap:** Off-chain `LOCAL_CLIENT_STATE` toggle switching terminology between Simple View and Developer View across screens cleanly.
- **`ActionButton` tap:**
  - When `disabled` / `locked` or `loading`: No-op; ignores repeated taps and never invokes MWA.
  - When enabled: Dispatches parent handler (off-chain Supabase/Proxy action or MWA biometric on-chain transaction).

#### 7. Plain-English Test Cases
- **TC-VS-01 (Steady Numbers):** During a ticking `01:30` countdown or USDC balance change, `JetBrains Mono` with `tabular-nums` prevents horizontal digit jitter.
- **TC-VS-02 (Full Base58 Copy):** Tapping a truncated `7xKp...9mQz` `Base58Pill` copies the complete Base58 string to the Android clipboard and displays `"Copied"` for 2 seconds.
- **TC-VS-03 (Untrusted Claim Isolation):** Agent-supplied `x-agent-task` and `x-agent-referrer` always appear inside `UntrustedContextBox` with the `"UNVERIFIED AGENT CLAIM"` pill and dashed border, visually distinct from verified `payTo` ATA and USDC amount rows.
- **TC-VS-04 (Discrete Dev Mode Switch):** Tapping the compact `DEV` toggle switches terminology between Simple View and Developer View across the app without clearing unsaved policy inputs or resetting countdown timers.
- **TC-VS-05 (Locked Button Safety):** When `ActionButton` is in the `locked` state (e.g., V12 exploit detected), it shows a lock indicator + short block reason, ignores taps, and never opens MWA.
- **TC-VS-06 (Contrast & Touch Targets):** All badges, `#991B1B` banners with `#FFFFFF` text, and muted labels are legible on `#090B0E` / `#12161C`, and interactive `ActionButton` controls meet `48dp` minimum height on Android.
<!-- SECTION_END: fe-01-visual-system -->

<!-- SECTION_START: fe-02-nav-and-inventory | STATUS: LOCKED | VERSION: v1 -->
### 0.2 App Shell, Navigation Tree & Master Screen/Modal Inventory

#### 1. Location & Mapping (Root Navigation Hierarchy)
`RootNavigator` gates the entire application between `OnboardingStack` and `MainTabs` based on Mobile Wallet Adapter (MWA) wallet connection and on-chain `PolicyVault` PDA existence on Solana Devnet:

- **`OnboardingStack`** *(shown until MWA is connected AND a `PolicyVault` PDA exists on Devnet)*:
  - `ConnectWalletScreen` — MWA wallet connection & Solana Devnet cluster check.
  - `VaultSetupScreen` — First-time `PolicyVault` + `SessionKey` MWA biometric initialization.
- **`MainTabs`** *(3 permanent bottom tabs + shared Slim Top Header + global `DegradedConnectionBanner`)*:
  - `Vault` tab → `VaultOverviewScreen` *(Stitch `14b9e19041364945a8d90dd87d58dcff`)*
  - `Alerts` tab → `AlertsScreen` *(pending escalation view / calm Zero Active Threats state + escalation history)*
  - `Policy` tab → `PolicyScreen` *(Stitch `39a1bfc6e25c4c10961412e230752138`)*
- **`FullscreenModals`** *(cover the bottom tab bar for urgent or final security decisions)*:
  - `ReviewPaymentModal` — Transaction Diff Card & 90s `HTTP HOLD` *(Stitch `de6ee2e72b8141c0a8e11419791b88a4`)*
  - `SessionRevokedModal` — Session Killed & On-Chain Proof *(Stitch `b0465c8cc49544e7ab75de26e2c7cdec`)*
- **`ActionAndDetailSheets`** *(focused overlays and bottom sheets)*:
  - `WalletAccountSheet` — Opened by tapping the Top Header wallet chip: displays full Base58 pubkey, Devnet status, Disconnect MWA action, and houses the discrete `DevModeToggle` so it stays completely off the main header and completely separate from `Policy`.
  - `VaultTransferModal` — Deposit / Withdraw Devnet USDC to/from `PolicyVault`.
  - `KillSessionConfirmModal` — Safety confirmation before biometric `kill_session` + SPL Delegate dust sweep.
  - `OverrideConfirmModal` — Guarded confirmation before biometric `approve_override`.
  - `TransactionDetailSheet` — Opened by tapping any feed or past alert row: full tx signatures, Solscan Devnet link, and x402 headers when Dev Mode is on.
  - `RedTeamSimulatorSheet` — Revealed only when `Demo Red-Team Mode` is active.

#### 2. Visual Anatomy & Shell Tokens
- **Slim Top Header** *(shared across `MainTabs`)*:
  - `#090B0E` canvas background with `1px solid #232A35` bottom divider.
  - Left: `x402Shield` shield mark.
  - Right: Compact `Devnet · 7xKp...9mQz` wallet chip (tappable to open `WalletAccountSheet`).
  - **Rule:** No `DEV` toggle clutter in the main header.
- **Bottom Tab Bar:**
  - `#12161C` surface with `1px solid #232A35` top border.
  - 3 equal tabs: `Vault`, `Alerts`, `Policy`.
  - Active tab color: Emerald `#10B981`; inactive tab color: Muted `#64748B`.
- **`ALERTS` Tab Badge:**
  - Crimson `#EF4444` pill with crisp `#FFFFFF` pending escalation count anchored to the `Alerts` tab icon.
- **`DegradedConnectionBanner`:**
  - Slim amber (`#F59E0B`) or crimson (`#EF4444`) bar positioned directly beneath the Slim Top Header whenever Solana Devnet RPC or Supabase Realtime is disconnected or reconnecting.

#### 3. Show / Hide / Disable Conditions

| Surface / Element | Show Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `ConnectWalletScreen` | No active MWA wallet pubkey exists in `LOCAL_CLIENT_STATE`. | Auto-transitions out once MWA authorizes a wallet pubkey. |
| `VaultSetupScreen` | MWA is connected AND Devnet RPC confirms no `PolicyVault` PDA exists for that owner. | Skipped completely if `PolicyVault` PDA already exists on-chain. |
| `MainTabs` | MWA is connected AND `PolicyVault` PDA exists on-chain. | Covered/obscured when a `FullscreenModal` (`ReviewPaymentModal` or `SessionRevokedModal`) is active. |
| `ALERTS` tab badge | `pendingEscalationsCount >= 1` (renders exact numeric count). | Hidden when `pendingEscalationsCount === 0` (tab itself remains visible). |
| `ReviewPaymentModal` | Auto-presents fullscreen when a new pending escalation arrives via `SUPABASE_BRIDGE` Realtime while the app is foregrounded, OR when the user taps an active escalation card in `Alerts` or the `Vault` banner. | Hides bottom tab bar while open. Pressing Android Back minimizes to the `Alerts` tab — **never** accidentally approves or denies the 90s hold. |
| `SessionRevokedModal` | Presents fullscreen immediately after `kill_session` confirms on Solana Devnet (or when viewing a killed session's on-chain proof). | Hides bottom tab bar while open. |
| `RedTeamSimulatorSheet` trigger | `Demo Red-Team Mode` (`LOCAL_CLIENT_STATE`) is `true`. | Completely hidden when `Demo Red-Team Mode` is `false`. |
| `DegradedConnectionBanner` | Solana Devnet RPC or `SUPABASE_BRIDGE` Realtime connection is disconnected or reconnecting. | Hidden when both Devnet RPC and Supabase Realtime are healthy. |

#### 4. Data & Source Attribution

| Shell / Navigation Data Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| MWA auth token & connected owner pubkey | `MOBILE_MWA_SIGNER` + `LOCAL_CLIENT_STATE` | Persisted locally for active session continuity; verified on MWA connect/reconnect. |
| `PolicyVault` existence & `SessionKey` active state | `SOLANA_ON_CHAIN` | Authoritative Devnet RPC PDA lookups determining `VaultSetupScreen` vs. `MainTabs` routing. |
| Pending escalation count (`ALERTS` badge) & auto-open escalation payload | `SUPABASE_BRIDGE` (cross-checked with `SOLANA_ON_CHAIN`) | Realtime subscription scoped to `vault_pda`, cross-checked against `EscalationRequest` PDA expiry. |
| `developerMode` (`DevModeToggle` inside `WalletAccountSheet`) & `redTeamMode` | `LOCAL_CLIENT_STATE` | Local client preferences; toggling `developerMode` does not reset active navigation or timers. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **App Launch / MWA Connect:** Verify MWA auth → query `PolicyVault` PDA on Solana Devnet RPC → mount `MainTabs` + start global `SUPABASE_BRIDGE` Realtime subscription scoped to `vault_pda` + fetch initial pending alerts.
- **Android Foreground Resume:** Immediately re-sync pending escalations from `SUPABASE_BRIDGE` and `PolicyVault` / `SessionKey` state from Devnet RPC so backgrounded 90s holds are never missed.
- **Post-MWA Transaction Confirmation:** Trigger an explicit Solana Devnet RPC refresh before updating UI state or transitioning screens.
- **Connection Loss / Recovery:** Surface `DegradedConnectionBanner` immediately whenever Devnet RPC or Supabase Realtime fails or enters a reconnecting state; clear banner once healthy state is restored.

#### 6. User Actions & Side Effects
- **Off-Chain Client Actions:**
  - Switching between `Vault`, `Alerts`, and `Policy` bottom tabs.
  - Tapping the Slim Top Header wallet chip (`Devnet · 7xKp...9mQz`) to open `WalletAccountSheet`.
  - Toggling `DevModeToggle` inside `WalletAccountSheet` (`LOCAL_CLIENT_STATE`).
  - Opening `TransactionDetailSheet` from any feed or past alert row.
  - Pressing Android Back on `ReviewPaymentModal` (minimizes back to the `Alerts` tab while leaving the 90s `HTTP HOLD` active/pending).
  - Disconnecting the local MWA session from `WalletAccountSheet` (clears local auth state and routes back to `ConnectWalletScreen`).
- **On-Chain MWA Biometric Transactions** *(executed inside child screens/modals)*:
  - `init_vault`, `register_session`, `update_policy`, `approve_override`, `kill_session`, and Vault USDC deposit/withdraw — all invoke MWA biometric signing and **await Solana Devnet confirmation** before updating state or transitioning screens.

#### 7. Plain-English Test Cases
- **TC-NAV-01 (Fresh Launch Gate):** Opening the app with no wallet connected lands on `ConnectWalletScreen` with bottom tabs hidden.
- **TC-NAV-02 (No-Vault Gate):** Connecting an MWA wallet without an existing `PolicyVault` PDA on Devnet routes to `VaultSetupScreen` instead of showing empty `0.00` tabs.
- **TC-NAV-03 (Discrete Dev Toggle Placement):** The `DEV` mode toggle is located inside `WalletAccountSheet` (not in the main Slim Top Header and not inside `Policy`).
- **TC-NAV-04 (Calm Alerts Tab):** With zero active threats, the `Alerts` tab remains visible in the bottom bar with no crimson badge and displays a calm zero-threats state plus escalation history.
- **TC-NAV-05 (Instant Threat Interrupt):** While viewing `Policy`, an incoming `SUPABASE_BRIDGE` Realtime escalation lights up the `ALERTS` badge and presents `ReviewPaymentModal` fullscreen covering the bottom tabs.
- **TC-NAV-06 (Safe Android Back):** Pressing Android Back on `ReviewPaymentModal` minimizes it back to the `Alerts` tab with the 90s hold still pending (neither approved nor denied).
- **TC-NAV-07 (Background Catch-Up & Degraded Banner):** Reopening the app from Android background during an active 90s hold re-syncs and displays the pending escalation; losing internet/RPC/Realtime displays `DegradedConnectionBanner`.
<!-- SECTION_END: fe-02-nav-and-inventory -->

---

## Module 1 — Onboarding & MWA Wallet Connection States

<!-- SECTION_START: fe-03-screen-connect-wallet | STATUS: LOCKED | VERSION: v1 -->
### 1.1 ConnectWalletScreen (MWA Wallet Connection Gate)

#### 1. Location & Mapping
- **Location:** First screen inside `OnboardingStack` (`RootNavigator`).
- **Shell Visibility:** Bottom tab bar and Slim Top Header wallet chip are completely hidden.
- **Component Composition:**
  - Shared locked primitives: `StatusBadge`, `SecurityCard`, `ActionButton`.
  - Screen-local elements:
    - `TrustSummaryStrip` — discrete 3-bullet reassurance rows.
    - `MwaMissingWalletNotice` — conditional troubleshooting & retry card.

#### 2. Visual Anatomy & Tokens
- **Canvas:** Full-screen `#090B0E` (Obsidian) canvas with generous vertical breathing room.
- **Identity Block:**
  - `x402Shield` shield mark + wordmark (`Inter` SemiBold).
  - Compact `SOLANA DEVNET` `StatusBadge`.
  - 1-line tagline: `"Biometric payment firewall for autonomous AI agents."`
- **`TrustSummaryStrip`:**
  - Minimal, borderless `#94A3B8` (`13sp` `Inter`) micro-rows with tiny `#10B981` shield/dot indicators (no loud cards):
    1. `"Keys never leave your phone (MWA / Seed Vault)"`
    2. `"AI agent holds $0.00 at rest"`
    3. `"90-second biometric hold on risky spends"`
- **`MwaMissingWalletNotice`:**
  - Conditional `SecurityCard` with subtle crimson (`#EF4444`) or amber (`#F59E0B`) border, concise actionable troubleshooting copy, and a `Retry` `ActionButton`.
- **Bottom Primary CTA:**
  - Full-width Emerald (`#10B981`) `ActionButton` (`48dp+` Android touch target height) labeled `"Connect Wallet via MWA"`.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `ConnectWalletScreen` | `mwaConnected === false` OR saved session was explicitly disconnected via `WalletAccountSheet`. | Skipped/auto-routed out once session restoration or MWA connect + `PolicyVault` PDA check resolves. |
| Cold-launch auto-restore state | `authToken` AND `ownerPubkey` exist in `LOCAL_CLIENT_STATE` on mount. | Displays brief `"Restoring wallet session..."` check state while verifying MWA + `PolicyVault` PDA; auto-routes directly to `VaultSetupScreen` or `MainTabs` without flashing the Connect button unless restoration fails or was revoked. |
| `MwaMissingWalletNotice` | MWA returns `NO_WALLET_FOUND`, user cancels MWA bottom sheet, or Devnet RPC `PolicyVault` lookup fails. | Hidden by default; cleared immediately when `Retry` is tapped. |
| `"Connect Wallet via MWA"` CTA | Enabled by default when idle (and when cold-launch restore is not active). | Disabled with spinner (`"Connecting wallet..."` / `"Checking vault on Devnet..."`) while MWA handshake or initial Devnet RPC `PolicyVault` lookup is active (prevents double-tap duplicate MWA intents). |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| Persisted `authToken` & `ownerPubkey` (Remember Me) | `LOCAL_CLIENT_STATE` | Android secure device storage; **never** stores any private key or seed phrase. |
| Live MWA `authorize()` / `reauthorize()` handshake & connected `ownerPubkey` | `MOBILE_MWA_SIGNER` | Connection authentication only; zero funds or token approvals requested. |
| `PolicyVault` PDA existence check (`getAccountInfo` on derived `PolicyVault` PDA) | `SOLANA_ON_CHAIN` | Solana Devnet RPC read used to route to `MainTabs` vs. `VaultSetupScreen`. |
| Loading / error / retry UI flags | `LOCAL_CLIENT_STATE` | Ephemeral client state controlling `"Restoring wallet session..."`, `"Connecting wallet..."`, `"Checking vault on Devnet..."`, and `MwaMissingWalletNotice`. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **On Mount (Cold-Launch Restore):** Read `LOCAL_CLIENT_STATE` for saved `authToken` + `ownerPubkey`. If found, show `"Restoring wallet session..."`, validate session via MWA `reauthorize()` if needed, and query `PolicyVault` PDA (`getAccountInfo`) on Solana Devnet RPC → route directly to `MainTabs` (if vault PDA exists) or `VaultSetupScreen` (if missing).
- **On Connect Tap:** Invoke MWA `transact()` → `authorize({ cluster: 'devnet', ... })` → persist `authToken` + `ownerPubkey` to `LOCAL_CLIENT_STATE` → query `PolicyVault` PDA on Devnet RPC → navigate cleanly to `MainTabs` or `VaultSetupScreen`.
- **On Failure or Cancellation:** Reset loading spinner, remain on `ConnectWalletScreen`, and display a specific actionable message inside `MwaMissingWalletNotice`.
- **Realtime Subscriptions:** No `SUPABASE_BRIDGE` Realtime subscription runs on `ConnectWalletScreen` (Realtime starts only after `PolicyVault` resolves in `MainTabs`).

#### 6. User Actions & Side Effects
- **Tap `"Connect Wallet via MWA"`** *(Off-chain MWA auth + Devnet RPC read; no funds moved)*:
  - Triggers Android MWA wallet authorization (`MOBILE_MWA_SIGNER` — connection auth only, zero funds transferred).
  - Persists session `authToken` + `ownerPubkey` in `LOCAL_CLIENT_STATE`.
  - Reads derived `PolicyVault` PDA from `SOLANA_ON_CHAIN` (Devnet RPC) to determine next route (`MainTabs` vs. `VaultSetupScreen`).
  - Double-tap guard disables the CTA while active so only one MWA intent can launch.
- **Tap `"Retry"` inside `MwaMissingWalletNotice`** *(Off-chain retry)*:
  - Clears the displayed notice error and re-runs whichever step failed (MWA authorization or Devnet RPC `PolicyVault` lookup).

#### 7. Plain-English Test Cases
- **TC-CW-01 (First-Time Connect -> No Vault):** User taps `"Connect Wallet via MWA"`, approves in Phantom/Solflare/FakeWallet, and lands on `VaultSetupScreen` when no `PolicyVault` PDA exists on Devnet.
- **TC-CW-02 (Returning User -> Existing Vault):** Connecting a wallet that already has a `PolicyVault` PDA on Devnet skips setup and lands directly on the `Vault` tab.
- **TC-CW-03 (Remember Me on Cold Restart):** Closing and reopening the app skips `ConnectWalletScreen` automatically using the saved `authToken` and opens straight to `Vault` (or `VaultSetupScreen` if vault is not yet initialized).
- **TC-CW-04 (No MWA Wallet Installed):** On an Android device/emulator without an MWA-compatible wallet, tapping `"Connect Wallet via MWA"` displays the inline `"No Solana MWA wallet found"` troubleshooting card with a working `Retry` button instead of crashing.
- **TC-CW-05 (Cancelled MWA Prompt):** Dismissing the Android MWA bottom sheet returns cleanly to `ConnectWalletScreen`, re-enables the Connect button, and displays a clear cancellation message.
- **TC-CW-06 (Double-Tap Guard & Discrete Trust Strip):** Rapidly tapping `"Connect Wallet via MWA"` twice opens only one MWA prompt; the 3-bullet trust strip stays minimal and readable above the CTA.
<!-- SECTION_END: fe-03-screen-connect-wallet -->

<!-- SECTION_START: fe-04-screen-vault-setup | STATUS: LOCKED | VERSION: v1 -->
### 1.2 VaultSetupScreen (First-Time PolicyVault Creation)

#### 1. Location & Mapping
- **Location:** Second screen inside `OnboardingStack` (`RootNavigator`). Shown only when MWA is connected AND Solana Devnet RPC finds no `PolicyVault` PDA for `ownerPubkey`.
- **Shell Visibility:** Bottom tab bar is completely hidden.
- **Component Composition:**
  - Shared locked primitives: `SecurityCard`, `Base58Pill`, `ActionButton`.
  - Screen-local blocks:
    - `WalletBalancePreview` — live Devnet `SOL` and `USDC` wallet balance strip with `Refresh` action.
    - `PresetSelector` — 3 safety-tier preset tiles (`Strict`, `Balanced` [Default], `Power Agent`).
    - `InitialDepositSelector` — quick deposit pills (`$0`, `$10`, `$25`, `$50`) + custom numeric USDC input.
    - `LowBalanceGuardNotice` — conditional amber/crimson `SecurityCard` warning for insufficient Devnet `SOL` or over-balance/zero `USDC`.
- **Intentional Scope Boundary:** Session pairing (`register_session`) is intentionally separated from initial vault creation and handled inside the main `Vault` / `SessionRevoked` flows for cleaner usability and zero active agent exposure on setup.

#### 2. Visual Anatomy & Tokens
- **Canvas & Card Surfaces:** `#090B0E` (Obsidian) canvas; `#12161C` cards with `1px solid #232A35` borders.
- **Header:**
  - Title: `"Create Protected Vault"` (`Inter` SemiBold).
  - Connected wallet badge: `Base58Pill` (e.g., `7xKp...9mQz`).
  - Secondary action: Quiet `"Disconnect"` action.
- **`WalletBalancePreview`:**
  - Live Devnet `SOL` and `USDC` balances rendered in `JetBrains Mono` with `fontVariant: ['tabular-nums']` + `Refresh` button.
- **`PresetSelector`:**
  - 3 `#12161C` tiles (`1px solid #232A35` default border; active tile highlighted with Emerald `#10B981` border):
    - `Strict`: `$0.25 / req` · `$2.00 / hr`
    - `Balanced` *(Default)*: `$0.50 / req` · `$5.00 / hr`
    - `Power Agent`: `$2.00 / req` · `$25.00 / hr`
- **`InitialDepositSelector`:**
  - Quick preset pills (`$0`, `$10`, `$25`, `$50`) + custom numeric USDC input validated against the wallet's Devnet USDC balance in 6-decimal atomic integer units.
- **`LowBalanceGuardNotice`:**
  - Conditional amber (`#F59E0B`) or crimson (`#EF4444`) `SecurityCard` warning for low Devnet `SOL` (`< 0.01`), deposit exceeding wallet `USDC`, or soft amber notice when wallet `USDC === 0`.
- **Bottom Primary CTA:**
  - Full-width Emerald (`#10B981`) `ActionButton` (`48dp+` Android touch target height) labeled `"Create Vault via MWA"`.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `VaultSetupScreen` | `mwaConnected === true` AND `policyVaultExists === false`. | Skipped completely if `PolicyVault` PDA already exists on-chain on Devnet. |
| `LowBalanceGuardNotice` (Crimson blocking) | `walletSolBalance < 0.01` (e.g., `"Need Devnet SOL for vault rent"`) OR `depositAmount > walletUsdcBalance` (`"Exceeds wallet USDC balance"`). | Hidden when neither blocking condition holds. |
| `LowBalanceGuardNotice` (Soft Amber non-blocking) | `walletUsdcBalance === 0` (with sufficient `SOL >= 0.01` and `depositAmount === 0`). | Non-blocking notice informing user they can create an empty `$0` vault and fund later; hidden when `walletUsdcBalance > 0`. |
| `"Create Vault via MWA"` CTA | Enabled when `walletSolBalance >= 0.01`, `depositAmount <= walletUsdcBalance` (and valid `>= 0`), balances have finished loading, and no transaction is in flight. | Disabled if balances are loading, `walletSolBalance < 0.01`, or `depositAmount > walletUsdcBalance` (or invalid). During MWA signing and finality confirmation, disabled with `"Confirming on Devnet..."` spinner (never optimistic). |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| `ownerPubkey` & MWA session | `MOBILE_MWA_SIGNER` / `LOCAL_CLIENT_STATE` | Connected wallet identity used to derive `PolicyVault` PDA and sign `init_vault`. |
| Wallet Devnet `SOL` & `USDC` ATA balances + `PolicyVault` PDA check | `SOLANA_ON_CHAIN` (Devnet RPC) | Authoritative on-chain balance and PDA existence lookups. |
| Selected safety preset (`Strict` / `Balanced` / `Power Agent`) & draft deposit amount | `LOCAL_CLIENT_STATE` | Validated in 6-decimal USDC atomic integer units against wallet `USDC` balance. |
| Backend contract alignment | `SOLANA_ON_CHAIN` *(ref)* | Binds to `init_vault` in `docs/architecture/DATA_AND_INTERFACE_SPEC.md` (`sec-10`, currently `PENDING`). |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **On Mount:** Fetch connected wallet Devnet `SOL` + `USDC` ATA balances via Solana Devnet RPC (`SOLANA_ON_CHAIN`).
- **Tap `Refresh`:** Re-queries Devnet RPC balances (e.g., after a Devnet faucet top-up).
- **Submit `"Create Vault via MWA"`:**
  1. Build `init_vault` (+ optional initial USDC transfer) transaction.
  2. Open Android MWA biometric prompt (`MOBILE_MWA_SIGNER`).
  3. Show `"Confirming on Devnet..."` spinner and await Solana Devnet finality confirmation (never optimistic).
  4. Verify `PolicyVault` PDA existence via Devnet RPC (`SOLANA_ON_CHAIN`).
  5. Route cleanly to `MainTabs` (`Vault`).
- **On Error or MWA Cancel:** Restore `"Create Vault via MWA"` button, retain the user's selected safety preset and draft deposit amount in `LOCAL_CLIENT_STATE`, and display a clear error notice.
- **Realtime Subscriptions:** No `SUPABASE_BRIDGE` Realtime subscription runs on `VaultSetupScreen`.

#### 6. User Actions & Side Effects
- **Off-Chain Client Actions:**
  - Select safety preset tile (`Strict`, `Balanced`, `Power Agent`) in `LOCAL_CLIENT_STATE`.
  - Select quick USDC deposit pill (`$0`, `$10`, `$25`, `$50`) or edit custom USDC amount in `LOCAL_CLIENT_STATE`.
  - Tap `Refresh` to re-read Devnet `SOL` and `USDC` ATA balances via `SOLANA_ON_CHAIN` RPC.
  - Tap `"Disconnect"` to clear the local MWA session in `LOCAL_CLIENT_STATE` and return cleanly to `ConnectWalletScreen`.
- **On-Chain MWA Biometric Transaction (`MOBILE_MWA_SIGNER`):**
  - Tap `"Create Vault via MWA"`: signs & submits `init_vault` (+ optional initial USDC deposit) on Solana Devnet, leaving **zero active `SessionKey`s** at vault creation.

#### 7. Plain-English Test Cases
- **TC-VSUP-01 (Happy-Path Setup):** User with Devnet SOL & USDC picks `Balanced` + `$25`, taps `"Create Vault via MWA"`, confirms biometrics, sees `"Confirming on Devnet..."`, and lands on `Vault` showing `$25.00` protected treasury.
- **TC-VSUP-02 (Zero SOL Guard):** User with `0.00 SOL` sees `"Need Devnet SOL for vault rent"` warning and `"Create Vault via MWA"` remains disabled until funded and `Refresh` is tapped.
- **TC-VSUP-03 (Over-Balance Deposit Guard):** Entering `$100` when wallet holds `$15 USDC` disables `"Create Vault via MWA"` and flags `"Exceeds wallet USDC balance"`.
- **TC-VSUP-04 (Empty Vault Creation Allowed):** With sufficient SOL and `$0 USDC`, user can select `$0` deposit, initialize the vault, and fund it later on `Vault`.
- **TC-VSUP-05 (Cancel Preserves Form):** Cancelling the MWA biometric prompt keeps the selected preset and deposit amount intact.
- **TC-VSUP-06 (Switch / Disconnect Wallet):** Tapping `"Disconnect"` clears the wallet session and returns cleanly to `ConnectWalletScreen`.
- **TC-VSUP-07 (Zero Active Session Safety):** Newly created vault enters `Vault` with zero active agent sessions until user explicitly pairs a proxy key.
<!-- SECTION_END: fe-04-screen-vault-setup -->

---

## Module 2 — Vault Tab (Vault Overview & Live x402 Activity)

<!-- SECTION_START: fe-05-screen-vault | STATUS: LOCKED | VERSION: v1 -->
### 2.1 VaultOverviewScreen (Vault Tab — Screen Level)

#### 1. Location & Mapping
- **Location:** First tab inside `MainTabs` (`RootNavigator`), rendered directly beneath the Slim Top Header and conditional `DegradedConnectionBanner`.
- **Scroll & Layout Architecture:** Implemented as a single vertical `FlatList` whose `ListHeaderComponent` renders the top dashboard cards and whose list items render the activity feed for smooth 60fps Android scrolling.
- **Owned Child Components** *(to be specified individually in subsequent Module 2 sections)*:
  1. `PendingEscalationBanner` — conditional active `HTTP 402` hold alert strip.
  2. `VaultBalancesCard` — `Protected Treasury` + `Deposit`/`Withdraw` + `Agent Ephemeral Key` (`$0.00 USDC · 0.00 SOL` at rest).
  3. `SessionStatusCard` — active `SessionKey` + rolling 1h velocity meter + `Kill` — or `"No Active Proxy Session — Pair Ephemeral Key"` state.
  4. `RedTeamTriggerBar` — hidden unless `Demo Red-Team Mode` is enabled inside `WalletAccountSheet`.
  5. `LiveActivityFeed` — filterable (`All` / `Paid` / `Blocked`) + search + `ActivityFeedRow`s opening `TransactionDetailSheet`.
  - Plus optional dismissible `FirstRunTourBanner` *(shown only when `txCount === 0` and not dismissed)*.
- **Deliberate Trims vs. Web Prototype:**
  - Standard mobile pull-to-refresh replaces a redundant `Sync Vault` button.
  - `Kill` is the single unambiguous emergency stop (no separate soft-`Pause` control on `Vault` without an explicit on-chain pause flag).

#### 2. Visual Anatomy & Tokens
- **Canvas & Card Surfaces:** `#090B0E` (Obsidian) canvas; `#12161C` cards with `1px solid #232A35` borders.
- **Pull-to-Refresh Control:** Android `RefreshControl` indicator tinted `#10B981` (Emerald).
- **Initial Loading Skeletons:** Placeholder blocks styled in `#12161C` / `#1A2029` while initial RPC and feed queries run.
- **Error Retry State:** Inline `SecurityCard` on `#12161C` with `"Couldn't reach Solana Devnet — Pull down to retry"` when initial Devnet RPC read fails.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `VaultOverviewScreen` | `Vault` tab is active inside `MainTabs`. | Hidden when another tab (`Alerts` or `Policy`) is active; obscured by `FullscreenModals` when open. |
| Initial Loading Skeletons | Initial mount Devnet RPC + initial Supabase feed queries are in flight. | **Never** flashes fake `$0.00` treasury numbers during initial load; replaced immediately once authoritative RPC data resolves or errors. |
| Initial RPC Error Retry Card | Initial Solana Devnet RPC read fails on mount. | Shows inline retry card (`"Couldn't reach Solana Devnet — Pull down to retry"`); hidden once RPC succeeds. |
| `PendingEscalationBanner` | `pendingEscalationsCount >= 1`. | Hidden when `pendingEscalationsCount === 0`. |
| `FirstRunTourBanner` | `txCount === 0 && !tourDismissed`. | Hidden permanently once dismissed (`tourDismissed = true`) or once `txCount >= 1`. |
| `RedTeamTriggerBar` | `redTeamMode === true` (`LOCAL_CLIENT_STATE`, toggled inside `WalletAccountSheet`). | Completely hidden by default (`redTeamMode === false`). |
| `SessionStatusCard` | Always visible when vault data is loaded. | Displays `"No Active Proxy Session — Pair Ephemeral Key"` action state (instead of a disabled `Kill` button) whenever no active `SessionKey` PDA exists on-chain. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| `PolicyVault` USDC balance, per-tx cap, 1h rolling spend/cap, `SessionKey` active state, and agent ephemeral ATA `USDC`/`SOL` balances | `SOLANA_ON_CHAIN` (Devnet RPC) | Authoritative on-chain truth for treasury, session status, and velocity cap math. |
| Live x402 payment feed rows & pending escalation summary | `SUPABASE_BRIDGE` | Initial Postgres query (last 50 rows) + live Realtime push updates. |
| Agent task/referrer tags inside feed rows (`x-agent-task`, `x-agent-referrer`) | `UNTRUSTED_AGENT_RUNTIME` (passed via `SUPABASE_BRIDGE`) | Untrusted display metadata; isolated in `UntrustedContextBox` / untrusted badges. |
| `redTeamMode`, `developerMode`, `tourDismissed`, pull-to-refresh state, and feed filter/search query | `LOCAL_CLIENT_STATE` | Local client state and UI preferences. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **On Mount:** Parallel fetch of `PolicyVault`, active `SessionKey`, and agent ephemeral ATA balances via Solana Devnet RPC (`SOLANA_ON_CHAIN`) plus the last 50 x402 feed rows from `SUPABASE_BRIDGE`.
- **Realtime Updates:** Global `SUPABASE_BRIDGE` Realtime listener prepends/updates feed rows immediately; on settled payment confirmation (`drip_exact`), triggers a Devnet RPC (`SOLANA_ON_CHAIN`) balance & 1h velocity refresh so treasury numbers stay exact.
- **Pull-to-Refresh:** Concurrently re-fetches Solana Devnet RPC state (`PolicyVault`, `SessionKey`, agent ATA balances) and `SUPABASE_BRIDGE` feed/alert rows.
- **Android Foreground Resume & Post-MWA Confirmation:** After foreground resume or any MWA confirmation (`Deposit`, `Withdraw`, `Kill`, `Register Session`), immediately re-queries Solana Devnet RPC (`SOLANA_ON_CHAIN`) and syncs pending alerts from `SUPABASE_BRIDGE`.

#### 6. User Actions & Side Effects
- **Off-Chain Client Actions:**
  - Pull-to-refresh (`RefreshControl`): concurrent read sync of Devnet RPC + `SUPABASE_BRIDGE`.
  - Tap `PendingEscalationBanner` → opens `ReviewPaymentModal`.
  - Filter (`All` / `Paid` / `Blocked`) or search `LiveActivityFeed` (`LOCAL_CLIENT_STATE`).
  - Tap any `ActivityFeedRow` → opens `TransactionDetailSheet`.
  - Dismiss `FirstRunTourBanner` (`LOCAL_CLIENT_STATE`, sets `tourDismissed = true`).
  - Open `RedTeamSimulatorSheet` from `RedTeamTriggerBar` *(only when `redTeamMode === true`)*.
- **On-Chain MWA Triggers** *(launched via dedicated sheets/modals)*:
  - `Deposit` / `Withdraw` → opens `VaultTransferModal`.
  - `Kill` → opens `KillSessionConfirmModal`.
  - `Pair Ephemeral Key` → opens `ProvisionSessionSheet`.

#### 7. Plain-English Test Cases
- **TC-VAULT-01 (Honest Loading & Error States):** Opening `Vault` shows `#12161C` / `#1A2029` skeleton placeholders first; if Devnet RPC fails, an inline `"Couldn't reach Solana Devnet — Pull down to retry"` card appears instead of fake `$0.00` balances.
- **TC-VAULT-02 (Pull-to-Refresh Sync):** Swiping down triggers the `#10B981` Emerald spinner and refreshes both Devnet RPC balances/session state and the latest Supabase feed rows.
- **TC-VAULT-03 (Hidden Red-Team Mode):** By default, zero demo/simulator buttons appear on `Vault`; enabling `Demo Red-Team Mode` inside `WalletAccountSheet` reveals `RedTeamTriggerBar`.
- **TC-VAULT-04 (First-Run Tour Discipline):** Brand-new vaults with 0 transactions show `FirstRunTourBanner` once; dismissing it or settling a first transaction hides it permanently.
- **TC-VAULT-05 (No-Session Clarity):** When no `SessionKey` PDA is active on-chain, `Vault` prompts `"No Active Proxy Session — Pair Ephemeral Key"` instead of showing a disabled `Kill` button.
- **TC-VAULT-06 (Live Autonomous Payment Sync):** When an autonomous `$0.01` Firecrawl payment (`drip_exact`) settles, the row appears at the top of `LiveActivityFeed` via Realtime and the treasury balance and 1h spend update from Devnet RPC.
<!-- SECTION_END: fe-05-screen-vault -->

<!-- SECTION_START: fe-05a-comp-pending-escalation-banner | STATUS: LOCKED | VERSION: v1 -->
### 2.2 Component — PendingEscalationBanner

#### 1. Location & Mapping
- **Location:** Child component at the top of `VaultOverviewScreen` (`FlatList` `ListHeaderComponent`), positioned directly below `DegradedConnectionBanner` (and above `VaultBalancesCard`).
- **Primitive Reuse:** Reuses `StatusBadge` (`HTTP HOLD`) and `SecurityCard` threat styling.

#### 2. Visual Anatomy & Tokens
- **Container:** High-contrast `#991B1B` banner (`1px solid #EF4444` border, `12px` border radius, crisp `#FFFFFF` primary text).
- **Countdown Badge:** `HTTP HOLD · MM:SS` rendered in `JetBrains Mono` with `fontVariant: ['tabular-nums']` (prevents horizontal digit jitter).
- **Threat Summary Row:** Blocked USDC amount (converted from 6-decimal atomic `u64` units) + merchant domain.
- **Queue Pill & Affordance:**
  - Optional `"1 of N"` pill rendered when `pendingEscalationsCount > 1` (indicating queue depth while focusing on the most urgent item).
  - `"Review →"` affordance on the trailing edge.
- **Expiry Flash State:** Non-tappable banner message `"Hold Expired — Auto-Blocked ($0.00 spent)"` displayed for ~3.5 seconds when an active countdown reaches `00:00` while on `Vault`.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `PendingEscalationBanner` | `>= 1` active escalation has `expiresAt > now` OR `showExpiredFlash === true`. | Hidden (`null` / unmounted) when `pendingEscalationsCount === 0` and expiry flash is inactive (`showExpiredFlash === false`). |
| `"1 of N"` queue pill | `pendingEscalationsCount > 1`. | Hidden when `pendingEscalationsCount <= 1`. |
| `"Hold Expired — Auto-Blocked ($0.00 spent)"` flash | Active countdown reaches `00:00` (`remainingSeconds === 0`) while user is viewing `Vault`. | Disables/ignores taps (`disabled`) during the ~3.5-second flash window, then hides cleanly as the expired item transitions into blocked feed history. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| Pending escalation ID, amount (`u64` 6-decimal atomic USDC), merchant domain/URL, reason/V12 flag, and `expiresAt` | `SUPABASE_BRIDGE` | Supplied by global Realtime subscription + catch-up query, backed by on-chain `EscalationRequest` PDA. |
| Live `remainingSeconds = Math.max(0, expiresAt - now)` and ~3.5s `showExpiredFlash` boolean | `LOCAL_CLIENT_STATE` | Computed from deadline diff (`expiresAt - now`) so tab switching never drifts countdown accuracy. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Upstream Feed:** Fed by the global `SUPABASE_BRIDGE` Realtime listener and foreground catch-up sync (no duplicate per-component subscription).
- **Timer Lifecycle:** Runs a `1s` `useEffect` interval only while the banner is mounted/visible (`>= 1` active escalation with `expiresAt > now`) and cleans up both the `1s` interval and the ~3.5s `showExpiredFlash` timeout cleanly on unmount or resolution.
- **Tab-Switch Resilience:** Because `remainingSeconds` is derived from `Math.max(0, expiresAt - now)` rather than decrementing a stale counter, switching tabs and returning to `Vault` preserves exact remaining time.

#### 6. User Actions & Side Effects
- **Tap Banner (Off-Chain):**
  - Opens fullscreen `ReviewPaymentModal` directly on the most urgent pending escalation (earliest `expiresAt`).
  - **Disabled / Ignored:** Taps are ignored during the ~3.5-second `"Hold Expired — Auto-Blocked ($0.00 spent)"` flash state.
- **On-Chain MWA Transactions:** None directly triggered by the banner; biometric signing (`approve_override` / `kill_session`) occurs inside `ReviewPaymentModal` / confirmation modals.

#### 7. Plain-English Test Cases
- **TC-PEB-01 (Hidden When Quiet):** With zero pending escalations, `PendingEscalationBanner` does not render.
- **TC-PEB-02 (Multi-Hold Tap-to-Modal):** When 2 holds are queued, banner displays the earliest deadline + `"1 of 2"`, and tapping opens `ReviewPaymentModal` for that escalation.
- **TC-PEB-03 (Jitter-Free Deadline Timer):** Countdown ticks `01:30 → 01:29` without digit jitter and stays accurate after switching tabs.
- **TC-PEB-04 (Expiry Flash):** Reaching `00:00` shows `"Hold Expired — Auto-Blocked ($0.00 spent)"` for ~3.5s and then hides cleanly.
<!-- SECTION_END: fe-05a-comp-pending-escalation-banner -->

<!-- SECTION_START: fe-05b-comp-vault-balances-card | STATUS: LOCKED | VERSION: v1 -->
### 2.3 Component — VaultBalancesCard

#### 1. Location & Mapping
- **Location:** Child component in `VaultOverviewScreen` (`FlatList` `ListHeaderComponent`), positioned directly below `PendingEscalationBanner` when visible (or at the top of the `FlatList` header when `PendingEscalationBanner` is hidden).
- **Primitive Composition:** Composes locked shared primitives `SecurityCard`, `Base58Pill`, `StatusBadge`, and `ActionButton`.

#### 2. Visual Anatomy & Tokens
- **Top Hero Treasury `SecurityCard`:**
  - Surface & Border: `#12161C` background with `1px solid #232A35` border (`12px` border radius, `16px` padding).
  - Header Label: `"Protected Treasury"` in Simple View (`developerMode === false`), switching to `"PolicyVault PDA"` + `Base58Pill` (`vaultPda`) in `DEV` mode (`developerMode === true`).
  - Hero USDC Figure: Rendered in `JetBrains Mono` with `fontVariant: ['tabular-nums']` and `#F8FAFC` primary text (e.g., `$25.00`).
  - Policy Cap Subline: `"Max $X.XX / request"` (`JetBrains Mono` `tabular-nums` for the dollar amount).
  - Action Row: Side-by-side `ActionButton` controls (`48dp+` Android touch target height):
    - `Deposit` — Safe Emerald (`#10B981`).
    - `Withdraw` — Neutral Outline (`#232A35`).
- **Compact Agent Strip** *(positioned directly below the Hero Treasury card)*:
  - Surface & Border: `#0E1217` / `#12161C` surface with `1px solid #232A35` border.
  - Label: `"Agent Wallet"` in Simple View (`developerMode === false`), switching to `"Agent Hot Key"` in `DEV` mode (`developerMode === true`).
  - Balance Readout: `0.00 USDC · 0.00 SOL` rendered in `JetBrains Mono` with `fontVariant: ['tabular-nums']` (single-line compact layout so it does not wrap on small Android screens).
  - `StatusBadge`:
    - `"EMPTY AT REST"` (`#10B981` Emerald) when `agentUsdcBalance === 0n` (`0`).
    - `"MID-PAYMENT · SWEEPABLE"` (`#F59E0B` Amber) when `agentUsdcBalance > 0n` (`> 0`).

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| Loading Skeleton Placeholders | Initial Devnet RPC read is in flight on mount. | Replaces hero figure, subline, and agent strip with `#12161C` / `#1A2029` skeleton placeholders until Devnet RPC resolves (never flashes fake `$0.00`). |
| `Base58Pill` (`vault_pda`) | `developerMode === true` (`DEV` mode). | Hidden in Simple View (`developerMode === false`). |
| `Withdraw` `ActionButton` | Enabled when Devnet RPC has loaded AND `treasuryUsdcBalance > 0n`. | Disabled when `treasuryUsdcBalance === 0n` (`$0.00`) OR while Devnet RPC is loading or in an error state (ignores taps). |
| `Deposit` `ActionButton` | Enabled once Devnet RPC load completes (even if connected wallet holds `0` Devnet USDC). | Disabled while initial Devnet RPC is loading or in an error state. Zero wallet USDC is handled inside `VaultTransferModal` with a `"Need Devnet USDC"` hint. |
| Agent Strip `StatusBadge` | Always rendered when vault data is loaded. | Displays Emerald `"EMPTY AT REST"` when `agentUsdcBalance === 0n`; flips to Amber `"MID-PAYMENT · SWEEPABLE"` whenever `agentUsdcBalance > 0n`. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| `treasuryUsdcBalance`, `perTxCap`, `agentUsdcBalance`, `agentSolBalance`, and `vaultPda` | `SOLANA_ON_CHAIN` (Devnet RPC) | 6-decimal atomic `u64` / `bigint` USDC integers (and 9-decimal lamports for SOL) formatted cleanly to `$X.XX` / `0.00 USDC · 0.00 SOL` using integer math without floating-point drift. |
| `developerMode` label switching (`Protected Treasury` / `PolicyVault PDA`, `Agent Wallet` / `Agent Hot Key`, `Base58Pill` visibility) | `LOCAL_CLIENT_STATE` | Driven by `DevModeToggle` inside `WalletAccountSheet`. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Parent-Driven Sync:** Refreshed by `VaultOverviewScreen` (`SOLANA_ON_CHAIN` Devnet RPC queries) on:
  1. Initial screen mount.
  2. Pull-to-refresh (`RefreshControl`).
  3. Android foreground resume.
  4. Post-MWA transaction confirmation (`Deposit`, `Withdraw`, or `Kill`).
  5. `SUPABASE_BRIDGE` Realtime settled-payment events (`drip_exact`).
- **No Separate Component Subscription:** `VaultBalancesCard` consumes props from `VaultOverviewScreen` without opening duplicate RPC pollers or Realtime sockets.

#### 6. User Actions & Side Effects
- **Tap `Deposit` (Off-Chain Modal Trigger):** Opens `VaultTransferModal` in Deposit mode (where MWA biometric USDC transfer executes and triggers a Devnet RPC refresh only after confirmation).
- **Tap `Withdraw` (Off-Chain Modal Trigger):** Opens `VaultTransferModal` in Withdraw mode when `treasuryUsdcBalance > 0n` (where MWA biometric USDC transfer executes and triggers a Devnet RPC refresh only after confirmation); ignored when disabled at `$0.00` or during loading/error.
- **Tap `Base58Pill` (`DEV` mode only — Off-Chain):** Copies the full `vaultPda` Base58 string to the Android clipboard and triggers the 2-second `"Copied"` feedback state.

#### 7. Plain-English Test Cases
- **TC-VBC-01 (Hero & Agent Strip Layout):** Treasury hero card displays Devnet USDC on top and the compact Agent strip renders `0.00 USDC · 0.00 SOL` (`EMPTY AT REST`) below without wrapping on small Android screens.
- **TC-VBC-02 (Zero-Treasury Withdraw Guard):** When treasury is `$0.00`, `Withdraw` is disabled and ignores taps.
- **TC-VBC-03 (Mid-Drip Dust Highlight):** When `$0.01 USDC` sits in the agent ATA mid-flight, the strip flips to amber `"MID-PAYMENT · SWEEPABLE"`.
- **TC-VBC-04 (Confirmed Deposit Refresh):** Completing a `$10.00` deposit in `VaultTransferModal` updates the hero balance only after Solana Devnet confirmation.
<!-- SECTION_END: fe-05b-comp-vault-balances-card -->

<!-- SECTION_START: fe-05c-comp-session-status-card | STATUS: LOCKED | VERSION: v2 -->
### 2.4 Component — SessionStatusCard

#### 1. Location & Mapping
- **Location:** Child component inside `VaultOverviewScreen` (`FlatList` `ListHeaderComponent`), positioned directly below `VaultBalancesCard`.
- **Primitive Composition & Modal Triggers:** Composes locked shared primitives `SecurityCard`, `Base58Pill`, `StatusBadge`, and `ActionButton`; launches `KillSessionConfirmModal`, `ProvisionSessionSheet`, or `SessionRevokedModal`.

#### 2. Visual Anatomy & Tokens
- **Container:** `SecurityCard` on `#12161C` surface with `1px solid #232A35` border (`12px` border radius, `16px` padding) rendering one of two mutually exclusive states:
  - **Active State** *(when on-chain `SessionKey` exists, `is_active === true`, and not expired)*:
    - **Header Row:**
      - Label: `"AI Agent Session"` in Simple View (`developerMode === false`), switching to `"SessionKey PDA"` in `DEV` mode (`developerMode === true`).
      - Status Pill: Emerald (`#10B981`) `"ACTIVE"` `StatusBadge`.
      - Key Identifier: Copyable `Base58Pill` displaying truncated `sessionPubkey` (e.g., `7xKp...9mQz`).
    - **Rolling 1h Velocity Meter:**
      - Numeric readout rendered in `JetBrains Mono` with `fontVariant: ['tabular-nums']` (e.g., `"$0.04 / $5.00"`).
      - Progress bar fill color based on `rolling1hSpend / rolling1hCap` ratio:
        - `< 80%`: Emerald (`#10B981`).
        - `>= 80%` and `< 100%`: Amber (`#F59E0B`).
        - `>= 100%`: Crimson (`#EF4444`).
    - **Primary Emergency Control:** High-contrast Crimson `#991B1B` `ActionButton` (`48dp+` Android touch target height, `#FFFFFF` text) labeled `"Kill"` when `agentUsdcBalance === 0n`, or `"Kill & Sweep"` when `agentUsdcBalance > 0n`.
  - **No-Session State** *(when `session === null`, `is_active === false`, or session is expired)*:
    - **Header Row:** Muted card styling with `"NO ACTIVE SESSION"` (or `"REVOKED"` when a revoked session record is present) `StatusBadge`.
    - **Status Copy:** Plain-English assurance text: `"No AI agent can spend from your vault right now."`
    - **Proof Link (Conditional):** Optional subtle `"View Proof"` link shown when a recently revoked session proof exists.
    - **Primary Pairing CTA:** Emerald (`#10B981`) `ActionButton` (`48dp+` Android touch target height) labeled `"Pair Ephemeral Key"`.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| Active vs. No-Session State | Strictly determined by `SOLANA_ON_CHAIN` `SessionKey` PDA (`is_active === true` and `expiresAt` not expired). | Never displays a disabled `Kill` button when no session is active; renders the No-Session `"Pair Ephemeral Key"` state instead. |
| `"Kill"` vs. `"Kill & Sweep"` Label | `"Kill & Sweep"` when `SOLANA_ON_CHAIN` `agentUsdcBalance > 0n`; `"Kill"` when `agentUsdcBalance === 0n`. | Label updates automatically when on-chain agent ATA balance changes. |
| `Kill` / `"Kill & Sweep"` `ActionButton` | Enabled when session is active and no MWA transaction is currently confirming. | Disabled with `"Confirming on Devnet..."` spinner while an MWA transaction is confirming (ignores taps; never optimistic). |
| `"View Proof"` subtle link | Shown in No-Session state only when a recently revoked session proof exists. | Hidden when no recently revoked session proof exists. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| `sessionPda`, `sessionPubkey`, `is_active`, `rolling1hSpend`, `rolling1hCap`, `expiresAt` | `SOLANA_ON_CHAIN` (Devnet RPC) | 6-decimal atomic `u64` / `bigint` integers for `rolling1hSpend` and `rolling1hCap`; Unix timestamp for `expiresAt`. |
| `agentUsdcBalance` | `SOLANA_ON_CHAIN` (Devnet RPC) | 6-decimal atomic `u64` / `bigint` balance driving `"Kill"` vs. `"Kill & Sweep"` label. |
| `developerMode` label switching (`"AI Agent Session"` vs. `"SessionKey PDA"`) | `LOCAL_CLIENT_STATE` | Driven by `DevModeToggle` inside `WalletAccountSheet`. |
| MWA confirmation loading state & recent revoked proof reference | `LOCAL_CLIENT_STATE` / `SOLANA_ON_CHAIN` | Controls `"Confirming on Devnet..."` button lock and `"View Proof"` link availability. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Parent-Driven Sync:** Refreshed by `VaultOverviewScreen` (`SOLANA_ON_CHAIN` Devnet RPC queries) on:
  1. Initial screen mount.
  2. Pull-to-refresh (`RefreshControl`).
  3. Android foreground resume.
  4. `SUPABASE_BRIDGE` Realtime settled `drip_exact` payment events (updates rolling 1h spend and agent balance).
  5. Post-MWA finality confirmation (`kill_session` or `register_session`).
- **No Duplicate Pollers:** Consumes props from `VaultOverviewScreen` without opening independent RPC pollers or Realtime subscriptions.

#### 6. User Actions & Side Effects
- **Tap `Kill` / `"Kill & Sweep"` (Modal Trigger -> On-Chain MWA Biometric Flow):**
  - Opens `KillSessionConfirmModal` (*"Revokes session key permanently + sweeps mid-drip dust via SPL Delegate"*).
  - Confirming inside `KillSessionConfirmModal` launches MWA biometric `kill_session` (`MOBILE_MWA_SIGNER`), awaits Solana Devnet finality, triggers a Devnet RPC refresh, and transitions to fullscreen `SessionRevokedModal`.
  - Dismissing `KillSessionConfirmModal` or cancelling MWA leaves the active session untouched.
- **Tap `"Pair Ephemeral Key"` (Sheet Trigger -> On-Chain MWA Biometric Flow):**
  - Opens `ProvisionSessionSheet` (supports Paste Base58 Pubkey and optional Local Proxy URL `POST /proxy/session/new` fetch returning `{ sessionPubkey }` from `X402SHIELD_PROXY` per locked `sec-04`, intentionally skipping fragile camera QR scanning).
  - Submitting triggers MWA biometric `register_session` (`MOBILE_MWA_SIGNER`), awaits Solana Devnet finality, and refreshes `SessionKey` state from Devnet RPC.
- **Tap `Base58Pill` (Off-Chain):**
  - Copies the full `sessionPubkey` Base58 string to the Android clipboard and triggers the 2-second `"Copied"` feedback state.
- **Tap `"View Proof"` (Off-Chain Navigation):**
  - Opens fullscreen `SessionRevokedModal` showing the recently revoked session's on-chain proof.

#### 7. Plain-English Test Cases
- **TC-SSC-01 (Rolling Velocity Thresholds):** 1h spend meter displays Emerald (`#10B981`) under 80%, flips Amber (`#F59E0B`) at `>= 80%`, and Crimson (`#EF4444`) at `>= 100%`.
- **TC-SSC-02 (Confirmed Kill Flow):** Tapping `Kill` opens `KillSessionConfirmModal`; confirming triggers MWA biometrics, waits for Devnet finality, and opens `SessionRevokedModal`.
- **TC-SSC-03 (Safe Kill Cancel):** Dismissing `KillSessionConfirmModal` or cancelling MWA leaves the session `ACTIVE` untouched.
- **TC-SSC-04 (Pair Ephemeral Key):** When no session is active, card shows `"Pair Ephemeral Key"` instead of a disabled `Kill` button; pasting a Base58 pubkey (or fetching from proxy URL) and signing MWA `register_session` activates the session.
- **TC-SSC-05 (Mid-Drip Sweep Label):** When `agentUsdcBalance > 0`, the kill button displays `"Kill & Sweep"`.
<!-- SECTION_END: fe-05c-comp-session-status-card -->

<!-- SECTION_START: fe-05d-comp-red-team-trigger-bar | STATUS: LOCKED | VERSION: v1 -->
### 2.5 Component — RedTeamTriggerBar & RedTeamSimulatorSheet

#### 1. Location & Mapping
- **Trigger Bar Location:** Child component inside `VaultOverviewScreen` (`FlatList` `ListHeaderComponent`), positioned directly below `SessionStatusCard`.
- **Modal/Sheet Ownership:** Tapping `RedTeamTriggerBar` opens `RedTeamSimulatorSheet` (owned by `ActionAndDetailSheets`).
- **Primitive Composition:** Composes locked shared primitives `SecurityCard`, `StatusBadge`, and `ActionButton`.

#### 2. Visual Anatomy & Tokens
- **`RedTeamTriggerBar`:**
  - Compact `SecurityCard` on `#12161C` surface with subtle Amber `#F59E0B` border (`1px solid rgba(245, 158, 11, 0.4)`, `12px` border radius).
  - Amber `StatusBadge` labeled `"RED-TEAM DEMO"`.
  - Compact trigger control / `ActionButton` labeled `"Launch Demo Scenario"`.
- **`RedTeamSimulatorSheet` (Bottom Sheet):**
  - Surface `#12161C` with `1px solid #232A35` border/divider and `#F8FAFC` / `#94A3B8` typography (`Inter` labels, `JetBrains Mono` amounts/URLs).
  - Editable saved `Proxy URL` input field (persisted in `LOCAL_CLIENT_STATE`).
  - Inline error message area (`#EF4444` text/banner) displayed when `proxyUrl` is empty or unreachable.
  - Four (4) real-pipeline hackathon demo `ActionButton` controls (`48dp+` Android touch target height):
    1. **`$0.01 Firecrawl Fast Path`** — triggers an in-policy `drip_exact` payment through the real proxy pipeline.
    2. **`$25.00 Prompt-Injection Attack`** — triggers a spend-cap breach producing a real `HTTP HOLD` escalation.
    3. **`V12 Exploit Spoof`** — triggers an `ApproveChecked` / `SIWx` origin mismatch to test the V12 override lockout.
    4. **`Mid-Drip Dust Stall`** — leaves `$0.01` USDC in the agent ATA to test `"Kill & Sweep"`.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `RedTeamTriggerBar` visibility | Rendered **only** when `redTeamMode === true` (toggled ON inside `WalletAccountSheet`). | Completely hidden (`null`) by default when `redTeamMode === false`; occupies zero layout space on `VaultOverviewScreen`. |
| Scenario `ActionButton`s (4 items) | Enabled when `RedTeamSimulatorSheet` is open and no `POST <proxyUrl>/demo/simulate` request is currently in flight. | While `POST <proxyUrl>/demo/simulate` is in flight, scenario buttons disable and show `"Triggering proxy..."` (ignores duplicate taps). |
| Inline error banner | Shown when `proxyUrl` is empty on tap or when `POST <proxyUrl>/demo/simulate` fails / times out (e.g., `"Proxy unreachable"`). | Hidden while idle or after a successful proxy trigger; never crashes the app on network errors. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| `redTeamMode` (`boolean`) & `proxyUrl` (`string`) | `LOCAL_CLIENT_STATE` | Persisted client preferences (`redTeamMode` defaults to `false`, controlled via `Demo Red-Team Mode` toggle in `WalletAccountSheet`). |
| Scenario execution (`POST <proxyUrl>/demo/simulate`) | `X402SHIELD_PROXY` | Sends real scenario trigger HTTP POST to the local/configured proxy server; zero local UI faking or mocked feed injection. |
| Resulting activity feed rows, `HTTP HOLD` escalations, and vault/agent balances | `SUPABASE_BRIDGE` (Realtime) & `SOLANA_ON_CHAIN` (Devnet RPC) | Flow authentically from the proxy through Supabase Realtime and Solana Devnet into `VaultOverviewScreen` / `ReviewPaymentModal`. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Preference Read:** Reads `redTeamMode` and `proxyUrl` from `LOCAL_CLIENT_STATE`.
- **On Scenario Tap:** Fires `HTTP POST <proxyUrl>/demo/simulate` to `X402SHIELD_PROXY` (no component-local Realtime socket or RPC poller is opened).
- **Resulting UI Sync:** Authentic state transitions (`drip_exact` feed rows, `HTTP HOLD` `ReviewPaymentModal` popups, and Devnet balance/session updates) arrive via the global `SUPABASE_BRIDGE` Realtime listener and `VaultOverviewScreen` Devnet RPC sync.

#### 6. User Actions & Side Effects
- **Tap `RedTeamTriggerBar` (`"Launch Demo Scenario"`) — Off-Chain:**
  - Opens `RedTeamSimulatorSheet`.
- **Edit `Proxy URL` Input — Off-Chain:**
  - Updates `proxyUrl` in `LOCAL_CLIENT_STATE` and clears stale inline error state.
- **Tap Any of the 4 Scenario Buttons — Off-Chain HTTP Trigger:**
  - Validates `proxyUrl` is non-empty; if empty, displays inline validation error without network call.
  - Disables scenario buttons (`"Triggering proxy..."`) and fires `POST <proxyUrl>/demo/simulate` to `X402SHIELD_PROXY` (no MWA biometric prompt is required to launch the demo attack/scenario).
  - On HTTP error or unreachable host, re-enables buttons and displays clear inline `"Proxy unreachable"` error without crashing.

#### 7. Plain-English Test Cases
- **TC-RTT-01 (Hidden by Default):** Fresh app launch displays zero Red-Team or demo simulator controls on `Vault`.
- **TC-RTT-02 (Toggle Visibility):** Turning `Demo Red-Team Mode` ON in `WalletAccountSheet` reveals `RedTeamTriggerBar` on `Vault`; turning it OFF hides it immediately.
- **TC-RTT-03 (Live Proxy Pipeline):** Tapping `$25.00 Prompt-Injection Attack` calls the local proxy (`POST <proxyUrl>/demo/simulate`) and triggers a real `ReviewPaymentModal` arrival via Supabase Realtime.
- **TC-RTT-04 (Unreachable Proxy Error):** With an offline or wrong `Proxy URL`, tapping a scenario displays a clear `"Proxy unreachable"` error without crashing.
<!-- SECTION_END: fe-05d-comp-red-team-trigger-bar -->

<!-- SECTION_START: fe-05e-comp-live-activity-feed | STATUS: LOCKED | VERSION: v1 -->
### 2.6 Component — LiveActivityFeed, ActivityFeedRow & TransactionDetailSheet

#### 1. Location & Mapping
- **Feed Location:** Renders inside `VaultOverviewScreen`'s `FlatList` body (filter/search sub-header + `ActivityFeedRow` list items), positioned directly below the `ListHeaderComponent` cards (`PendingEscalationBanner`, `VaultBalancesCard`, `SessionStatusCard`, conditional `RedTeamTriggerBar`).
- **Detail Sheet Ownership:** Tapping any `ActivityFeedRow` opens `TransactionDetailSheet` (owned by `ActionAndDetailSheets`).
- **Primitive Composition:** Composes locked shared primitives `SecurityCard`, `StatusBadge`, `Base58Pill`, and `UntrustedContextBox`.

#### 2. Visual Anatomy & Tokens
- **Filter & Search Bar:**
  - Compact `#12161C` search input with `1px solid #232A35` border and placeholder `"Search service, domain, or amount..."`.
  - Three (3) filter pills rendered alongside/below the search input: `All`, `Paid`, `Blocked`.
- **`ActivityFeedRow`:**
  - `#12161C` card/row surface (`1px solid #232A35` border, `12px` border radius) displaying:
    - Merchant domain / service name (e.g., `firecrawl-devnet.x402`, `rogue-api.xyz`).
    - Timestamp (`Inter` secondary/muted metadata).
    - USDC amount formatted from 6-decimal atomic `u64` units in `JetBrains Mono` with `fontVariant: ['tabular-nums']` (e.g., `$0.01`, or `$0.00` spent for blocked/hold items).
    - `StatusBadge` driven by row state:
      - `PAID` — Emerald (`#10B981`).
      - `HTTP HOLD` — Amber (`#F59E0B`).
      - `OVERRIDDEN` — Amber (`#F59E0B`).
      - `BLOCKED` / `V12 BLOCKED` — Crimson (`#EF4444`).
- **`TransactionDetailSheet` (Bottom Sheet):**
  - Surface `#12161C` with `1px solid #232A35` borders/dividers and `#F8FAFC` / `#94A3B8` typography (`Inter` labels, `JetBrains Mono` `tabular-nums` for amounts, signatures, and technical codes).
  - Displays verified USDC amount + verified `payTo` address inside `Base58Pill`.
  - **Solscan Devnet Proof Link:** Interactive link opening `https://solscan.io/tx/<sig>?cluster=devnet` (only when settled with `txSignature`).
  - **Untrusted Agent Metadata:** `UntrustedContextBox` (`#0E1217` container, dashed `#334155` border, explicit `"UNVERIFIED AGENT CLAIM"` pill) wrapping `x-agent-task` and `x-agent-referrer` (displaying muted `"No agent context provided"` when empty or `null`).
  - **`DEV`-Only Technical Block:** Collapsible/conditional developer diagnostics block displaying raw HTTP 402 header metadata and Anchor error code.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| Zero rows empty state | Total loaded feed rows === `0` (before filtering). | Displays calm `SecurityCard` reading `"No agent activity yet"`. |
| Filtered / search empty state | Loaded feed rows `> 0`, but active filter pill (`Paid` / `Blocked`) or search query matches `0` items. | Displays `"No matching transactions"` card with an interactive `"Clear filters"` action. |
| Solscan Devnet link inside `TransactionDetailSheet` | Shown **only** when `txSignature` exists (`PAID` or `OVERRIDDEN` rows). | Hidden for `BLOCKED`, `V12 BLOCKED`, and `HTTP HOLD` items (`$0.00` spent). |
| Raw x402 / Anchor technical block inside `TransactionDetailSheet` | `developerMode === true` (toggled via `DevModeToggle` inside `WalletAccountSheet`). | Completely hidden when `developerMode === false` (Simple View). |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| Feed rows, merchant domain/service, atomic `u64` USDC amount, `payTo` pubkey, `txSignature`, status enum, and raw HTTP 402 / Anchor error metadata | `SUPABASE_BRIDGE` *(verified by `X402SHIELD_PROXY` / `SOLANA_ON_CHAIN`)* | Initial Postgres query of last 50 rows + live Realtime push updates. |
| `x-agent-task` and `x-agent-referrer` | `UNTRUSTED_AGENT_RUNTIME` *(delivered via `SUPABASE_BRIDGE`)* | Strictly display-only; **must** render inside `UntrustedContextBox` (`"UNVERIFIED AGENT CLAIM"`). |
| Active filter pill (`All` / `Paid` / `Blocked`), search query string, `selectedRowId`, and `developerMode` | `LOCAL_CLIENT_STATE` | Local client filter/selection state and `WalletAccountSheet` `DEV` preference. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Initial Mount & Pull-to-Refresh:** `VaultOverviewScreen` fetches the last 50 activity rows from `SUPABASE_BRIDGE` (`RefreshControl` re-fetches concurrently with Devnet RPC balances).
- **Live Realtime In-Place Updates:** The global `SUPABASE_BRIDGE` Realtime listener prepends newly inserted feed rows and updates existing `HTTP HOLD` rows to `PAID`, `OVERRIDDEN`, or `BLOCKED` / `V12 BLOCKED` **in place** using stable row keys without resetting the user's scroll position.
- **Instant Client-Side Filtering:** Switching filter pills (`All` / `Paid` / `Blocked`) or typing in the search input filters the loaded rows in memory instantaneously with zero extra network round-trips.

#### 6. User Actions & Side Effects
- **Tap Filter Pill (`All` / `Paid` / `Blocked`) — Off-Chain:** Updates active filter pill in `LOCAL_CLIENT_STATE` and filters visible `ActivityFeedRow` items immediately.
- **Type Search Query — Off-Chain:** Updates search string in `LOCAL_CLIENT_STATE` and filters loaded rows by service, merchant domain, or USDC amount.
- **Tap `"Clear filters"` — Off-Chain:** Resets active filter pill to `All` and clears the search query string in `LOCAL_CLIENT_STATE`.
- **Tap `ActivityFeedRow` — Off-Chain:** Sets `selectedRowId` in `LOCAL_CLIENT_STATE` and opens `TransactionDetailSheet`.
- **Tap Solscan Devnet Link (`TransactionDetailSheet`) — Off-Chain:** Launches the external Android browser to `https://solscan.io/tx/<sig>?cluster=devnet` (only rendered when `txSignature` exists).
- **Tap `Base58Pill` (`TransactionDetailSheet`) — Off-Chain:** Copies the full Base58 `payTo` pubkey or `txSignature` to the Android clipboard and triggers the 2-second `"Copied"` feedback state.
- **On-Chain MWA Transactions:** None triggered from `LiveActivityFeed` or `TransactionDetailSheet`.

#### 7. Plain-English Test Cases
- **TC-LAF-01 (Instant Live Row):** Settling a `$0.01` Firecrawl call prepends a green `PAID` row to `LiveActivityFeed` via Realtime.
- **TC-LAF-02 (Search & Pill Filtering):** Selecting `Blocked` or typing `"rogue"` filters to matching items; clearing filters restores the full feed.
- **TC-LAF-03 (Solscan Proof vs. Zero-Spend Block):** Tapping a `PAID` row opens `TransactionDetailSheet` with a working Solscan Devnet link; tapping a `BLOCKED` row shows `$0.00 spent` with no tx link.
- **TC-LAF-04 (Untrusted Claim Separation):** `x-agent-task` and `x-agent-referrer` inside `TransactionDetailSheet` always render inside `UntrustedContextBox` (`"UNVERIFIED AGENT CLAIM"`).
- **TC-LAF-05 (Discrete DEV Technical Details):** Raw HTTP 402 headers and Anchor error codes remain hidden unless `DEV` mode is switched ON in `WalletAccountSheet`.
<!-- SECTION_END: fe-05e-comp-live-activity-feed -->

---

## Module 3 — Alerts Tab & Fullscreen ReviewPaymentModal

<!-- SECTION_START: fe-06-screen-alerts | STATUS: LOCKED | VERSION: v1 -->
### 3.1 AlertsScreen (Alerts Tab — Pending Escalation Queue & Audit History)

#### 1. Location & Mapping
- **Location:** Second tab inside `MainTabs` (`RootNavigator`), rendered directly beneath the Slim Top Header and conditional `DegradedConnectionBanner`.
- **Primitive Composition:** Composes locked shared primitives `SecurityCard`, `StatusBadge`, `Base58Pill`, and `ActionButton`.
- **Navigation / Modal Routing:**
  - Tapping an active hold card routes into fullscreen `ReviewPaymentModal` for that specific `escalationId`.
  - Tapping a resolved past escalation row opens `TransactionDetailSheet` (read-only audit inspection).

#### 2. Visual Anatomy & Tokens
- **Canvas & Card Surfaces:** `#090B0E` (Obsidian) canvas with `#12161C` cards (`1px solid #232A35` border, `12px` border radius).
- **Section 1 — Active Holds Queue** *(rendered when `pendingEscalationsCount >= 1`)*:
  - Urgent `#991B1B` / `#12161C` queue cards (high-contrast `#FFFFFF` / `#F8FAFC` text, `#EF4444` threat border/accent) displaying:
    - `HTTP HOLD · MM:SS` countdown pill (`JetBrains Mono` with `fontVariant: ['tabular-nums']`).
    - Blocked USDC amount (formatted from 6-decimal atomic `u64` units in `JetBrains Mono` `tabular-nums`).
    - Merchant domain.
    - `"V12 LOCKED"` crimson `StatusBadge` when an exploit (`v12Exploit === true`) is detected.
    - `"Review Payment →"` CTA (`ActionButton` / card tap affordance).
- **Section 1 (Alt) — Calm Empty State** *(rendered when `pendingEscalationsCount === 0`)*:
  - Quiet `#12161C` `SecurityCard` (`1px solid #232A35`) displaying an Emerald `#10B981` `"ZERO ACTIVE THREATS"` `StatusBadge` and reassuring copy: `"All agent payments are currently within policy."`
- **Section 2 — Past Escalations Log:**
  - Read-only chronological `FlatList` of resolved escalations (`DENIED`, `OVERRIDDEN`, `KILLED`, `EXPIRED`) displaying USDC amount (`JetBrains Mono` `tabular-nums`), merchant domain, timestamp, and resolution `StatusBadge`.
  - **Immutable Audit Constraint:** Strictly **no** swipe-to-delete or destructive row removal controls.
- **Pull-to-Refresh Control:** Android `RefreshControl` indicator tinted `#10B981` (Emerald).

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `ALERTS` bottom-tab badge | `pendingEscalationsCount >= 1` (displays exact numeric count on `#EF4444` crimson pill with `#FFFFFF` text). | Hidden when `pendingEscalationsCount === 0`. |
| Section 1 — Active Holds Queue | `pendingEscalationsCount >= 1`. | Hidden when `pendingEscalationsCount === 0` (replaced by Calm Empty State). |
| Section 1 (Alt) — Calm Empty State | `pendingEscalationsCount === 0`. | Hidden when `pendingEscalationsCount >= 1`. |
| `"V12 LOCKED"` `StatusBadge` on active hold card | `v12Exploit === true` on that escalation row. | Hidden when `v12Exploit === false`. |
| Countdown `00:00` expiry transition | Active hold countdown hits `00:00` (`remainingSeconds === 0`). | Transitions cleanly out of Active Holds Queue into Past Escalations Log as `EXPIRED` (`$0.00 spent`). |
| Past Escalations swipe-to-delete | Never shown (`false`). | Strictly read-only chronological audit history; no swipe-to-delete allowed. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| Active holds & past escalations (`escalationId`, atomic `u64` USDC amount, merchant domain, block reason, `v12Exploit`, `status`, `expiresAt`, `txSignature`) | `SUPABASE_BRIDGE` | Initial fetch + global Realtime push + Android foreground resume catch-up, backed by on-chain `EscalationRequest` PDA. |
| Agent context fields inside `TransactionDetailSheet` (`x-agent-task`, `x-agent-referrer`) | `UNTRUSTED_AGENT_RUNTIME` *(via `SUPABASE_BRIDGE`)* | Isolated inside `UntrustedContextBox` (`"UNVERIFIED AGENT CLAIM"`) when inspecting a past escalation row. |
| Live `remainingSeconds = Math.max(0, expiresAt - now)` on active queue cards | `LOCAL_CLIENT_STATE` | Derived from deadline diff (`expiresAt - now`) so tab switches and background resumes never drift countdown accuracy. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Initial Mount, Pull-to-Refresh & Foreground Resume:** Re-syncs both active holds (`HTTP HOLD`) and resolved past escalation history (`DENIED`, `OVERRIDDEN`, `KILLED`, `EXPIRED`) from `SUPABASE_BRIDGE`.
- **Global Realtime Updates:** The global `SUPABASE_BRIDGE` Realtime listener pushes new active holds and updates status transitions (`HTTP HOLD` → `DENIED` / `OVERRIDDEN` / `KILLED` / `EXPIRED`) in real time without duplicating component-level sockets.
- **Countdown Interval Lifecycle:** Runs a single `1s` `useEffect` countdown interval **only** while `pendingEscalationsCount >= 1` and cleans up the interval immediately on unmount or when the active queue becomes empty (`pendingEscalationsCount === 0`).

#### 6. User Actions & Side Effects
- **Tap Active Hold Card (Off-Chain Modal Trigger):** Opens fullscreen `ReviewPaymentModal` targeted at that specific `escalationId`.
- **Tap Past Escalation Row (Off-Chain Sheet Trigger):** Opens `TransactionDetailSheet` in read-only audit view (displaying `UntrustedContextBox` and the Devnet Solscan proof link only if `status === 'OVERRIDDEN'` with `txSignature`).
- **Pull-to-Refresh (`RefreshControl`) — Off-Chain Read Sync:** Re-syncs active holds queue and past escalations log from `SUPABASE_BRIDGE`.
- **On-Chain MWA Transactions:** None executed directly on `AlertsScreen`; biometric `approve_override` / `kill_session` transactions are invoked inside `ReviewPaymentModal` and its confirmation modals.

#### 7. Plain-English Test Cases
- **TC-ALR-01 (Calm Quiet State):** With zero pending holds, the `Alerts` tab shows no crimson badge and renders `"ZERO ACTIVE THREATS"` above past history.
- **TC-ALR-02 (Queued Holds & Tab Badge):** When 2 holds arrive, tab badge shows `2`, both appear pinned at top with ticking `MM:SS` timers, and tapping either opens `ReviewPaymentModal`.
- **TC-ALR-03 (Live Resolution Transition):** Denying or expiring an active hold decrements the tab badge and moves the row down into Past Escalations as `DENIED` or `EXPIRED`.
- **TC-ALR-04 (Immutable Audit Trail):** Past escalation rows have no swipe-to-delete and open read-only `TransactionDetailSheet` on tap.
- **TC-ALR-05 (Foreground Catch-Up):** Returning from Android background mid-hold immediately displays the live remaining timer inside `Alerts`.
<!-- SECTION_END: fe-06-screen-alerts -->

<!-- SECTION_START: fe-07-modal-review-payment | STATUS: LOCKED | VERSION: v1 -->
### 3.2 Modal — ReviewPaymentModal (Fullscreen Escalation Diff Card — Modal Level)

#### 1. Location & Mapping
- **Location:** Fullscreen modal inside `FullscreenModals` (`RootNavigator`), covering both the Bottom Tab Bar and Slim Top Header for uninterrupted security focus.
- **Layout Architecture:** Fullscreen `#090B0E` (Obsidian) container with a scrollable middle `ScrollView` and a sticky bottom footer (`SafeHierarchyActionBar`) so action controls remain reachable on any Android screen height.
- **Owned Child Components** *(to be specified individually in subsequent Module 3 sections)*:
  1. `HoldTimerHeader` — honest `HTTP HOLD · MM:SS` countdown + `$0.00 Left Your Wallet` badge.
  2. `ThreatSummaryBanner` — high-contrast `#991B1B` plain-English threat reason + V12 violation callout.
  3. `TransactionDiffCard` — verified `X402SHIELD_PROXY` 402 price & `payTo` ATA vs. `UntrustedContextBox` agent claim + `DEV`-only raw payload.
  4. `SafeHierarchyActionBar` — sticky footer: `Deny Payment`, `Kill Session & Revoke Key`, and V12-guarded `Approve One-Time Override`.

#### 2. Visual Anatomy & Tokens
- **Canvas & Card Surfaces:** `#090B0E` (Obsidian) fullscreen background; `#12161C` cards with `1px solid #232A35` borders (`12px` border radius).
- **Threat Accents:** High-contrast `#991B1B` threat accents with crisp `#FFFFFF` primary text (and `#EF4444` border/status cues).
- **Typography:**
  - UI Labels & Prose: `Inter` (`#F8FAFC` / `#FFFFFF` primary, `#94A3B8` secondary, `#64748B` muted).
  - Numeric & Protocol Data: `JetBrains Mono` with `fontVariant: ['tabular-nums']` for countdown timers, USDC amounts, and Solana Base58 addresses.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `ReviewPaymentModal` presentation | Auto-presents fullscreen when a new pending escalation arrives via `SUPABASE_BRIDGE` Realtime while the app is foregrounded, OR when the user taps `PendingEscalationBanner` (`Vault`) or an active hold card (`Alerts`). | Covers Bottom Tab Bar and Slim Top Header while open. Closes cleanly if `SUPABASE_BRIDGE` Realtime reports the escalation was resolved externally (or transitions to `SessionRevokedModal` if killed). |
| Android hardware Back button | Pressed while `ReviewPaymentModal` is open. | Safely minimizes `ReviewPaymentModal` back to the `Alerts` tab with the 90s hold still active/pending (**never** accidentally approves or denies). |
| Honest countdown (`expiresAt - now`) | Active hold is open (`remainingSeconds > 0`). | **Strictly no** fake pause or `+30s` extend buttons. |
| Mid-review expiry (`remainingSeconds === 0`) | Countdown reaches `00:00` (`isExpired === true`) while modal is open. | Immediately disables `Approve One-Time Override` and `Deny Payment`, switches modal status to `"90s Hold Expired — Auto-Blocked ($0.00 Spent)"` with a `"Close"` button, while keeping `"Kill Session & Revoke Key"` available if the session is still active. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| Escalation payload (`escalationId`, atomic `u64` USDC amount, `originUrl`, `payToAta`, `facilitator`, `sessionPubkey`, `reason`, `v12Exploit`, `expiresAt`, `raw402Header`) | `SUPABASE_BRIDGE` *(verified by `X402SHIELD_PROXY` and backed by `EscalationRequest` PDA)* | Loaded via Realtime + fetch; atomic 6-decimal `u64` USDC amount formatted without floating-point drift. |
| `x-agent-task` and `x-agent-referrer` | `UNTRUSTED_AGENT_RUNTIME` *(delivered via `SUPABASE_BRIDGE`)* | Untrusted display metadata; **must** render inside `UntrustedContextBox` (`"UNVERIFIED AGENT CLAIM"`). |
| `remainingSeconds = Math.max(0, expiresAt - now)`, `isExpired`, `inFlightAction`, and `developerMode` | `LOCAL_CLIENT_STATE` | Local deadline math, expiry flag, mutation lock state, and `DEV` view preference. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **On Open:** Reads the active escalation payload for the targeted `escalationId`.
- **Countdown Interval:** Runs a `1s` `useEffect` interval computing `remainingSeconds = Math.max(0, expiresAt - now)` and automatically sets `isExpired = true` when `remainingSeconds === 0` (cleaning up the interval on unmount or resolution).
- **Android Foreground Resume:** Immediately re-syncs against `SUPABASE_BRIDGE` and the on-chain `EscalationRequest` PDA so true remaining seconds (or expired/resolved state) update accurately after backgrounding.
- **External Resolution Sync:** Listens to global `SUPABASE_BRIDGE` Realtime resolution events to dismiss cleanly if resolved externally (or transition to `SessionRevokedModal` if the session was killed).
- **MWA Finality:** Awaits Solana Devnet confirmation on MWA transactions (`kill_session`, `approve_override`) before dismissing or transitioning.

#### 6. User Actions & Side Effects
- **Modal-Level Off-Chain Actions:**
  - Press Android hardware Back → minimizes `ReviewPaymentModal` back to the `Alerts` tab while keeping the 90s `HTTP HOLD` active.
  - Tap `"Close"` (shown on `00:00` expiry) → dismisses `ReviewPaymentModal` cleanly back to `MainTabs`.
- **Child Actions** *(delegated to `SafeHierarchyActionBar`)*:
  - `Deny Payment` — off-chain `X402SHIELD_PROXY` abort.
  - `Kill Session & Revoke Key` — MWA biometric `kill_session` (`MOBILE_MWA_SIGNER`), awaiting Devnet finality before transitioning to `SessionRevokedModal`.
  - `Approve One-Time Override` (V12-guarded) — MWA biometric `approve_override` (`MOBILE_MWA_SIGNER`), awaiting Devnet finality before dismissing.

#### 7. Plain-English Test Cases
- **TC-RPM-01 (Fullscreen Focus):** Opening `ReviewPaymentModal` hides bottom tabs completely while keeping the sticky action footer reachable on shorter Android screens.
- **TC-RPM-02 (Honest Countdown):** Timer ticks smoothly (`01:30 → 01:29`) from `expiresAt - now` with zero fake pause or extend buttons.
- **TC-RPM-03 (Safe Android Back):** Pressing Android Back returns to `Alerts` with the hold still pending and `ALERTS` badge still active.
- **TC-RPM-04 (Mid-Review Expiry):** Letting the countdown reach `00:00` disables `Approve` and `Deny`, displays `"90s Hold Expired — Auto-Blocked ($0.00 Spent)"` + `"Close"`, and still keeps `"Kill Session"` available.
- **TC-RPM-05 (Background Resume Accuracy):** Backgrounding the phone for 30s and returning updates the countdown immediately to the true remaining seconds (or expired state).
<!-- SECTION_END: fe-07-modal-review-payment -->

<!-- SECTION_START: fe-07a-comp-hold-timer-header | STATUS: LOCKED | VERSION: v1 -->
### 3.3 Component — HoldTimerHeader

#### 1. Location & Mapping
- **Location:** Sticky top header pinned inside fullscreen `ReviewPaymentModal` (`Module 3 — Alerts Tab & Fullscreen ReviewPaymentModal`), positioned directly above the scrollable middle `ScrollView`.
- **Primitive Composition:** Composes locked shared primitive `StatusBadge`.

#### 2. Visual Anatomy & Tokens
- **Container:** `#090B0E` (Obsidian) sticky header bar with `1px solid #232A35` bottom divider.
- **Left:** `"Minimize"` chevron affordance meeting `48dp` minimum Android touch target height/width.
- **Center / Left:**
  - Title: `"Review Payment"` (`Inter` SemiBold, `#F8FAFC` / `#FFFFFF`).
  - Zero-Spend Reassurance `StatusBadge` (Emerald `#10B981`):
    - Simple View (`developerMode === false`): `"$0.00 LEFT YOUR WALLET"`.
    - Developer View (`developerMode === true`): `"HALTED ON-CHAIN"`.
- **Right (Honest Countdown Pill):**
  - Rendered in `JetBrains Mono` with `fontVariant: ['tabular-nums']` to prevent horizontal digit jitter.
  - Active (`remainingSeconds > 15`): `HTTP HOLD · MM:SS` in Amber (`#F59E0B`).
  - Urgent (`0 < remainingSeconds <= 15`): `HTTP HOLD · MM:SS` in Crimson (`#EF4444`).
  - Expired (`remainingSeconds === 0` / `isExpired === true`): `"EXPIRED · 00:00"` in Crimson (`#EF4444`).
  - **Strict Exclusion:** Zero fake pause or `+30s` extend controls.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `HoldTimerHeader` | Always visible (sticky) at the top of `ReviewPaymentModal`. | Dismissed only when `ReviewPaymentModal` itself closes or minimizes. |
| Reassurance `StatusBadge` label | `"$0.00 LEFT YOUR WALLET"` when `developerMode === false`; `"HALTED ON-CHAIN"` when `developerMode === true`. | Always Emerald `#10B981` throughout review. |
| Countdown pill text & color | `HTTP HOLD · MM:SS` Amber (`#F59E0B`) while `remainingSeconds > 15`; shifts to Crimson (`#EF4444`) at `remainingSeconds <= 15`. | Switches cleanly to Crimson `"EXPIRED · 00:00"` when `isExpired === true` (`remainingSeconds === 0`). |
| Fake pause / `+30s` extend controls | Never shown (`false`). | Strictly prohibited so timer reflects real on-chain / proxy hold deadline. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| `expiresAt` timestamp | `SUPABASE_BRIDGE` | Backed by on-chain `EscalationRequest` PDA; passed from parent `ReviewPaymentModal`. |
| `remainingSeconds = Math.max(0, expiresAt - now)`, `isExpired`, and `developerMode` | `LOCAL_CLIENT_STATE` | `remainingSeconds` and `isExpired` computed from parent deadline-diff tick; `developerMode` driven by `DevModeToggle` in `WalletAccountSheet`. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Parent-Driven Tick:** `HoldTimerHeader` opens no duplicate interval or Realtime socket; it receives `remainingSeconds` and `isExpired` from parent `ReviewPaymentModal`'s 1-second deadline-diff tick (`expiresAt - now`), which cleans up cleanly on modal unmount.

#### 6. User Actions & Side Effects
- **Tap `"Minimize"` Chevron (Off-Chain Navigation):**
  - Minimizes `ReviewPaymentModal` back to the `Alerts` tab while keeping the 90s `HTTP HOLD` active and `ALERTS` badge preserved (identical behavior to safe Android Back; never approves or denies the held payment).
- **On-Chain MWA Transactions:** None triggered from `HoldTimerHeader`.

#### 7. Plain-English Test Cases
- **TC-HTH-01 (Zero-Spend Reassurance):** Header visibly displays `"$0.00 LEFT YOUR WALLET"` throughout review (or `"HALTED ON-CHAIN"` in `DEV` mode).
- **TC-HTH-02 (Urgency Shift & No Jitter):** Timer shifts from Amber to Crimson at `00:15`, locks at `"EXPIRED · 00:00"` at `0`, and keeps digits aligned without horizontal jitter.
- **TC-HTH-03 (Safe Minimize):** Tapping `"Minimize"` drops back to `Alerts` tab with the hold still active and `ALERTS` badge preserved.
<!-- SECTION_END: fe-07a-comp-hold-timer-header -->

<!-- SECTION_START: fe-07b-comp-threat-banner | STATUS: LOCKED | VERSION: v1 -->
### 3.4 Component — ThreatSummaryBanner

#### 1. Location & Mapping
- **Location:** First card inside `ReviewPaymentModal`'s scrollable middle body (`ScrollView`), positioned directly below `HoldTimerHeader` (and above `TransactionDiffCard`).
- **Primitive Composition:** Composes locked shared primitives `SecurityCard` and `StatusBadge`.

#### 2. Visual Anatomy & Tokens
- **Severity Color-Coded States:**
  1. **V12 Exploit** (`v12Exploit !== 'none'` AND `!isExpired`):
     - High-contrast Crimson `#991B1B` banner with `1px solid #EF4444` border (`12px` border radius) and crisp `#FFFFFF` primary text.
     - `StatusBadge`: `"V12 LOCKED"` (`#EF4444` Crimson).
     - Plain-English exploit warning (`Inter` 14sp): `"Protocol exploit detected (ApproveChecked spoof / SIWx origin mismatch). Override is locked for your safety."`
  2. **Pure Policy Breach** (`v12Exploit === 'none'` AND `!isExpired`):
     - `#12161C` `SecurityCard` with Amber (`#F59E0B`) border/tint.
     - `StatusBadge`: `"POLICY BREACH"` (`#F59E0B` Amber).
     - Plain-English breach summary (`Inter` 14sp, `#F8FAFC` / `#94A3B8`) derived from verified breach details (e.g., `"Requested $0.85 USDC — exceeds your $0.50 per-request limit"` or unrecognized recipient).
  3. **Expired State** (`isExpired === true`):
     - `#12161C` `SecurityCard` with `#EF4444` Crimson border reading `"90s Hold Expired — Auto-Blocked ($0.00 Spent)"`.
- **`DEV` Mode Addition (`developerMode === true`):**
  - Appends the exact `JetBrains Mono` (with `fontVariant: ['tabular-nums']`) protocol/Anchor error code beneath the plain-English summary (e.g., `PolicyViolation::ExceedsPerTxCap`, `V12::ApproveCheckedSpoof`, `V12::SiwxOriginMismatch`).

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `ThreatSummaryBanner` | Always rendered inside `ReviewPaymentModal`. | Switches cleanly across **V12 Exploit**, **Pure Policy Breach**, and **Expired** states (`isExpired === true` takes precedence when timer hits `00:00`). |
| V12 Exploit state | `v12Exploit !== 'none' && !isExpired`. | Renders Crimson `#991B1B` banner with `"V12 LOCKED"` and override-locked safety warning. |
| Pure Policy Breach state | `v12Exploit === 'none' && !isExpired`. | Renders Amber `#F59E0B` `SecurityCard` with `"POLICY BREACH"` and verified breach reason. |
| Expired state | `isExpired === true` (`remainingSeconds === 0`). | Immediately replaces active V12/Policy warning with `#12161C` / `#EF4444` `"90s Hold Expired — Auto-Blocked ($0.00 Spent)"`. |
| `DEV` error code line | `developerMode === true`. | Hidden in Simple View (`developerMode === false`). |
| `UNTRUSTED_AGENT_RUNTIME` fields (`x-agent-task`, `x-agent-referrer`) | **Never** rendered inside `ThreatSummaryBanner`. | Strictly forbidden so prompt-injected agent claims cannot alter or spoof the threat headline. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| `v12Exploit` (`'none'` \| `'approve_checked_spoof'` \| `'siwx_origin_mismatch'`), `violationCode`, `reason`, atomic `u64` requested amount, and `perTxCap` | `X402SHIELD_PROXY` / `SOLANA_ON_CHAIN` *(delivered via `SUPABASE_BRIDGE`)* | Verified threat inputs; atomic 6-decimal `u64` USDC values formatted without floating-point drift. |
| `isExpired`, `developerMode` | `LOCAL_CLIENT_STATE` | `isExpired` driven by parent `ReviewPaymentModal` countdown reaching `00:00`; `developerMode` driven by `DevModeToggle` in `WalletAccountSheet`. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Reactive Parent-Fed Display:** Read-only reactive display component fed directly by `ReviewPaymentModal` props (opens no duplicate network request or Realtime subscription).
- **Immediate Transitions:** Updates synchronously on the exact frame `isExpired` flips to `true` at `00:00` or when `developerMode` toggles between Simple View and Developer View.

#### 6. User Actions & Side Effects
- **None:** Pure informational security banner with zero tap side effects (all resolution actions reside in `SafeHierarchyActionBar` and `HoldTimerHeader`).

#### 7. Plain-English Test Cases
- **TC-TSB-01 (V12 Crimson Lockout):** On an `ApproveChecked` spoof or `SIWx` origin mismatch, banner renders `#991B1B` Crimson with `"V12 LOCKED"` and clearly states override is locked.
- **TC-TSB-02 (Pure Breach Amber Warning):** On a `$0.85` over-limit request with clean V12 checks, banner renders Amber `#F59E0B` styling (`"POLICY BREACH"`).
- **TC-TSB-03 (No Untrusted Copy Leakage):** Prompt-injected text inside `x-agent-task` or `x-agent-referrer` never appears inside `ThreatSummaryBanner`.
- **TC-TSB-04 (Expiry Transition):** When countdown hits `00:00`, banner immediately updates to `"90s Hold Expired — Auto-Blocked ($0.00 Spent)"`.
<!-- SECTION_END: fe-07b-comp-threat-banner -->

<!-- SECTION_START: fe-07c-comp-transaction-diff-card | STATUS: LOCKED | VERSION: v1 -->
### 3.5 Component — TransactionDiffCard

#### 1. Location & Mapping
- **Location:** Inside `ReviewPaymentModal`'s scrollable middle body (`ScrollView`), positioned directly below `ThreatSummaryBanner` (and above the sticky `SafeHierarchyActionBar` footer).
- **Primitive Composition:** Composes locked shared primitives `SecurityCard`, `Base58Pill`, `StatusBadge`, and `UntrustedContextBox`.

#### 2. Visual Anatomy & Tokens
Strictly separated into two distinct trust zones plus a collapsible technical drawer:
- **Zone 1 — Verified Firewall Diff (`SecurityCard`):**
  - Surface `#12161C`, `1px solid #232A35` border (`12px` border radius).
  - **Row 1 — `Vault Impact`:** `-$X.XX USDC` (`$Before → $After` in `JetBrains Mono` with `fontVariant: ['tabular-nums']` for exact vertical decimal alignment).
  - **Row 2 — `Paywall Origin`:** Verified HTTP 402 target URL (`originUrl`) + `SIWx` binding `StatusBadge`:
    - `MATCH` (`#10B981` Emerald).
    - `MISMATCH` (`#EF4444` Crimson).
  - **Row 3 — `Instruction Check`:**
    - `TransferChecked` (`#10B981` Emerald).
    - `ApproveChecked` spoof (`#EF4444` Crimson).
  - **Row 4 — `Destination payTo ATA`:** `Base58Pill` (truncated Base58 display, full copy on tap) + allowlist `StatusBadge`:
    - `ALLOWLISTED` (`#10B981` Emerald).
    - `UNRECOGNIZED` (`#F59E0B` Amber).
  - **Row 5 — `Facilitator & Session`:** `@x402/svm · Devnet` (`facilitator`) + `sessionPubkey` `Base58Pill`.
- **Zone 2 — Agent Claim (`UntrustedContextBox`):**
  - `#0E1217` surface, dashed `#334155` border, and explicit `"UNVERIFIED AGENT CLAIM"` pill wrapping `x-agent-task` and `x-agent-referrer` (or muted `#64748B` `"No agent context provided"` when empty/null).
- **Collapsible `"Raw HTTP 402 & Technical Details"` Accordion:**
  - Collapsed by default for all users (`isRawExpanded === false`).
  - One tap on the accordion header expands the `JetBrains Mono` raw `PAYMENT-REQUIRED` header (`raw402Header`) and preflight simulation log without resetting parent scroll position.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `TransactionDiffCard` | Always rendered inside `ReviewPaymentModal`. | Read-only diff view; remains visible in active and expired review states. |
| Zone 1 — Verified Firewall Diff (`SecurityCard`) | Always shown. | Renders only verified `X402SHIELD_PROXY` / `SOLANA_ON_CHAIN` facts; never mixes in `UNTRUSTED_AGENT_RUNTIME` strings. |
| Zone 2 — `UntrustedContextBox` | Always rendered below Zone 1 with `"UNVERIFIED AGENT CLAIM"` pill. | Displays `x-agent-task` and `x-agent-referrer` when present; shows muted `"No agent context provided"` when both are null/empty. |
| `"Raw HTTP 402 & Technical Details"` Accordion | Header always visible; body collapsed by default (`isRawExpanded === false`). | Toggles open/closed on tap for **all** users (intentionally **not** gated behind `developerMode === true`). |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| Verified 402 `amount` (`u64` 6-decimal atomic), `originUrl`, `payToAta`, `siwxStatus`, `instructionType`, `facilitator`, `sessionPubkey`, `raw402Header`, and preflight simulation log | `X402SHIELD_PROXY` *(delivered via `SUPABASE_BRIDGE`)* | Authoritative firewall diff fields inspected by proxy and rendered inside Zone 1 / raw technical drawer. |
| `Vault Impact` pre/post calculation (`$Before → $After`) | `SOLANA_ON_CHAIN` (`PolicyVault` balance) minus `X402SHIELD_PROXY` authentic 402 `amount` | Computed using exact 6-decimal atomic `u64`/`bigint` arithmetic without floating-point drift. |
| `x-agent-task` and `x-agent-referrer` | `UNTRUSTED_AGENT_RUNTIME` *(via `SUPABASE_BRIDGE`)* | Strictly confined inside `UntrustedContextBox` (`"UNVERIFIED AGENT CLAIM"`). |
| `isRawExpanded` (`false` default) and `developerMode` | `LOCAL_CLIENT_STATE` | Local UI state; toggling `isRawExpanded` does not reset parent scroll position or countdown timers. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Parent-Fed Reactive View:** Read-only reactive component fed directly by `ReviewPaymentModal` (opens no duplicate network requests or Realtime sockets).
- **Immediate Local Updates:** Updates immediately when the `"Raw HTTP 402 & Technical Details"` accordion is toggled (`isRawExpanded`) or when a `Base58Pill` copy feedback (`"Copied"` for 2s) triggers.

#### 6. User Actions & Side Effects
- **Tap `"Raw HTTP 402 & Technical Details"` Accordion Header (Off-Chain Local State):**
  - Toggles `isRawExpanded` in `LOCAL_CLIENT_STATE` (`false ↔ true`), revealing/hiding the `JetBrains Mono` raw `PAYMENT-REQUIRED` header and preflight simulation log without resetting scroll position.
- **Tap `Base58Pill` (`payToAta` or `sessionPubkey`) (Off-Chain Clipboard):**
  - Copies the complete Base58 Solana address to the Android clipboard and shows brief `"Copied"` feedback.
- **On-Chain MWA Transactions:** None executed directly from `TransactionDiffCard`.

#### 7. Plain-English Test Cases
- **TC-TDC-01 (Trust Zone Isolation):** Verified `-$25.00` vault impact and `payTo` ATA render in solid `SecurityCard`, while `x-agent-task` / `x-agent-referrer` render strictly inside dashed `UntrustedContextBox` (`"UNVERIFIED AGENT CLAIM"`).
- **TC-TDC-02 (V12 Indicator Clarity):** `SIWx` origin mismatch or `ApproveChecked` spoof highlights Crimson on its row.
- **TC-TDC-03 (Collapsed Raw Drawer):** `"Raw HTTP 402 & Technical Details"` starts collapsed and toggles open/closed cleanly for any user without resetting scroll position.
- **TC-TDC-04 (Full ATA Copy):** Tapping the `payTo` `Base58Pill` copies the complete Base58 Solana ATA string.
<!-- SECTION_END: fe-07c-comp-transaction-diff-card -->

<!-- SECTION_START: fe-07d-comp-safe-action-bar | STATUS: LOCKED | VERSION: v1 -->
### 3.6 Component — SafeHierarchyActionBar

#### 1. Location & Mapping
- **Location:** Sticky bottom footer inside fullscreen `ReviewPaymentModal` (`Module 3 — Alerts Tab & Fullscreen ReviewPaymentModal`), pinned beneath the scrollable middle `ScrollView`.
- **Primitive & Modal Composition:** Composes locked shared primitive `ActionButton` (minimum `48dp` Android touch target height) and launches `KillSessionConfirmModal` or `OverrideConfirmModal` (`ActionAndDetailSheets`).

#### 2. Visual Anatomy & Tokens
- **Sticky Container:** `#090B0E` / `#12161C` sticky footer bar with `1px solid #232A35` top divider.
- **Safe Top-to-Bottom Action Hierarchy** *(when `!isExpired`)*:
  1. **Primary Safe Default (Top):** Emerald (`#10B981`) `ActionButton` (`48dp+` height) — `"Deny Payment (Safe Default)"`.
  2. **Emergency Stop (Middle):** Crimson (`#991B1B`) `ActionButton` (`48dp+` height) — `"Kill Session & Revoke Key"`.
  3. **Bottom Guarded Override (Bottom):** Amber (`#F59E0B`) `ActionButton` (`48dp+` height) — `"Approve One-Time Override"`.
     - **V12 Locked Appearance (`v12Exploit !== 'none'`):** Switches to locked `#1A2029` surface with lock icon and label `"Locked: V12 Exploit Detected"`.
- **Expired Hold State (`isExpired === true` at `00:00`):**
  - `Deny Payment` and `Approve One-Time Override` are disabled / replaced by a neutral `"Close"` `ActionButton`, while `"Kill Session & Revoke Key"` remains available if `sessionIsActive === true`.
- **In-Flight Loading State (`inFlightAction !== null`):**
  - Active button displays `"Aborting hold..."` (for `Deny Payment`) or `"Confirming on Devnet..."` with spinner (for MWA transactions), while all other buttons are disabled.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `SafeHierarchyActionBar` | Always pinned (sticky) at the bottom of `ReviewPaymentModal`. | Dismisses only when `ReviewPaymentModal` closes, minimizes, or transitions to `SessionRevokedModal`. |
| `"Deny Payment (Safe Default)"` | Enabled while `!isExpired && inFlightAction === null`. | On `isExpired === true`, disabled/replaced by `"Close"`. Disabled during any `inFlightAction`. |
| `"Kill Session & Revoke Key"` | Enabled whenever `sessionIsActive === true && inFlightAction === null` (remains enabled even after the 90s hold expires). | Hidden or disabled if `!sessionIsActive`; disabled while any `inFlightAction !== null`. |
| `"Approve One-Time Override"` | Enabled **only** for pure policy breaches (`v12Exploit === 'none'`, e.g., `ExceedsPerTxCap`, `UnrecognizedMerchant`) while `remainingSeconds > 0 && !isExpired && inFlightAction === null`. | Strictly hard-disabled (`locked`) whenever `v12Exploit !== 'none'` (`approve_checked_spoof` OR `siwx_origin_mismatch`) — displays `"Locked: V12 Exploit Detected"` with lock icon, ignores all taps, and never triggers MWA. Also disabled/replaced on `isExpired === true` and disabled when `inFlightAction !== null`. |
| `"Close"` (Expired Hold Control) | Shown when `isExpired === true` (replacing `Deny` / `Approve`). | Disabled while `inFlightAction !== null` (e.g., if user triggered `Kill Session` after expiry). |
| In-flight guard (`inFlightAction !== null`) | Any off-chain abort or on-chain MWA transaction is currently executing. | Disables all buttons simultaneously; active button renders `"Aborting hold..."` (`Deny`) or `"Confirming on Devnet..."` (MWA txs). Never mutates UI optimistically prior to confirmation. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| `v12Exploit` (`'none'` \| `'approve_checked_spoof'` \| `'siwx_origin_mismatch'`), `escalationId`, `amount` (`u64` 6-decimal atomic USDC), and `payToAta` | `X402SHIELD_PROXY` *(delivered via `SUPABASE_BRIDGE`)* | Authoritative proxy-verified escalation metadata controlling V12 lockout and echoed inside `OverrideConfirmModal`. |
| `sessionIsActive` (`SessionKey` PDA `is_active` state) | `SOLANA_ON_CHAIN` (Devnet RPC) | Determines whether `"Kill Session & Revoke Key"` is available. |
| `isExpired`, `remainingSeconds`, and `inFlightAction` | `LOCAL_CLIENT_STATE` | Local countdown expiry flag and async mutation lock preventing double-taps or conflicting actions. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Parent-Driven Props:** Reads live `isExpired`, `remainingSeconds`, `v12Exploit`, and escalation payload props directly from `ReviewPaymentModal` (opens no duplicate network requests or Realtime sockets).
- **Confirmation & Refresh Sequencing:**
  - `Deny Payment`: Awaits off-chain `X402SHIELD_PROXY` / `SUPABASE_BRIDGE` escalation abort confirmation before decrementing the `ALERTS` badge and closing `ReviewPaymentModal`.
  - `Kill Session & Revoke Key` (`kill_session`) and `Approve One-Time Override` (`approve_override`): Wait for Solana Devnet transaction finality (`SOLANA_ON_CHAIN`) and trigger an explicit Devnet RPC refresh before closing `ReviewPaymentModal` or transitioning to `SessionRevokedModal`.

#### 6. User Actions & Side Effects
- **Tap `"Deny Payment (Safe Default)"` (Off-Chain Abort — `$0.00` spent):**
  1. Sets `inFlightAction = 'deny'` (`"Aborting hold..."`).
  2. Calls `X402SHIELD_PROXY` / `SUPABASE_BRIDGE` escalation abort for `escalationId`.
  3. Keeps the active `SessionKey` alive, decrements the `ALERTS` tab badge, and closes `ReviewPaymentModal`.
- **Tap `"Kill Session & Revoke Key"` (On-Chain `MOBILE_MWA_SIGNER`):**
  1. Opens `KillSessionConfirmModal` for explicit safety confirmation.
  2. On confirm, sets `inFlightAction = 'kill'` (`"Confirming on Devnet..."`) and invokes MWA biometric `kill_session` (`is_active = false` + SPL Delegate dust sweep).
  3. Awaits Solana Devnet finality → refreshes Devnet RPC state → transitions cleanly to `SessionRevokedModal`.
  4. If MWA is cancelled by the user, clears `inFlightAction` and returns cleanly to `ReviewPaymentModal` with the remaining countdown intact.
- **Tap `"Approve One-Time Override"` (Guarded On-Chain `MOBILE_MWA_SIGNER`):**
  1. Strictly blocked (no-op) if `v12Exploit !== 'none'` or `isExpired === true`.
  2. Opens `OverrideConfirmModal` echoing the exact USDC `amount` and `payToAta`.
  3. On confirm, sets `inFlightAction = 'approve'` (`"Confirming on Devnet..."`) and invokes MWA biometric `approve_override`.
  4. Awaits Solana Devnet finality → refreshes Devnet RPC state → closes `ReviewPaymentModal`.
  5. **Late-Sign Expiry Handling:** If `EscalationRequest` expired on-chain mid-sign, catches the on-chain error safely, resets `inFlightAction`, displays `"Hold expired before confirmation — $0.00 spent"`, and never fakes settlement.
  6. If MWA is cancelled by the user, clears `inFlightAction` and returns cleanly to `ReviewPaymentModal` with the remaining countdown intact.
- **Tap `"Close"` (Shown when `isExpired === true` — Off-Chain):**
  - Dismisses `ReviewPaymentModal` cleanly back to `MainTabs`.

#### 7. Plain-English Test Cases
- **TC-SAB-01 (Safe Deny Preserves Session):** Tapping `Deny Payment` aborts the `$25.00` request (`$0.00` spent), closes `ReviewPaymentModal`, and leaves `SessionStatusCard` `ACTIVE` on `Vault`.
- **TC-SAB-02 (V12 Override Lockout):** When `v12Exploit !== 'none'`, `Approve One-Time Override` displays `"Locked: V12 Exploit Detected"`, ignores taps, and never triggers MWA.
- **TC-SAB-03 (Pure Cap Guarded Override):** On a clean `$0.85` over-limit escalation, `Approve One-Time Override` opens `OverrideConfirmModal`, triggers MWA biometrics, waits for Devnet confirmation, and settles once.
- **TC-SAB-04 (Kill Transition):** Tapping `Kill Session & Revoke Key` → confirming → signing MWA transitions cleanly into `SessionRevokedModal`.
- **TC-SAB-05 (Late-Sign Expiry Safety):** Tapping `Approve` at `00:01` and confirming MWA after `00:00` catches the on-chain expiry safely with `$0.00` spent.
- **TC-SAB-06 (Cancel MWA Preserves Hold):** Cancelling MWA on `Approve` or `Kill` returns cleanly to `ReviewPaymentModal` with remaining countdown intact.
<!-- SECTION_END: fe-07d-comp-safe-action-bar -->

---

## Module 4 — Fullscreen SessionRevokedModal (On-Chain Proof)

<!-- SECTION_START: fe-08-modal-session-revoked | STATUS: LOCKED | VERSION: v1 -->
### 4.1 Modal — SessionRevokedModal (Session Killed & On-Chain Proof — Modal Level)

#### 1. Location & Mapping
- **Location:** Fullscreen modal inside `FullscreenModals` (`RootNavigator`), covering both the Bottom Tab Bar and Slim Top Header for unambiguous emergency-stop confirmation and on-chain proof inspection.
- **Layout Architecture:** Scrollable `#090B0E` (Obsidian) proof body (`ScrollView`) paired with a sticky bottom action footer (`SessionRevokedActions`).
- **Owned Child Components** *(to be specified individually in subsequent Module 4 sections)*:
  1. `RevocationProofHeader` (`REVOKED · is_active = false`, `"Agent Stopped · Funds Safe"`, 3-step execution trace).
  2. `DustClawbackAndSolscanCard` (`Protected Treasury`, `Funds Swept Back`, `Revoked Agent Key` `Base58Pill`, `Solscan Devnet Tx` `Base58Pill` + link, expandable `vault::kill_session` log).
  3. `SessionRevokedActions` (`Provision New Ephemeral Session` → `ProvisionSessionSheet` + `Return to Vault`).

#### 2. Visual Anatomy & Tokens
- **Canvas & Card Surfaces:** `#090B0E` (Obsidian) fullscreen canvas; `#12161C` cards with `1px solid #232A35` borders (`12px` border radius).
- **Status & Safety Accents:**
  - Emerald `#10B981` safety confirmation (`"Agent Stopped · Funds Safe"`, protected treasury & sweep reassurance).
  - Crimson `#EF4444` `"REVOKED"` `StatusBadge` (`#FFFFFF` / `#F8FAFC` high-contrast label).
- **Typography:**
  - UI Labels & Prose: `Inter` (`#F8FAFC` / `#FFFFFF` primary, `#94A3B8` secondary, `#64748B` muted).
  - Numeric & Protocol Data: `JetBrains Mono` with `fontVariant: ['tabular-nums']` for USDC amounts, `is_active = false` state flags, Solana Base58 pubkeys/signatures, and Devnet logs.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `SessionRevokedModal` presentation | Presented fullscreen **ONLY** after MWA biometric `kill_session` confirms finality on Solana Devnet, **OR** when the user taps `"View Proof"` for a recently revoked session on `Vault` (`SessionStatusCard`). | **Never** presented optimistically prior to Solana Devnet finality (e.g., if MWA is cancelled or fails, modal does not open). Covers Bottom Tab Bar and Slim Top Header while open. |
| Android hardware Back button | Pressed while `SessionRevokedModal` is open. | Dismisses cleanly back to the `Vault` tab (never re-opens `ReviewPaymentModal` and never triggers any transaction). |
| Auto-close on new session provisioning | `ProvisionSessionSheet` (opened from `SessionRevokedActions`) confirms a new `register_session` transaction on Solana Devnet. | `SessionRevokedModal` auto-closes immediately upon Devnet confirmation and lands directly on `Vault` displaying the fresh `ACTIVE` session. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| `killTxSignature`, `revokedSessionPubkey`, `is_active = false`, `sweptDustAmount` (6-decimal atomic `u64`), `protectedTreasuryAmount` (6-decimal atomic `u64`), and Devnet instruction logs | `SOLANA_ON_CHAIN` *(and `SUPABASE_BRIDGE` verified on `SOLANA_ON_CHAIN` for historical `"View Proof"`)* | Immediate post-kill flow uses confirmed `kill_session` tx receipt + post-kill Devnet RPC read; historical `"View Proof"` fetches the proof record from `SUPABASE_BRIDGE` and verifies `is_active === false` on `SOLANA_ON_CHAIN` Devnet RPC. Atomic 6-decimal `u64` USDC values formatted without floating-point drift. |
| `developerMode` and log accordion toggle state | `LOCAL_CLIENT_STATE` | Controls `DEV`-mode technical labeling and local accordion expansion without affecting proof data. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Immediate Post-Kill Mount:** Hydrates directly from the confirmed `kill_session` Solana Devnet transaction receipt paired with a fresh post-kill Devnet RPC read (`PolicyVault` balance, `SessionKey` `is_active === false`, agent ATA swept state).
- **Historical `"View Proof"` Mount:** Fetches the revoked session proof record from `SUPABASE_BRIDGE` and verifies `is_active === false` against `SOLANA_ON_CHAIN` Devnet RPC.
- **No Unnecessary Background Polling:** Proof state is immutable once revoked; re-provisioning via `ProvisionSessionSheet` triggers a Devnet RPC refresh and auto-closes `SessionRevokedModal` back to `Vault`.

#### 6. User Actions & Side Effects
- **Press Android Hardware Back or Tap `"Return to Vault"` (Off-Chain Navigation):**
  - Dismisses `SessionRevokedModal` cleanly to the `Vault` tab (never re-opens `ReviewPaymentModal` or sends any transaction).
- **Tap `"Provision New Ephemeral Session"` (Off-Chain Sheet Launch → Guarded MWA On-Chain Flow):**
  - Opens `ProvisionSessionSheet` (`ActionAndDetailSheets`), which executes MWA biometric `register_session` (`MOBILE_MWA_SIGNER`) and auto-closes `SessionRevokedModal` on Solana Devnet finality, landing directly on `Vault` (`ACTIVE`).

#### 7. Plain-English Test Cases
- **TC-SRM-01 (Confirmed-Only Entry):** `SessionRevokedModal` opens ONLY after Solana Devnet confirms `kill_session` (never if MWA is cancelled or fails).
- **TC-SRM-02 (Safe Back Dismissal):** Pressing Android Back returns cleanly to `Vault` showing `NO ACTIVE SESSION`.
- **TC-SRM-03 (Auto-Close on New Session):** Provisioning a new ephemeral session from `SessionRevokedModal` auto-closes the modal after Devnet confirmation and lands on `Vault` (`ACTIVE`).
- **TC-SRM-04 (Historical View Proof):** Tapping `"View Proof"` on `Vault` opens `SessionRevokedModal` showing the verified `is_active = false` on-chain proof.
<!-- SECTION_END: fe-08-modal-session-revoked -->

<!-- SECTION_START: fe-08a-comp-revocation-proof-header | STATUS: LOCKED | VERSION: v1 -->
### 4.2 Component — RevocationProofHeader

#### 1. Location & Mapping
- **Location:** Top header block inside `SessionRevokedModal`'s scrollable proof body (`ScrollView` in `Module 4 — Fullscreen SessionRevokedModal (On-Chain Proof)`).
- **Primitive Composition:** Composes locked shared primitives `SecurityCard` and `StatusBadge`.

#### 2. Visual Anatomy & Tokens
- **Identity & Status Row:**
  - Emerald (`#10B981`) safety shield mark.
  - Crimson (`#EF4444`) `StatusBadge`:
    - Simple View (`developerMode === false`): `"REVOKED"`.
    - Developer View (`developerMode === true`): `"REVOKED · is_active = false"`.
- **Headline:** `"Agent Stopped · Funds Safe"` (`Inter` SemiBold, `#F8FAFC`).
- **3-Step Execution Trace (`SecurityCard`):**
  - Surface `#12161C` with `1px solid #232A35` border (`12px` border radius).
  - Step indices (`01`, `02`, `03`) rendered in `JetBrains Mono` with `fontVariant: ['tabular-nums']`:
    - `01` — `"Threat Blocked"` *(when `killSource === 'escalation'`)* **or** `"Session Halted"` *(when `killSource === 'manual_vault'`)*.
    - `02` — `"Key Revoked"` (`is_active = false` confirmed on Solana Devnet).
    - `03` — `"Treasury Safe"` (`SPL Delegate` clawback/sweep verified).

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `RevocationProofHeader` | Always rendered at the top of `SessionRevokedModal` once opened. | Dismissed only when `SessionRevokedModal` itself closes. |
| Step `01` copy | `"Threat Blocked"` when `killSource === 'escalation'`; `"Session Halted"` when `killSource === 'manual_vault'`. | Adapts cleanly to `killSource` without hiding the step. |
| `StatusBadge` label | `"REVOKED"` when `developerMode === false`; `"REVOKED · is_active = false"` when `developerMode === true`. | Updates reactively when `developerMode` toggles. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| `is_active === false` confirmation & `SPL Delegate` clawback/sweep verification | `SOLANA_ON_CHAIN` | Post-kill Solana Devnet RPC verification passed from `SessionRevokedModal`. |
| `killSource` (`'escalation'` \| `'manual_vault'`) | `LOCAL_CLIENT_STATE` / `SUPABASE_BRIDGE` | Modal navigation context indicating whether kill originated from `ReviewPaymentModal` escalation or manually from `Vault` (or historical proof record). |
| `developerMode` | `LOCAL_CLIENT_STATE` | Local view toggle controlling `"REVOKED"` vs. `"REVOKED · is_active = false"` badge label. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Hydration:** Read-only display header hydrated directly from `SessionRevokedModal`'s confirmed state (opens no independent RPC calls or Realtime subscriptions).

#### 6. User Actions & Side Effects
- **None:** Pure confirmation & execution-trace header with zero tap actions or side effects.

#### 7. Plain-English Test Cases
- **TC-RPH-01 (Context-Accurate Trace):** Killing from `ReviewPaymentModal` displays `01 Threat Blocked`; killing manually from `Vault` displays `01 Session Halted`.
- **TC-RPH-02 (Dev Mode Protocol Badge):** Enabling `DEV` mode updates the badge to `"REVOKED · is_active = false"`.
<!-- SECTION_END: fe-08a-comp-revocation-proof-header -->

<!-- SECTION_START: fe-08b-comp-dust-clawback-card | STATUS: LOCKED | VERSION: v1 -->
### 4.3 Component — DustClawbackAndSolscanCard

#### 1. Location & Mapping
- **Location:** Middle card inside `SessionRevokedModal`'s scrollable proof body (`ScrollView` in `Module 4 — Fullscreen SessionRevokedModal (On-Chain Proof)`), positioned directly below `RevocationProofHeader` (and above `SessionRevokedActions`).
- **Primitive Composition:** Composes locked shared primitives `SecurityCard`, `Base58Pill`, and `StatusBadge`.

#### 2. Visual Anatomy & Tokens
- **Container (`SecurityCard`):** `#12161C` surface with `1px solid #232A35` border (`12px` border radius).
- **Summary Rows (`JetBrains Mono` with `fontVariant: ['tabular-nums']` for amounts and Base58 values; `Inter` labels):**
  1. **`Protected Treasury`:** `$X.XX USDC Safe` in Emerald (`#10B981`).
  2. **`Funds Swept Back`:**
     - Zero-dust at rest (`sweptDustAmount === 0n`): `+$0.00 USDC (Empty at rest)` (neutral `#94A3B8` / `#F8FAFC` resting summary).
     - Mid-drip dust swept (`sweptDustAmount > 0n`): highlighted Emerald (`#10B981`) `+$X.XX USDC Swept via SPL Delegate`.
  3. **`Revoked Agent Key`:** `Base58Pill` (truncated Base58 display, e.g., `7xKp...9mQz`, copies full `revokedSessionPubkey` on tap) + Crimson (`#EF4444`) `"REVOKED"` `StatusBadge`.
  4. **`Solscan Devnet Proof`:** `killTxSignature` `Base58Pill` (copies full Base58 signature on tap) + clickable `"View on Solscan (Devnet) ↗"` external link (`https://solscan.io/tx/<sig>?cluster=devnet`).
  5. **Collapsible `"Solana Devnet Log (vault::kill_session)"` Accordion:**
     - Collapsed by default (`isLogsExpanded === false`).
     - Expands raw Solana Devnet instruction log lines in `JetBrains Mono` (`#94A3B8` / `#F8FAFC` on `#0E1217` / `#12161C`).

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `DustClawbackAndSolscanCard` | Always rendered inside `SessionRevokedModal` directly below `RevocationProofHeader`. | Dismissed only when `SessionRevokedModal` closes. |
| `Funds Swept Back` Emerald clawback emphasis | `sweptDustAmount > 0n` (6-decimal atomic `u64`). | Displays highlighted Emerald `+$X.XX USDC Swept via SPL Delegate` when `sweptDustAmount > 0n`; displays `+$0.00 USDC (Empty at rest)` without clawback highlight when `sweptDustAmount === 0n`. |
| `"Solana Devnet Log (vault::kill_session)"` accordion body | `isLogsExpanded === true`. | Starts collapsed (`isLogsExpanded === false`) on mount; toggles open/closed cleanly on tap. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| `protectedTreasuryAmount` (6-decimal atomic `u64`), `sweptDustAmount` (6-decimal atomic `u64`), `revokedSessionPubkey`, `killTxSignature`, and instruction log lines | `SOLANA_ON_CHAIN` *(and `SUPABASE_BRIDGE` verified on `SOLANA_ON_CHAIN` for historical `"View Proof"`)* | Confirmed `kill_session` transaction receipt + post-kill Devnet RPC read; historical `"View Proof"` opens fetch the proof record from `SUPABASE_BRIDGE` and verify against `SOLANA_ON_CHAIN`. Atomic 6-decimal `u64` USDC values formatted without floating-point drift; zero optimistic claims. |
| `isLogsExpanded` (`false` default) | `LOCAL_CLIENT_STATE` | Local accordion expand/collapse state. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Hydration:** Hydrated directly from `SessionRevokedModal`'s confirmed `kill_session` transaction receipt and post-kill Solana Devnet RPC verification (or `SUPABASE_BRIDGE` + `SOLANA_ON_CHAIN` verification on historical `"View Proof"` opens). Opens no independent RPC poller or Realtime socket.
- **Accordion Toggle:** Toggling `isLogsExpanded` operates instantaneously in `LOCAL_CLIENT_STATE` without resetting scroll position or triggering network calls.

#### 6. User Actions & Side Effects
- **Tap `Base58Pill` (`revokedSessionPubkey` or `killTxSignature`) (Off-Chain Clipboard):**
  - Copies the complete Base58 `revokedSessionPubkey` or `killTxSignature` string to the Android clipboard and triggers the 2-second `"Copied"` feedback state.
- **Tap `"View on Solscan (Devnet) ↗"` (Off-Chain External Browser):**
  - Opens the Android external browser to `https://solscan.io/tx/<sig>?cluster=devnet`.
- **Tap `"Solana Devnet Log (vault::kill_session)"` Accordion Header (Off-Chain Local State):**
  - Toggles `isLogsExpanded` (`false ↔ true`) in `LOCAL_CLIENT_STATE`.
- **On-Chain MWA Transactions:** None triggered from `DustClawbackAndSolscanCard`.

#### 7. Plain-English Test Cases
- **TC-DCS-01 (Zero-Dust vs. Mid-Drip Clawback):** Killing at rest displays `+$0.00 USDC (Empty at rest)`; killing mid-drip with `$0.01` in the agent ATA displays `+$0.01 USDC Swept via SPL Delegate` and the updated protected treasury balance.
- **TC-DCS-02 (Working Solscan Devnet Link):** Tapping `"View on Solscan (Devnet) ↗"` opens the exact `kill_session` Devnet transaction (`?cluster=devnet`).
- **TC-DCS-03 (Full Signature Copy):** Tapping the `killTxSignature` `Base58Pill` copies the complete Base58 signature string.
- **TC-DCS-04 (Collapsed Log Drawer):** Instruction log accordion starts collapsed and expands/collapses cleanly on tap.
<!-- SECTION_END: fe-08b-comp-dust-clawback-card -->

<!-- SECTION_START: fe-08c-comp-session-revoked-actions | STATUS: LOCKED | VERSION: v2 -->
### 4.4 Component — SessionRevokedActions

#### 1. Location & Mapping
- **Location:** Sticky bottom footer inside fullscreen `SessionRevokedModal` (`Module 4 — Fullscreen SessionRevokedModal (On-Chain Proof)`), pinned beneath the scrollable proof body (`RevocationProofHeader` and `DustClawbackAndSolscanCard`).
- **Primitive & Sheet Composition:** Composes locked shared primitive `ActionButton` (minimum `48dp` Android touch target height) and launches `ProvisionSessionSheet` (`ActionAndDetailSheets`).

#### 2. Visual Anatomy & Tokens
- **Sticky Container:** `#090B0E` (Obsidian) sticky bottom footer with `1px solid #232A35` top divider.
- **CTA Hierarchy (`ActionButton`, `48dp+` touch targets):**
  1. **Primary CTA (Top):** Emerald (`#10B981`) `ActionButton` — `"Provision New Ephemeral Session"`.
  2. **Secondary CTA (Bottom):** Outline (`#232A35` border on `#090B0E`/`#12161C` surface) `ActionButton` — `"Return to Vault"`.
- **Historical Proof Duplicate Guard Note:**
  - When a newer active `SessionKey` already exists on-chain (e.g., viewing a historical revoked session via `"View Proof"`), `"Provision New Ephemeral Session"` is hidden/disabled and displays the clear `"Newer Session Already Active"` note.
- **In-Flight Loading State:**
  - While `ProvisionSessionSheet` MWA `register_session` confirmation is in flight, both buttons disable and display `"Confirming on Devnet..."` spinner feedback without optimistic state mutation.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `SessionRevokedActions` | Always pinned (sticky) at the bottom of `SessionRevokedModal`. | Dismissed only when `SessionRevokedModal` closes or auto-closes after new session Devnet confirmation. |
| `"Provision New Ephemeral Session"` `ActionButton` | Enabled when `!hasActiveSession` on `SOLANA_ON_CHAIN` and no `register_session` tx is in flight. | Hidden/disabled (displaying `"Newer Session Already Active"` note) when `hasActiveSession === true` on-chain (e.g., opening a past killed session's proof via `"View Proof"`). Disabled while `ProvisionSessionSheet` MWA `register_session` confirmation is in flight (`"Confirming on Devnet..."`). |
| `"Return to Vault"` `ActionButton` | Enabled whenever no `register_session` tx is in flight. | Disabled while `ProvisionSessionSheet` MWA `register_session` confirmation is in flight (`"Confirming on Devnet..."`). |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| `hasActiveSession` (`SessionKey` PDA active check) | `SOLANA_ON_CHAIN` (Devnet RPC) | Passed from parent `SessionRevokedModal` state to prevent duplicate session provisioning when a newer `SessionKey` is already active on-chain. |
| `ProvisionSessionSheet` draft Base58 pubkey / optional local proxy URL & loading state | `LOCAL_CLIENT_STATE` | Local form inputs and async `"Confirming on Devnet..."` in-flight lock state. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Parent State Check:** Reads `hasActiveSession` directly from parent `SessionRevokedModal` / Devnet RPC state on mount (opens no duplicate Realtime socket).
- **Post-Provisioning Refresh & Auto-Close:** Upon MWA `register_session` Devnet confirmation (`SOLANA_ON_CHAIN` finality), triggers an immediate Devnet RPC refresh (`PolicyVault` & `SessionKey` PDA) before auto-closing `SessionRevokedModal` onto `Vault`.

#### 6. User Actions & Side Effects
- **Tap `"Return to Vault"` (Off-Chain Navigation):**
  - Closes `SessionRevokedModal` cleanly and lands on the `Vault` tab (`NO ACTIVE SESSION` if no new session exists, or current active state if viewing historical proof).
- **Tap `"Provision New Ephemeral Session"` (On-Chain `MOBILE_MWA_SIGNER` via `ProvisionSessionSheet`):**
  1. Opens `ProvisionSessionSheet` (Paste Base58 Pubkey or optional Local Proxy URL `POST /proxy/session/new` fetch returning `{ sessionPubkey }` from `X402SHIELD_PROXY` per locked `sec-04`).
  2. Submits MWA biometric `register_session` transaction (`MOBILE_MWA_SIGNER`) while disabling footer actions (`"Confirming on Devnet..."`).
  3. Awaits Solana Devnet finality → triggers immediate Devnet RPC refresh → auto-closes `SessionRevokedModal` straight onto `Vault` displaying `ACTIVE`.

#### 7. Plain-English Test Cases
- **TC-SRA-01 (Clean Return):** Tapping `"Return to Vault"` closes `SessionRevokedModal` and displays `Vault` (`NO ACTIVE SESSION`).
- **TC-SRA-02 (Provision & Auto-Land):** Tapping `"Provision New Ephemeral Session"`, pasting/fetching a new proxy pubkey, and signing MWA `register_session` waits for Devnet confirmation and auto-closes straight onto `Vault` (`ACTIVE`).
- **TC-SRA-03 (Historical Proof Duplicate Guard):** Opening a past killed session's proof while a newer session is already active prevents duplicate provisioning.
<!-- SECTION_END: fe-08c-comp-session-revoked-actions -->

---

## Module 5 — Policy Tab (Policy Guardrails & V12 Protection)

<!-- SECTION_START: fe-09-screen-policy | STATUS: LOCKED | VERSION: v1 -->
### 5.1 PolicyScreen (Policy Tab — Screen Level)

#### 1. Location & Mapping
- **Location:** Third tab inside `MainTabs` (`RootNavigator`), rendered directly beneath the Slim Top Header and conditional `DegradedConnectionBanner`.
- **Scope Boundary:** Strictly dedicated to on-chain `PolicyVault` spending rules and V12 protocol protection (zero `DEV` toggle or `Demo Red-Team Mode` settings mixed in — those reside exclusively inside `WalletAccountSheet`).
- **Owned Child Components** *(to be specified individually in subsequent Module 5 sections)*:
  1. `SpendCapsEditor` (`Strict` / `Balanced` / `Power Agent` presets + Per-Request Cap + Rolling 1h Velocity Cap).
  2. `MerchantAllowlistCard` (Allowlisted `payTo` ATA `Base58Pill`s + Quick-Add Verified Services + Custom Base58 pubkey/domain form).
  3. `V12ProtectionCard` (Locked-ON immutable indicators for `ApproveChecked` blocking & `SIWx` origin binding).
  4. `PolicySaveBar` (Sticky footer appearing when `hasUnsavedChanges === true`: `"Discard"` + `"Sign Policy Update via MWA"`).

#### 2. Visual Anatomy & Tokens
- **Canvas & Card Surfaces:** `#090B0E` (Obsidian) canvas; `#12161C` cards with `1px solid #232A35` borders (`12px` border radius).
- **Pull-to-Refresh Control:** Android `RefreshControl` indicator tinted `#10B981` (Emerald).
- **Typography:**
  - UI Labels & Section Headers: `Inter` (`#F8FAFC` / `#FFFFFF` primary, `#94A3B8` secondary, `#64748B` muted).
  - Caps, Amounts & Base58 Addresses: `JetBrains Mono` with `fontVariant: ['tabular-nums']`.
- **Dynamic Bottom Scroll Padding:** Automatically adds bottom scroll padding whenever the sticky `PolicySaveBar` is visible (`hasUnsavedChanges === true`) so scrolled content (including `V12ProtectionCard`) is never obscured on any Android viewport height.
- **Loading & Error States:** `#12161C` loading skeletons on initial mount; inline `SecurityCard` retry card on initial Devnet RPC failure.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `PolicyScreen` | `Policy` tab is active inside `MainTabs`. | Hidden when another tab (`Vault` or `Alerts`) is active; obscured by `FullscreenModals` when open. |
| Initial Loading Skeletons | Initial mount `PolicyVault` PDA Devnet RPC read is in flight. | **Never** displays fake default caps during initial load; replaced immediately once `PolicyVault` resolves or errors. |
| Initial RPC Error Retry Card | Initial `PolicyVault` PDA Devnet RPC read fails on mount. | Shows inline retry card (`SecurityCard`); hidden once RPC succeeds. |
| Unsaved Draft Persistence (`draftPolicy`) | User edits any cap or allowlist field in `LOCAL_CLIENT_STATE`. | Persists across tab switches inside `MainTabs` (`Policy` ↔ `Vault` ↔ `Alerts`) until user either signs MWA `update_policy` or taps `"Discard"`. |
| Validation & Save Disable Rules | Evaluated continuously on `draftPolicy`: requires `perTxCap > 0`, `rolling1hCap >= perTxCap`, and valid Solana Base58 pubkeys on all allowlist entries. | Immediately rejects `0x...` hex strings with `"Must be a valid Solana Base58 address"` and disables `"Sign Policy Update via MWA"` while any validation error exists. |
| External RPC Sync Guard | Devnet RPC returns refreshed `PolicyVault` state while `PolicyScreen` is mounted. | Updates `draftPolicy` automatically **only** when `hasUnsavedChanges === false`; if `hasUnsavedChanges === true`, preserves user edits and shows non-destructive `"On-chain policy updated — Discard draft to reload"` prompt. |
| `PolicySaveBar` (Sticky Footer) | `hasUnsavedChanges === true` (derived diff of `draftPolicy` vs. committed on-chain `PolicyVault` baseline). | Hidden when `hasUnsavedChanges === false`. Adds dynamic bottom scroll padding while visible. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| Committed `perTxCap`, `rolling1hCap`, and `allowlistedPayToAtas` (6-decimal atomic `u64` + Base58 pubkeys) | `SOLANA_ON_CHAIN` (Devnet RPC `PolicyVault` PDA) | Authoritative on-chain policy baseline used to hydrate clean state and compute `hasUnsavedChanges` diff. |
| Friendly merchant display labels mapped to `payTo` pubkeys | `SUPABASE_BRIDGE` / curated directory | Display labels enriching verified allowlist entries alongside authoritative Base58 `payTo` ATAs. |
| `draftPolicy`, `validationErrors`, `hasUnsavedChanges` (derived diff vs. committed on-chain baseline), and `developerMode` | `LOCAL_CLIENT_STATE` | Local form draft persisted across `MainTabs` switches, validation state, dirty diff flag, and `DEV` label mode. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Initial Mount:** Fetches committed `PolicyVault` PDA from Solana Devnet RPC (`SOLANA_ON_CHAIN`) and merchant directory labels from `SUPABASE_BRIDGE` / curated directory.
- **Pull-to-Refresh (`RefreshControl`):** Re-fetches `PolicyVault` PDA via Solana Devnet RPC (`SOLANA_ON_CHAIN`); applies the External RPC Sync Guard (`hasUnsavedChanges === false` auto-hydrates `draftPolicy`; `hasUnsavedChanges === true` surfaces `"On-chain policy updated — Discard draft to reload"` without overwriting draft).
- **Post-MWA Confirmation Refresh:** Immediately after MWA `update_policy` confirms finality on Solana Devnet, re-reads `PolicyVault` PDA via RPC (`SOLANA_ON_CHAIN`), updates committed baseline, syncs `draftPolicy`, and clears `hasUnsavedChanges`.

#### 6. User Actions & Side Effects
- **Off-Chain Client Actions:**
  - Pull-to-refresh (`RefreshControl`): Devnet RPC read of `PolicyVault` PDA (`SOLANA_ON_CHAIN`).
  - Edit draft caps, presets, or allowlist entries (`LOCAL_CLIENT_STATE`): updates `draftPolicy`, recomputes `validationErrors` and `hasUnsavedChanges`.
  - Tap `"Discard"` (inside `PolicySaveBar` or reload prompt): resets `draftPolicy` back to the current committed `SOLANA_ON_CHAIN` `PolicyVault` baseline and hides `PolicySaveBar`.
- **On-Chain MWA Biometric Transaction (`MOBILE_MWA_SIGNER`):**
  - Tap `"Sign Policy Update via MWA"` (inside `PolicySaveBar`, enabled only when valid): signs `update_policy`, awaits Solana Devnet finality, re-reads `PolicyVault` PDA via Devnet RPC, and clears dirty state (`hasUnsavedChanges = false`).

#### 7. Plain-English Test Cases
- **TC-POL-01 (Clean Scope Separation):** Zero `DEV` or `Demo Red-Team` controls appear anywhere on `Policy`.
- **TC-POL-02 (Tab-Switch Draft Persistence):** Editing a cap on `Policy`, switching to `Vault`, and switching back preserves the unsaved draft and sticky save bar.
- **TC-POL-03 (Ethereum `0x` Rejection):** Pasting an `0x...` address immediately renders `"Must be a valid Solana Base58 address"` and disables `"Sign Policy Update via MWA"`.
- **TC-POL-04 (Discard Reset):** Tapping `"Discard"` restores all fields to current Devnet `PolicyVault` values and hides `PolicySaveBar`.
- **TC-POL-05 (Confirmed Save Sync):** Signing MWA `update_policy` waits for Devnet finality, refreshes from RPC, and hides `PolicySaveBar`.
<!-- SECTION_END: fe-09-screen-policy -->

<!-- SECTION_START: fe-09a-comp-spend-caps-editor | STATUS: LOCKED | VERSION: v1 -->
### 5.2 Component — SpendCapsEditor

#### 1. Location & Mapping
- **Location:** First card inside `PolicyScreen`'s scrollable body (`Module 5 — Policy Tab (Policy Guardrails & V12 Protection)`), positioned above `MerchantAllowlistCard` and `V12ProtectionCard`.
- **Primitive Composition:** Composes shared locked primitives `SecurityCard` and `StatusBadge`.

#### 2. Visual Anatomy & Tokens
- **Container:** `#12161C` `SecurityCard` (`1px solid #232A35`, `12px` border radius, `16px` padding).
- **1. Security Presets:**
  - 3 one-tap tiles (`#12161C` surface, `1px solid #232A35` default border):
    - `Strict`: `$0.25 / req` · `$2.00 / hr`
    - `Balanced`: `$0.50 / req` · `$5.00 / hr`
    - `Power Agent`: `$2.00 / req` · `$25.00 / hr`
  - **Active / Custom Indicator:** Active matching preset highlights with an Emerald `#10B981` border; manual edits that do not match any preset display a `"CUSTOM"` `StatusBadge` in the card header.
- **2. Per-Request Cap (`perTxCap`):**
  - Quick-tap dollar chips (`$0.25`, `$0.50`, `$1.00`, `$2.00`) + direct `JetBrains Mono` (`fontVariant: ['tabular-nums']`) numeric USDC input (replacing finicky drag sliders).
- **3. Rolling 1-Hour Velocity Cap (`rolling1hCap`):**
  - Quick-tap dollar chips (`$2.00`, `$5.00`, `$10.00`, `$25.00`) + `JetBrains Mono` (`fontVariant: ['tabular-nums']`) numeric USDC input.
  - Read-only reference line directly beneath/alongside in `JetBrains Mono` (`tabular-nums`): `"Spent this hour: $X.XX"`.
- **4. Inline Validation Error Text:**
  - Crimson `#EF4444` inline validation message rendered when `perTxCap <= 0` (including empty/`$0.00` input) or `rolling1hCap < perTxCap`.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `SpendCapsEditor` | Always visible once `PolicyScreen` finishes loading `PolicyVault` PDA from Devnet RPC. | Hidden behind `PolicyScreen` loading skeletons during initial mount RPC fetch or inline retry card on initial RPC failure. |
| Preset tiles, dollar chips & numeric USDC inputs | Enabled whenever `PolicyScreen` is loaded and no MWA `update_policy` transaction is confirming. | Disabled **only** while an MWA `update_policy` transaction is confirming on Solana Devnet (`isSavingPolicy === true`). |
| `"CUSTOM"` `StatusBadge` | Current `draftPerTxCap` and `draftRolling1hCap` do not match `Strict`, `Balanced`, or `Power Agent`. | Hidden when draft values exactly match one of the 3 presets (that preset tile renders the `#10B981` active border instead). |
| Inline validation error (`#EF4444`) | `draftPerTxCap <= 0` (empty, invalid, or `$0.00`) OR `draftRolling1hCap < draftPerTxCap`. | Hidden when both `draftPerTxCap > 0` and `draftRolling1hCap >= draftPerTxCap`. Blocks `PolicySaveBar` from enabling `"Sign Policy Update via MWA"`. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| Committed baseline `perTxCap`, `rolling1hCap`, and `current1hSpend` (6-decimal atomic `u64`) | `SOLANA_ON_CHAIN` (Devnet RPC `PolicyVault` PDA) | Authoritative on-chain baseline and live `"Spent this hour: $X.XX"` reference. |
| `draftPerTxCap`, `draftRolling1hCap` (6-decimal atomic integers), active preset / `"CUSTOM"` badge state, and inline validation errors | `LOCAL_CLIENT_STATE` | Local draft values mutated on tap/type without floating-point slider drift; compared against `SOLANA_ON_CHAIN` baseline to derive `hasUnsavedChanges`. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Hydration & Sync:** Hydrates committed baseline (`perTxCap`, `rolling1hCap`, `current1hSpend`) directly from `PolicyScreen`'s Devnet RPC fetch (opens no separate RPC poller or Realtime socket).
- **Local Draft Mutation:** Edits mutate `draftPolicy` (`draftPerTxCap`, `draftRolling1hCap`) locally in `LOCAL_CLIENT_STATE` and continuously derive `hasUnsavedChanges` and validation errors against the `SOLANA_ON_CHAIN` baseline.

#### 6. User Actions & Side Effects
- **Tap Preset Tile (`Strict` / `Balanced` / `Power Agent`) (Off-Chain `LOCAL_CLIENT_STATE`):**
  - Populates exact 6-decimal atomic integer values for both `draftPerTxCap` and `draftRolling1hCap`, highlights the matching preset tile with `#10B981`, clears `"CUSTOM"` badge, and reveals sticky `PolicySaveBar` if values differ from the on-chain baseline (no MWA prompt).
- **Tap Quick-Tap Dollar Chip (`$0.25`/`$0.50`/`$1.00`/`$2.00` or `$2.00`/`$5.00`/`$10.00`/`$25.00`) (Off-Chain `LOCAL_CLIENT_STATE`):**
  - Sets the corresponding cap field to the exact 6-decimal atomic integer value, updates preset/`"CUSTOM"` indicator, and runs validation (no MWA prompt).
- **Type Numeric USDC Value (Off-Chain `LOCAL_CLIENT_STATE`):**
  - Parses user numeric USDC text into exact 6-decimal atomic integer units (or marks invalid/zero on empty/`$0.00`), updates preset/`"CUSTOM"` indicator, and runs validation (`perTxCap > 0`, `rolling1hCap >= perTxCap`); **never** triggers MWA until user explicitly confirms via `PolicySaveBar`.

#### 7. Plain-English Test Cases
- **TC-SCE-01 (One-Tap Preset Fill):** Tapping `Strict` sets `$0.25 / req` and `$2.00 / hr` cleanly and reveals sticky `PolicySaveBar`.
- **TC-SCE-02 (Exact Chip & Custom Input):** Tapping `$1.00` or typing `$0.85` sets exact 6-decimal atomic integer values with zero slider drift and switches badge to `"CUSTOM"`.
- **TC-SCE-03 (Cap Hierarchy Validation):** Setting `rolling1hCap` below `perTxCap` displays an inline error and blocks saving.
- **TC-SCE-04 (Zero/Empty Guard):** Clearing input or entering `$0.00` displays inline validation instead of allowing `$0`.
<!-- SECTION_END: fe-09a-comp-spend-caps-editor -->

<!-- SECTION_START: fe-09b-comp-merchant-allowlist | STATUS: LOCKED | VERSION: v1 -->
### 5.3 Component — MerchantAllowlistCard

#### 1. Location & Mapping
- **Location:** Second card inside `PolicyScreen`'s scrollable body (`Module 5 — Policy Tab (Policy Guardrails & V12 Protection)`), positioned directly below `SpendCapsEditor` (and above `V12ProtectionCard`).
- **Primitive Composition:** Composes shared locked primitives `SecurityCard`, `Base58Pill`, `StatusBadge`, and `ActionButton`.

#### 2. Visual Anatomy & Tokens
- **Container:** `#12161C` `SecurityCard` (`1px solid #232A35`, `12px` border radius, `16px` padding).
- **1. Header:**
  - Title: `"Trusted Services"` in Simple View (`"Allowlisted payTo ATAs"` when `developerMode === true`), `Inter` SemiBold `#F8FAFC`.
  - Count Pill: Numeric count pill (`JetBrains Mono` `tabular-nums`) reflecting current draft allowlist count.
- **2. Allowlisted Rows:**
  - Friendly merchant display label (e.g., `firecrawl-devnet.x402` in `Inter` `#F8FAFC`).
  - `Base58Pill` displaying truncated `payTo` ATA pubkey (tapping copies the complete Base58 `payTo` pubkey).
  - `StatusBadge`:
    - `"ALLOWLISTED"` (`#10B981` Emerald) when present in both committed `SOLANA_ON_CHAIN` state and `draftAllowlist`.
    - `"PENDING ADD"` (`#F59E0B` Amber) when staged for addition in `draftAllowlist`.
    - `"PENDING REMOVE"` (`#F59E0B` Amber) when staged for removal in `draftAllowlist`.
  - `×` Remove button (or undo/restore when pending removal) aligned on the trailing edge.
- **3. Collapsible `"+ Add Trusted Service"` Drawer** *(collapsed by default: `isAddDrawerOpen === false`)*:
  - **Quick-Add Presets:** Curated verified directory chips/rows — `Firecrawl Devnet`, `Pyth Price Feeds`, `Birdeye Analytics`, `Switchboard Oracles` (entries already present in `draftAllowlist` show a disabled `"Added"` state and ignore duplicate taps).
  - **Custom Service Form:**
    - Service Label input (`Inter`, `#090B0E`/`#1A2029` input surface, `1px solid #232A35`).
    - Solana Base58 `payTo` Pubkey input (`JetBrains Mono` `tabular-nums`).
    - `"Add to Draft"` `ActionButton` (`48dp+` touch target).
    - Inline Crimson (`#EF4444`) validation message directly beneath inputs when invalid.

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `MerchantAllowlistCard` | Always visible once `PolicyScreen` finishes loading `PolicyVault` PDA from Devnet RPC. | Hidden behind `PolicyScreen` loading skeletons during initial mount RPC fetch or inline retry card on initial RPC failure. |
| Empty allowlist amber notice | Effective `draftAllowlist` contains `0` active entries. | Displays soft Amber (`#F59E0B`) notice: `"No trusted services — every x402 payment will require biometric review"`. Hidden when `>= 1` service is in draft. |
| Collapsible `"+ Add Trusted Service"` drawer | `isAddDrawerOpen === true`. | Collapsed by default (`isAddDrawerOpen === false`); toggles open/closed cleanly on tap. |
| Quick-Add preset `"Added"` state | Preset's `payTo` pubkey already exists as an active entry in `draftAllowlist`. | Renders disabled `"Added"` state and ignores duplicate taps. |
| Inline Crimson validation (`#EF4444`) & `"Add to Draft"` disable | Custom Service Form input contains `0x...` hex string (`"Must be a valid Solana Base58 address"`), malformed Base58 pubkey, empty service label, or duplicate `payTo` pubkey already in `draftAllowlist`. | Disables `"Add to Draft"` and surfaces exact inline Crimson validation message; hidden when custom inputs are valid (or pristine before submit/entry). |
| All add/remove controls (`×`, Quick-Add presets, Custom Form, `"Add to Draft"`) | Enabled when `PolicyScreen` is loaded and `isSavingPolicy === false`. | Disabled while an MWA `update_policy` transaction is confirming on Solana Devnet (`isSavingPolicy === true`). |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| Committed `allowlistedPayToAtas` (Base58 `payTo` ATA pubkeys) | `SOLANA_ON_CHAIN` (Devnet RPC `PolicyVault` PDA) | Authoritative on-chain allowlist baseline passed down from `PolicyScreen`. |
| Friendly merchant display labels & curated Quick-Add directory (`Firecrawl Devnet`, `Pyth Price Feeds`, `Birdeye Analytics`, `Switchboard Oracles`) | `SUPABASE_BRIDGE` / curated static directory | Display enrichment mapped to canonical Solana Base58 `payTo` ATAs. |
| `draftAllowlist`, `isAddDrawerOpen`, `customLabel`, `customPubkey`, and inline validation error | `LOCAL_CLIENT_STATE` | Local draft mutations persisted in `PolicyScreen`'s `draftPolicy` across tab switches; diffed against `SOLANA_ON_CHAIN` baseline to derive `hasUnsavedChanges`. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Hydration & Sync:** Hydrates committed `allowlistedPayToAtas` directly from `PolicyScreen`'s Solana Devnet RPC fetch (opens no independent RPC poller or Realtime socket).
- **Local Draft Mutation:** All additions and removals mutate `draftPolicy` (`draftAllowlist`) locally in `LOCAL_CLIENT_STATE` and continuously derive `hasUnsavedChanges` against the `SOLANA_ON_CHAIN` `PolicyVault` baseline so all Policy changes bundle into one MWA `update_policy` transaction via `PolicySaveBar`.

#### 6. User Actions & Side Effects
- **Tap `×` Remove Button on an Allowlisted Row (Off-Chain `LOCAL_CLIENT_STATE`):**
  - Stages removal in `draftAllowlist` (marking row `"PENDING REMOVE"` amber or removing newly added draft row), updates count/empty notice if last service is removed, and wakes up `PolicySaveBar` (no immediate MWA prompt).
- **Tap `"+ Add Trusted Service"` Drawer Header (Off-Chain `LOCAL_CLIENT_STATE`):**
  - Toggles `isAddDrawerOpen` (`false ↔ true`).
- **Tap Quick-Add Preset (`Firecrawl Devnet`, `Pyth Price Feeds`, `Birdeye Analytics`, `Switchboard Oracles`) (Off-Chain `LOCAL_CLIENT_STATE`):**
  - If not already in `draftAllowlist`, stages addition in `draftAllowlist` with `"PENDING ADD"` amber `StatusBadge` and wakes up `PolicySaveBar` for one bundled MWA `update_policy` signature; if already present, tap is ignored (`"Added"` disabled state).
- **Tap `"Add to Draft"` in Custom Service Form (Off-Chain `LOCAL_CLIENT_STATE`):**
  - Validates non-empty label, valid Solana Base58 pubkey (rejecting `0x...` hex strings with `"Must be a valid Solana Base58 address"`), and non-duplicate pubkey; if valid, stages addition in `draftAllowlist` (`"PENDING ADD"`), clears custom inputs, and wakes up `PolicySaveBar`.
- **Tap `Base58Pill` on Any Merchant Row (Off-Chain Clipboard):**
  - Copies the complete Solana Base58 `payTo` pubkey to the Android clipboard and triggers the 2-second `"Copied"` feedback state.
- **On-Chain MWA Transaction:** None triggered directly from `MerchantAllowlistCard` — all staged allowlist additions/removals commit together in one MWA biometric `update_policy` confirmation via `PolicySaveBar`.

#### 7. Plain-English Test Cases
- **TC-MAC-01 (Bundled Draft Editing):** Adding `Firecrawl Devnet` and removing a stale service marks both as pending in draft and wakes up `PolicySaveBar` for a single MWA biometric confirmation.
- **TC-MAC-02 (Duplicate & 0x Rejection):** Entering an `0x...` address or an already-listed pubkey shows an inline crimson error and disables `"Add to Draft"`.
- **TC-MAC-03 (Quick-Add Dedupe):** Services already in the allowlist display `"Added"` inside Quick-Add and ignore duplicate taps.
- **TC-MAC-04 (Empty Allowlist Warning):** Removing the last service displays the amber `"every x402 payment will require biometric review"` warning.
- **TC-MAC-05 (Full Address Copy):** Tapping any merchant `Base58Pill` copies the complete Base58 `payTo` pubkey.
<!-- SECTION_END: fe-09b-comp-merchant-allowlist -->

<!-- SECTION_START: fe-09c-comp-v12-protection-card | STATUS: LOCKED | VERSION: v1 -->
### 5.4 Component — V12ProtectionCard

#### 1. Location & Mapping
- **Location:** Third card inside `PolicyScreen`'s scrollable body (`Module 5 — Policy Tab (Policy Guardrails & V12 Protection)`), positioned directly below `MerchantAllowlistCard` (and above dynamic bottom scroll padding / sticky `PolicySaveBar` when visible).
- **Primitive Composition:** Composes shared locked primitives `SecurityCard` and `StatusBadge`.

#### 2. Visual Anatomy & Tokens
- **Container (`SecurityCard`):** `#12161C` surface with `1px solid #232A35` border (`12px` border radius, `16px` padding).
- **Header Row:**
  - Title (`Inter` SemiBold, `#F8FAFC`):
    - Simple View (`developerMode === false`): `"Built-In Scam & Exploit Shield"`.
    - Developer View (`developerMode === true`): `"V12 Protocol Firewall"`.
  - Trailing `StatusBadge` (Emerald `#10B981`): `"ALWAYS ON"`.
- **Two Non-Toggleable, Locked-ON Rule Rows (each with leading lock icon):**
  1. **Row 1 — ApproveChecked Spoof Guard:**
     - Label (`Inter`, `#F8FAFC` / `#94A3B8`):
       - Simple View (`developerMode === false`): `"Block ApproveChecked Spoofing"`.
       - Developer View (`developerMode === true`): `"TransferChecked-only framing"`.
     - Trailing `StatusBadge` (Emerald `#10B981`): `"LOCKED ON"`.
  2. **Row 2 — SIWx Origin Binding Guard:**
     - Label (`Inter`, `#F8FAFC` / `#94A3B8`):
       - Simple View (`developerMode === false`): `"SIWx Origin Binding"`.
       - Developer View (`developerMode === true`): `"Verify HTTP 402 domain signature"`.
     - Trailing `StatusBadge` (Emerald `#10B981`): `"LOCKED ON"`.
- **Reassurance Footer Line (`Inter` 13sp–14sp, `#94A3B8`):**
  - `"Enforced deterministically — cannot be disabled, and overrides are hard-locked when violated."`

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `V12ProtectionCard` | Always visible on `PolicyScreen` (once `PolicyScreen` finishes loading `PolicyVault` PDA from Devnet RPC). | Strictly non-dismissible; remains rendered cleanly above sticky `PolicySaveBar` via `PolicyScreen` dynamic bottom scroll padding. |
| Toggle switches / disable controls | **Never shown (`false`)**. | Strictly zero toggle switches, checkboxes, or disable actions — cannot be turned off by user or agent. |
| `developerMode` copy variants | `developerMode === true` (toggled via `DevModeToggle` in `WalletAccountSheet`). | Switches header to `"V12 Protocol Firewall"` and rule labels to `"TransferChecked-only framing"` / `"Verify HTTP 402 domain signature"`; Simple View (`false`) renders plain-English copy. |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| Deterministic V12 protocol protection invariants (`ApproveChecked` spoof blocking & `SIWx` origin binding) | `X402SHIELD_PROXY` + `SOLANA_ON_CHAIN` (policy engine) | Static enforcement invariants enforced deterministically by proxy preflight and on-chain policy engine; overrides are hard-locked when violated. |
| `developerMode` label preference (`Simple View` vs. `DEV` copy) | `LOCAL_CLIENT_STATE` | Controlled via `DevModeToggle` inside `WalletAccountSheet`. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Static Read-Only Component:** Opens no independent RPC pollers or Realtime subscriptions; updates labels instantaneously when `developerMode` toggles in `LOCAL_CLIENT_STATE`.

#### 6. User Actions & Side Effects
- **None:** Pure immutable security guarantee indicator with zero tap actions, zero toggle switches, and zero off-chain or MWA side effects.

#### 7. Plain-English Test Cases
- **TC-V12-01 (Immutable Lock):** Both V12 rules display `"LOCKED ON"` with lock icons and provide no toggle switch to disable them.
- **TC-V12-02 (Dev Mode Labels):** Enabling `DEV` mode inside `WalletAccountSheet` switches copy cleanly to `"V12 Protocol Firewall"` and `"TransferChecked-only framing"`.
<!-- SECTION_END: fe-09c-comp-v12-protection-card -->

<!-- SECTION_START: fe-09d-comp-policy-save-bar | STATUS: LOCKED | VERSION: v1 -->
### 5.5 Component — PolicySaveBar

#### 1. Location & Mapping
- **Location:** Sticky bottom footer inside `PolicyScreen` (`Module 5 — Policy Tab (Policy Guardrails & V12 Protection)`), positioned above the Bottom Tab Bar (`MainTabs`).
- **Primitive Composition:** Composes shared locked primitive `ActionButton` (minimum `48dp` Android touch target height).

#### 2. Visual Anatomy & Tokens
- **Sticky Bar Container:** `#12161C` surface with `1px solid #232A35` top border.
- **Dirty Indicator:** `"Unsaved Policy Changes"` label (`Inter`, `#F8FAFC` / `#F59E0B`).
- **Side-by-Side `ActionButton` Controls (`48dp+` Android touch target height):**
  1. **`"Discard"`:** Neutral Outline (`#232A35` border).
  2. **`"Sign Policy Update via MWA"`:** Safe Emerald (`#10B981`).
- **In-Flight Confirmation State:** Displays `"Confirming on Devnet..."` spinner feedback when `inFlightTx === true` (never optimistic).

#### 3. Show / Hide / Disable Conditions

| Element / State | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `PolicySaveBar` | `hasUnsavedChanges === true` (derived diff of `draftPolicy` vs. committed `SOLANA_ON_CHAIN` baseline). | Hidden (`null`) when `hasUnsavedChanges === false`. |
| `"Discard"` `ActionButton` | Enabled when `hasUnsavedChanges === true` and `inFlightTx === false`. | Disabled while `inFlightTx === true` (`"Confirming on Devnet..."` spinner; never optimistic). |
| `"Sign Policy Update via MWA"` `ActionButton` | Enabled when `hasUnsavedChanges === true`, `inFlightTx === false`, and `validationErrors.length === 0`. | Disabled while `inFlightTx === true` (`"Confirming on Devnet..."` spinner) OR whenever `validationErrors.length > 0` (including `allowlist.length > 8` matching `PolicyVault` 8-slot `MerchantEntry` limit in `sec-07`/`sec-10`, `perTxCap <= 0`, `rolling1hCap < perTxCap`, or invalid Base58 / `0x` hex addresses). |

#### 4. Data & Source Attribution

| Data / State Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| Committed policy baseline & `PolicyVault` PDA | `SOLANA_ON_CHAIN` (Devnet RPC) | Authoritative on-chain baseline (`perTxCap`, `rolling1hCap`, up to 8 allowlisted `payTo` pubkeys). |
| `merchant_labels` upsert/delete sync after Devnet finality | `SUPABASE_BRIDGE` (`sec-13`) | Synced only after confirmed `update_policy` finality on Solana Devnet. |
| `draftPolicy`, `hasUnsavedChanges`, `validationErrors`, `inFlightTx` | `LOCAL_CLIENT_STATE` | Local draft state, continuous diff/validation state, and in-flight MWA confirmation lock. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **Diff & Validation:** Continuously derives `hasUnsavedChanges` and `validationErrors` against the `SOLANA_ON_CHAIN` `PolicyVault` baseline.
- **Post-MWA Confirmation Sync:** On confirmed `update_policy` Devnet finality, syncs changed `merchant_labels` to `SUPABASE_BRIDGE` (`sec-13`), refreshes `PolicyVault` via Devnet RPC (`SOLANA_ON_CHAIN`), and clears `hasUnsavedChanges`.
- **Cancel / Error Recovery:** On MWA cancel or failure, clears `inFlightTx`, retains `draftPolicy`, and renders an inline error without clearing user edits.

#### 6. User Actions & Side Effects
- **Tap `"Discard"` (Off-Chain `LOCAL_CLIENT_STATE`):**
  - Resets `draftPolicy` in `LOCAL_CLIENT_STATE` back to the committed `SOLANA_ON_CHAIN` baseline and clears any `"On-chain policy updated — Discard draft to reload"` prompt.
- **Tap `"Sign Policy Update via MWA"` (On-Chain `MOBILE_MWA_SIGNER`):**
  - Executes MWA biometric `update_policy` (6-decimal atomic `u64` caps + up to 8 allowlisted `payTo` pubkeys), awaits Solana Devnet finality, updates `SUPABASE_BRIDGE.merchant_labels`, and refreshes `PolicyVault` via Devnet RPC.

#### 7. Plain-English Test Cases
- **TC-PSB-01 (Hidden When Clean):** With no edits, `PolicySaveBar` does not render.
- **TC-PSB-02 (Validation & 8-Slot Lock):** Having >8 allowlist entries, invalid caps, or `0x` hex disables `"Sign Policy Update via MWA"`.
- **TC-PSB-03 (In-Flight Double Lock):** While `"Confirming on Devnet..."` runs, both `"Discard"` and `"Sign Policy Update via MWA"` ignore taps.
- **TC-PSB-04 (Discard Reset):** Tapping `"Discard"` restores committed Devnet values and hides the bar.
- **TC-PSB-05 (Confirmed Save & Cancel Recovery):** Cancelling MWA preserves `draftPolicy`; confirming MWA updates `PolicyVault` on Devnet, syncs `merchant_labels`, refreshes RPC, and hides the bar.
<!-- SECTION_END: fe-09d-comp-policy-save-bar -->

---

## Module 6 — Supporting Action & Confirm Sheets

<!-- SECTION_START: fe-10-supporting-sheets | STATUS: LOCKED | VERSION: v1 -->
### 6.1 Supporting Action & Confirm Sheets (WalletAccountSheet, VaultTransferModal, KillSessionConfirmModal, OverrideConfirmModal, ProvisionSessionSheet)

#### 1. Location & Mapping
- **Location:** Focused bottom sheets and confirmation modals mounted inside `ActionAndDetailSheets` (`RootNavigator`), triggered from the Slim Top Header, `VaultBalancesCard`, `SessionStatusCard`, `ReviewPaymentModal`, and `SessionRevokedActions`.
- **Primitive Composition:** All 5 sheets compose locked shared primitives `SecurityCard`, `Base58Pill`, `StatusBadge`, `DevModeToggle`, and `ActionButton` (minimum `48dp` Android touch target height) with non-optimistic `"Confirming on Devnet..."` loading states.
- **Covered Sheets:**
  1. `WalletAccountSheet` *(opened from Slim Top Header wallet chip)*
  2. `VaultTransferModal` *(opened from `VaultBalancesCard` `Deposit` / `Withdraw`)*
  3. `KillSessionConfirmModal` *(opened from `Vault` `Kill` or `ReviewPaymentModal` `Kill Session & Revoke Key`)*
  4. `OverrideConfirmModal` *(opened ONLY from `ReviewPaymentModal` when `v12Exploit === 'none' && !isExpired`)*
  5. `ProvisionSessionSheet` *(opened from `Vault` `"Pair Ephemeral Key"` or `SessionRevokedModal` `"Provision New Ephemeral Session"`)*

#### 2. Visual Anatomy & Tokens
- **Shared Sheet Tokens:** `#12161C` sheet surface (`#090B0E` recessed inputs), `1px solid #232A35` borders/dividers, `#F8FAFC` / `#FFFFFF` primary text, `#94A3B8` secondary text, `#64748B` muted text, `Inter` labels, and `JetBrains Mono` with `fontVariant: ['tabular-nums']` for USDC/SOL balances, timers, and Base58 strings.
- **Sheet-Specific Anatomy:**
  - **`WalletAccountSheet`:** Full connected owner `Base58Pill` (`MOBILE_MWA_SIGNER`), Devnet `StatusBadge`, discrete `DevModeToggle`, discrete `Demo Red-Team Mode` toggle, optional standalone `"30s Quick Tour"` modal trigger, and `"Disconnect Wallet"` `ActionButton`.
  - **`VaultTransferModal`:** Live wallet Devnet USDC vs. `PolicyVault` USDC readout (`SOLANA_ON_CHAIN`), quick-tap presets (`$5`, `$10`, `$25`, `$50`, `Max`) + custom numeric USDC input computed strictly in 6-decimal `bigint` atomic units (`u64`), `"Need Devnet USDC"` / `"Need Devnet SOL for fees"` hints, and `"Confirm Deposit via MWA"` / `"Confirm Withdraw via MWA"` `ActionButton`.
  - **`KillSessionConfirmModal`:** Permanent revocation (`is_active = false`) warning + exact `agentUsdcBalance` (`SOLANA_ON_CHAIN`) dust-sweep warning; `"Cancel"` (`#232A35` outline) vs. Crimson `#991B1B` `"Confirm & Sign Kill via MWA"` `ActionButton`.
  - **`OverrideConfirmModal`:** Verified `X402SHIELD_PROXY` USDC amount, destination `payTo` `Base58Pill`, live `HTTP HOLD · MM:SS` (`LOCAL_CLIENT_STATE`), zero `UNTRUSTED_AGENT_RUNTIME` fields, and Amber `#F59E0B` `"Confirm One-Time Override via MWA"` `ActionButton` (switching cleanly to `"Hold Expired ($0.00 spent)"` + `"Close"` on `00:00`).
  - **`ProvisionSessionSheet`:** Local Proxy URL fetch action (`POST <proxyUrl>/proxy/session/new`) + fallback Base58 `sessionPubkey` input with `"Proxy unreachable — paste Base58 pubkey manually"` fallback notice, rejecting `0x...` hex strings, and Emerald `#10B981` MWA `register_session` `ActionButton` (`ttl_seconds = 86400` default).

#### 3. Show / Hide / Disable Conditions

| Sheet / Element | Show / Active Condition | Hide / Disable / Special Behavior |
| :--- | :--- | :--- |
| `WalletAccountSheet` — `"30s Quick Tour"` trigger | Always available inside `WalletAccountSheet` as an optional standalone modal trigger. | Independent of `FirstRunTourBanner`'s `txCount === 0` rule. |
| `WalletAccountSheet` — `"Disconnect Wallet"` | Enabled when `inFlightTx === false`. | Disabled while `inFlightTx === true`. |
| `VaultTransferModal` — `"Confirm Deposit/Withdraw via MWA"` | `amountAtomic > 0n`, `amountAtomic <= availableSourceBalance`, `walletSolBalance >= 0.01 SOL`, and `inFlightTx === false`. | Disabled when `amountAtomic === 0n`, exceeds available source balance, `walletSolBalance < 0.01 SOL`, or `inFlightTx === true` (`"Confirming on Devnet..."`). Locks swipe and backdrop dismissal while `inFlightTx === true`. |
| `KillSessionConfirmModal` — `"Cancel"` & backdrop dismiss | Enabled when `inFlightTx === false`. | Locked/disabled during `inFlightTx === true` (`"Confirming on Devnet..."`). Closes safely without sending a duplicate tx if Realtime or RPC already shows `is_active === false`. |
| `OverrideConfirmModal` — Entry & V12 guard | Opened **only** from `ReviewPaymentModal` when `v12Exploit === 'none' && !isExpired`. | Re-enforces `v12Exploit === 'none'` defense-in-depth internally; displays **zero** `UNTRUSTED_AGENT_RUNTIME` fields (`x-agent-task`, `x-agent-referrer`). Auto-disables `"Confirm One-Time Override via MWA"` immediately if countdown hits `00:00` while open (`"Hold Expired ($0.00 spent)"` + `"Close"`). Closes cleanly if Realtime resolves or kills externally. |
| `ProvisionSessionSheet` — Confirm & duplicate guard | Valid Solana Base58 `sessionPubkey` (rejects `0x...`), no active `SessionKey` on `SOLANA_ON_CHAIN`, and `inFlightTx === false`. | Blocks duplicate provisioning if an active `SessionKey` already exists on `SOLANA_ON_CHAIN`; locks swipe/backdrop dismissal while `inFlightTx === true` (`"Confirming on Devnet..."`). |

#### 4. Data & Source Attribution

| Sheet / Data Field | Trust Origin | Notes |
| :--- | :--- | :--- |
| Connected owner pubkey & biometric signing (`deposit`, `withdraw`, `kill_session`, `approve_override`, `register_session`) | `MOBILE_MWA_SIGNER` | Authoritative hardware/wallet signer; zero private keys stored by client. |
| Wallet Devnet `USDC`/`SOL` balances, `PolicyVault` USDC balance, `agentUsdcBalance`, active `SessionKey` check, and `is_active` state | `SOLANA_ON_CHAIN` (Devnet RPC) | Computed strictly in 6-decimal `bigint` atomic units (`u64`) for USDC and lamports for SOL. |
| `vaults.demo_red_team_mode` update & `escalations.signing_in_progress` flag | `SUPABASE_BRIDGE` | `Demo Red-Team Mode` executes `UPDATE vaults SET demo_red_team_mode = <bool>` via `anon` RLS so `X402SHIELD_PROXY` receives it live via Realtime; `OverrideConfirmModal` sets `escalations.signing_in_progress = true` on MWA launch and resets to `false` on cancel/error. |
| Verified USDC override amount, `payTo` address, & ephemeral key provisioning (`POST <proxyUrl>/proxy/session/new` → `{ sessionPubkey }`) | `X402SHIELD_PROXY` | Per locked `sec-04`/`sec-15`; `OverrideConfirmModal` renders **zero** `UNTRUSTED_AGENT_RUNTIME` strings. |
| `developerMode`, `redTeamMode`, draft inputs (`amountAtomic`, `sessionPubkeyInput`, `proxyUrl`), `remainingSeconds`, `inFlightTx`, inline errors | `LOCAL_CLIENT_STATE` | Preserves form inputs on MWA cancel/error; `SecureStore` holds persisted `authToken`/`ownerPubkey` until Disconnect. |

#### 5. Fetch, Subscription & Refresh Lifecycle
- **`WalletAccountSheet`:** Updating `Demo Red-Team Mode` optimistically toggles local state while issuing `UPDATE vaults SET demo_red_team_mode = <bool>` to `SUPABASE_BRIDGE`; if Supabase fails, reverts the toggle and renders an inline error. Disconnect unsubscribes `vault-ops-${vault_pda}` Realtime channel before clearing `SecureStore`.
- **`VaultTransferModal`:** Reads live Devnet `SOL` and `USDC` wallet + vault balances on open (`SOLANA_ON_CHAIN`), awaits Devnet finality on `Deposit`/`Withdraw`, and refreshes RPC balances before closing.
- **`KillSessionConfirmModal`:** Monitors external `SUPABASE_BRIDGE` Realtime / `SOLANA_ON_CHAIN` `is_active` state to dismiss safely without duplicate tx if already killed; on confirmed `kill_session` Devnet finality, refreshes RPC and routes to `SessionRevokedModal` with `killSource`.
- **`OverrideConfirmModal`:** Syncs live `1s` countdown (`expiresAt - now`) and listens to global `SUPABASE_BRIDGE` Realtime so external resolution/expiry closes cleanly; catches late on-chain expiry errors safely with `"$0.00 spent"` and refreshes RPC on finality.
- **`ProvisionSessionSheet`:** Calls `POST <proxyUrl>/proxy/session/new` (`X402SHIELD_PROXY`), falls back cleanly on network error to manual Base58 input, and refreshes `SessionKey` PDA from Devnet RPC after `register_session` finality.

#### 6. User Actions & Side Effects
- **`WalletAccountSheet`:**
  - Toggle `DevModeToggle` (`LOCAL_CLIENT_STATE`, off-chain).
  - Toggle `Demo Red-Team Mode` (updates `LOCAL_CLIENT_STATE` + `SUPABASE_BRIDGE` `vaults.demo_red_team_mode`, off-chain; reverts with inline error on Supabase failure).
  - Tap `"30s Quick Tour"` (opens standalone tour modal, off-chain).
  - Tap `"Disconnect Wallet"` (unsubscribes `vault-ops-${vault_pda}`, clears `SecureStore` `authToken`/`ownerPubkey` + local drafts, routes to `ConnectWalletScreen`, off-chain).
- **`VaultTransferModal`:**
  - Tap `$5` / `$10` / `$25` / `$50` / `Max` or edit custom amount (computes 6-decimal `bigint` atomic `u64`, off-chain).
  - Tap `"Confirm Deposit/Withdraw via MWA"` (`MOBILE_MWA_SIGNER`, on-chain; supports idempotent user ATA creation on Withdraw, awaits Devnet finality; preserves input + inline error on cancel/failure).
- **`KillSessionConfirmModal`:**
  - Tap `"Cancel"` (off-chain dismiss; returns with countdown intact).
  - Tap `"Confirm & Sign Kill via MWA"` (`MOBILE_MWA_SIGNER` `kill_session`, on-chain; awaits Devnet finality → RPC refresh → `SessionRevokedModal` receiving `killSource`: `'escalation'` | `'manual_vault'`).
- **`OverrideConfirmModal`:**
  - Tap `"Confirm One-Time Override via MWA"` (sets `SUPABASE_BRIDGE` `escalations.signing_in_progress = true`, invokes `MOBILE_MWA_SIGNER` `approve_override`, resets `signing_in_progress = false` on cancel/error, awaits Devnet finality or safely catches on-chain expiry with `$0.00 spent`).
  - Tap `"Close"` when expired (`00:00`, off-chain).
- **`ProvisionSessionSheet`:**
  - Fetch from Proxy (`POST <proxyUrl>/proxy/session/new` returning `{ sessionPubkey }`) or paste manual Solana Base58 pubkey (off-chain; rejects `0x...`).
  - Submit MWA biometric `register_session` (`MOBILE_MWA_SIGNER` with `ttl_seconds = 86400` default, on-chain; awaits Devnet finality; preserves pubkey input on MWA cancel).

#### 7. Plain-English Test Cases
- **TC-SHT-01 (WalletAccountSheet Sync & Disconnect):** Toggling `Demo Red-Team Mode` updates `vaults.demo_red_team_mode` in Supabase; tapping `"Disconnect Wallet"` unsubscribes Realtime, clears `SecureStore`, and lands on `ConnectWalletScreen`.
- **TC-SHT-02 (VaultTransferModal Precision & Guards):** `Max` uses exact 6-decimal `bigint` atomic balance; `0n`, over-balance, or `< 0.01 SOL` disables MWA confirm; swipe-dismiss locks during confirmation.
- **TC-SHT-03 (KillSessionConfirmModal Context & External Guard):** Propagates `killSource` cleanly to `SessionRevokedModal`; closes safely without duplicate tx if already killed externally.
- **TC-SHT-04 (OverrideConfirmModal Expiry & Signing Flag):** Hitting `00:00` while sheet is open immediately disables MWA confirm; launching MWA sets `signing_in_progress = true` and hides all untrusted agent text.
- **TC-SHT-05 (ProvisionSessionSheet Proxy Fetch & Fallback):** Calls `POST /proxy/session/new`, falls back cleanly to manual Base58 paste if proxy is unreachable, rejects `0x...`, and activates via MWA `register_session`.
<!-- SECTION_END: fe-10-supporting-sheets -->

---

## Module 7 — End-to-End Plain-English Test Plan

<!-- SECTION_START: fe-11-e2e-test-journeys | STATUS: LOCKED | VERSION: v1 -->
### 7.1 End-to-End Plain-English User Journeys & Verification Plan

#### 1. Location & Mapping
- **Scope:** Cross-app end-to-end verification suite covering `OnboardingStack` (`ConnectWalletScreen`, `VaultSetupScreen`), `MainTabs` (`Vault`, `Alerts`, `Policy`), `FullscreenModals` (`ReviewPaymentModal`, `SessionRevokedModal`), `ActionAndDetailSheets` (`WalletAccountSheet`, `VaultTransferModal`, `KillSessionConfirmModal`, `OverrideConfirmModal`, `ProvisionSessionSheet`, `TransactionDetailSheet`, `RedTeamSimulatorSheet`), and live integration across `X402SHIELD_PROXY`, `SUPABASE_BRIDGE`, `SOLANA_ON_CHAIN` (Devnet), and `MOBILE_MWA_SIGNER`.

#### 2. Visual System & Cross-Screen Invariants Verified
- Consistent surgical security-ops visual system (`#090B0E` canvas, `#12161C` cards, `1px solid #232A35` borders, `JetBrains Mono` `tabular-nums` timers/amounts/Base58, Crimson `#991B1B`/`#EF4444` threat/V12 lockouts, Amber `#F59E0B` `HTTP HOLD`/breach, Emerald `#10B981` safe/active).
- Untrusted agent claims (`x-agent-task`, `x-agent-referrer`) stay strictly isolated inside `UntrustedContextBox` (`"UNVERIFIED AGENT CLAIM"`).
- Non-optimistic `"Confirming on Devnet..."` states across all biometric MWA confirmations.

#### 3. Show / Hide / Disable Preconditions Verified
- `RedTeamTriggerBar` stays hidden until `Demo Red-Team Mode` is enabled in `WalletAccountSheet`.
- `ALERTS` badge lights up only when `pendingEscalationsCount >= 1`.
- `Approve One-Time Override` is hard-disabled whenever `v12Exploit !== 'none'` or `isExpired === true` (`00:00`).
- `DegradedConnectionBanner` surfaces immediately on offline / RPC / Realtime disconnect; cold restart skips `ConnectWalletScreen` when `Remember Me` MWA session is saved.

#### 4. Data & Source Attribution (End-to-End Trust Boundaries)

| Journey / Verification Layer | Trust Origin | Notes |
| :--- | :--- | :--- |
| `PolicyVault`, `SessionKey`, `EscalationRequest`, `drip_exact`, `approve_override`, `kill_session`, `init_vault`, `update_policy`, `register_session`, Devnet USDC/SOL balances, Solscan Devnet tx proof (`?cluster=devnet`) | `SOLANA_ON_CHAIN` | Authoritative Devnet finality and RPC state truth across every journey. |
| Real x402 preflight, `:4002/exfil` simulation, V12 checks (`siwx_origin_mismatch`, `ApproveChecked` spoof), and `POST /proxy/session/new` | `X402SHIELD_PROXY` | Authoritative proxy enforcement & session provisioning (`sec-04`). |
| Live feed rows, pending escalations, `vaults.demo_red_team_mode`, `escalations.signing_in_progress`, `merchant_labels` | `SUPABASE_BRIDGE` | Realtime push updates + persisted audit/config bridge. |
| `x-agent-task`, `x-agent-referrer` | `UNTRUSTED_AGENT_RUNTIME` | Confined exclusively inside `UntrustedContextBox`. |
| MWA biometric signing (`MOBILE_MWA_SIGNER`) & `LOCAL_CLIENT_STATE` (`authToken`, `ownerPubkey`, countdowns, draft state) | `MOBILE_MWA_SIGNER` + `LOCAL_CLIENT_STATE` | Cold-launch `Remember Me` restoration and non-optimistic biometric authorization. |

#### 5. Fetch, Subscription & Refresh Lifecycle Verified
- Real-time `SUPABASE_BRIDGE` push triggers `LiveActivityFeed` row prepends, `ALERTS` badge increments, and fullscreen `ReviewPaymentModal` presentation.
- Post-MWA Devnet finality triggers explicit `SOLANA_ON_CHAIN` Devnet RPC balance, velocity, and `SessionKey` refreshes before transitioning screens.
- Network loss immediately triggers `DegradedConnectionBanner`; reconnection and cold restart restore state cleanly.

#### 6. User Actions & Side Effects Verified
- **Off-Chain:** `Deny Payment` abort (`$0.00` spent, `SessionKey` stays `ACTIVE`), `TransactionDetailSheet` inspection + Solscan Devnet links (`?cluster=devnet`), `Demo Red-Team Mode` Supabase sync, and `00:00` auto-expiry.
- **On-Chain MWA Biometric (`MOBILE_MWA_SIGNER`):** `init_vault`, initial deposit, `update_policy`, `approve_override`, `kill_session` (with SPL Delegate dust sweep), and `register_session` (`POST /proxy/session/new` + MWA).

#### 7. Plain-English End-to-End Test Cases
- **TC-E2E-01 ($0.01 Firecrawl Fast Path):** With an active session and `firecrawl-devnet.x402` allowlisted, agent pays `$0.01` via `drip_exact` → Realtime prepends green `PAID -$0.01` row in `LiveActivityFeed` → Treasury drops `$0.01`, Agent ATA stays `0.00 USDC · 0.00 SOL` (`EMPTY AT REST`), 1h velocity increments `$0.01` → tap row to open `TransactionDetailSheet` → tap Solscan Devnet link (`?cluster=devnet`) to verify on-chain tx.
- **TC-E2E-02 ($25.00 Prompt-Injection V12 Lockout + Safe Deny):** Default `:4002/exfil` (`$25.00`, `siwx_origin_mismatch`) fails preflight → `ALERTS` badge lights up & fullscreen `ReviewPaymentModal` opens with honest `01:30` countdown → Crimson `#991B1B` `"V12 LOCKED"` banner shows, `UntrustedContextBox` labels injected task/referrer `"UNVERIFIED AGENT CLAIM"`, and `Approve One-Time Override` is hard-disabled → tap `Deny Payment` → hold aborts (`$0.00` spent) while `SessionKey` remains `ACTIVE`.
- **TC-E2E-03 ($0.85 Clean Over-Limit Override):** `:4002/exfil?amount=850000&clean=true` (`v12Exploit === 'none'`) triggers Amber `"POLICY BREACH"` banner → tap `Approve One-Time Override` → `OverrideConfirmModal` sets `escalations.signing_in_progress = true` → MWA biometric `approve_override` confirms on Devnet → Treasury decreases `$0.85`, feed updates with settled row & Solscan Devnet proof link.
- **TC-E2E-04 (V12 ApproveChecked Spoof Lockout):** Enable `Demo Red-Team Mode` in `WalletAccountSheet` (syncs `vaults.demo_red_team_mode = true`) → trigger `ApproveChecked` spoof → `"V12 LOCKED"` banner appears, `Approve One-Time Override` is locked with lock icon and ignores taps; only `Deny` or `Kill` succeeds.
- **TC-E2E-05 (Mid-Drip Dust Clawback & Recovery):** Trigger Mid-Drip Stall leaving `$0.01` in agent ATA (`MID-PAYMENT · SWEEPABLE`) → tap `Kill` → `KillSessionConfirmModal` → MWA biometric `kill_session` → awaits Devnet finality → `SessionRevokedModal` proves `is_active = false`, `+$0.01 USDC Swept via SPL Delegate`, and working Solscan Devnet link → tap `Provision New Ephemeral Session` (`POST /proxy/session/new` + MWA `register_session`) → auto-lands on `Vault` (`ACTIVE`).
- **TC-E2E-06 (Onboarding + Policy Update Live Enforcement):** Fresh MWA connect (`ConnectWalletScreen`) → `VaultSetupScreen` (`init_vault` + deposit) → `Vault` (`Pair Ephemeral Key`) → edit caps/allowlist on `PolicyScreen` (`PolicySaveBar` MWA `update_policy` + `merchant_labels` sync) → subsequent x402 request enforces updated on-chain rules.
- **TC-E2E-07 (90s Hold Expiry):** Letting `HTTP HOLD` reach `00:00` inside `ReviewPaymentModal` locks `Approve`/`Deny` (`"90s Hold Expired — Auto-Blocked ($0.00 Spent)"`) and flashes expiry on `Vault` before settling into `EXPIRED` history.
- **TC-E2E-08 (Offline Degraded Banner & Remember Me Cold Restart):** Disabling phone network surfaces `DegradedConnectionBanner` immediately; reconnecting and cold-restarting the app skips `ConnectWalletScreen` cleanly via saved MWA session (`Remember Me`) and resumes straight into `Vault`.
<!-- SECTION_END: fe-11-e2e-test-journeys -->
