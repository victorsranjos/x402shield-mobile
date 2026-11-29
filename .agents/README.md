# x402Shield Mobile — Workspace Agent & Skill Setup

This workspace includes **two opt-in planning teams** designed to help you collaboratively design and lock down **x402Shield Mobile** without interfering with normal coding sessions later.

## Why They Stay Quiet During Coding
- None of these instructions live in `GEMINI.md` or `AGENTS.md` (always-on rules).
- Both main planning companions live in `.agents/skills/*/SKILL.md` (progressive disclosure: **dormant** until you explicitly ask for them).
- All helper subagents live in `.agents/agents/*.md` with `subagent: true` and `mainAgent: false`, so they only run when explicitly delegated to.

---

## Team 1: Data & Backend Architecture Planning

### How to Activate
- **In Any Regular Chat (Easiest)**: *"Let's use the data planning agent."*
- **Hard Tool-Enforced Read-Only Persona**: Launch as `data-planning-companion` (`.agents/agents/data-planning-companion.md`), which omits `write_file`, `edit_file`, and `run_command`.

### Cast of Characters
| Component | Type | Path | Job | Can Edit Spec? |
| :--- | :--- | :--- | :--- | :---: |
| **`data-planning-agent`** | Skill (Main POC) | `.agents/skills/data-planning-agent/SKILL.md` | Conversational architecture companion & teacher; explains Web2 + Solana in plain English, pauses for check-ins, challenges ideas, and orchestrates subagents. | **No** |
| **`data-planning-companion`** | Standalone Main Agent (Optional) | `.agents/agents/data-planning-companion.md` | Same POC persona as above, with platform-level tool restriction (no write/edit tools). | **No (hard-blocked)** |
| **`spec-scribe`** | Subagent | `.agents/agents/spec-scribe.md` | Sole surgical writer of `docs/architecture/DATA_AND_INTERFACE_SPEC.md` and `docs/architecture/DECISIONS_LOCKED.json`. Refuses to modify `LOCKED` sections without explicit `REOPEN_CONFIRMED: true`. | **Yes (sole writer)** |
| **`trust-boundary-auditor`** | Subagent | `.agents/agents/trust-boundary-auditor.md` | Read-only security & consistency critic. Checks for untrusted LLM data leaks, USDC unit/PDA mismatches, and 90s race conditions before locking. | **No** |
| **`protocol-researcher`** | Subagent | `.agents/agents/protocol-researcher.md` | Read-only live docs researcher (`@x402/svm` V2 headers, Anchor/SPL Token, MWA v2, Supabase Realtime). | **No** |

---

## Team 2: Front-End & React Native Client Planning

### How to Activate
- **In Any Regular Chat (Easiest)**: *"Let's use the client planning agent."*
- **Hard Tool-Enforced Read-Only Persona**: Launch as `client-planning-companion` (`.agents/agents/client-planning-companion.md`), which omits `write_file`, `edit_file`, and `run_command`.

### Cast of Characters
| Component | Type | Path | Job | Can Edit Spec? |
| :--- | :--- | :--- | :--- | :---: |
| **`client-planning-agent`** | Skill (Main POC) | `.agents/skills/client-planning-agent/SKILL.md` | Conversational UI/client planning companion & teacher; walks through one screen/modal and one component at a time (questions first, plain-English RN + MWA analogies, calculated pauses, test cases) and orchestrates subagents. | **No** |
| **`client-planning-companion`** | Standalone Main Agent (Optional) | `.agents/agents/client-planning-companion.md` | Same POC persona as above, with platform-level tool restriction (no write/edit tools). | **No (hard-blocked)** |
| **`client-spec-scribe`** | Subagent | `.agents/agents/client-spec-scribe.md` | Sole surgical writer of `docs/frontend/CLIENT_DESIGN_SPEC.md` and `docs/frontend/CLIENT_DECISIONS_LOCKED.json` (created on first lock). Enforces `LOCKED` section markers unless `REOPEN_CONFIRMED: true` is passed. | **Yes (sole writer)** |
| **`stitch-ui-inspector`** | Subagent | `.agents/agents/stitch-ui-inspector.md` | Read-only inspector of the 4 Stitch mobile screens (`projects/3219739261131231931`) and locked backend contracts in `docs/architecture/`. | **No** |
| **`frontend-consistency-auditor`** | Subagent | `.agents/agents/frontend-consistency-auditor.md` | Read-only reviewer checking visual/state consistency across screens, trust-boundary UX (V12 lockout, untrusted context labels), RPC vs. Realtime vs. local state parity, and plain-English test coverage. | **No** |

---

## Useful Phrases During Planning Sessions
- *"Let's use the client planning agent"* (or *"Let's use the data planning agent"*) — Start or resume right where you left off.
- *"Explain that in plain English"* / *"Give us an analogy"* — Slow down and unpack any React Native, Realtime, or Solana Mobile concept.
- *"Have stitch inspector check the Stitch screen first"* — Inspect the Stitch layout and backend fields before planning a screen.
- *"Run the frontend consistency auditor on this"* — Trigger a pre-lock UX, security, and consistency check.
- *"Lock it in"* — Confirm the current screen/component section so the planner hands it off to `client-spec-scribe`.
- *"I want to reopen `<section-id>` because..."* — Explicitly authorize `client-spec-scribe` (or `spec-scribe`) to revise a previously locked section.
