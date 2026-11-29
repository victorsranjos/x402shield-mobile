import type { HoldWindowSec } from "./constants.js";
import type { PaymentRequiredPayload, V12ExploitType } from "./x402.js";

/**
 * Monetary atomic USDC values in PostgreSQL `bigint` columns:
 * bigint in domain calculations, decimal string across JSON/PostgREST/Realtime.
 */
export type AtomicUsdcValue = bigint | string;

export type SessionStatus = "active" | "paused" | "killed";
export type SessionKillSource = "escalation" | "manual_vault";

export type PaymentEventStatus = "paid" | "blocked";
export type PaymentEventKind =
  | "paid"
  | "overridden"
  | "denied"
  | "v12_blocked"
  | "expired"
  | "killed"
  | "policy_blocked";

export type EscalationStatus =
  | "pending"
  | "denied"
  | "killed"
  | "overridden"
  | "expired";

export interface VaultRow {
  vault_pda: string;
  owner_pubkey: string;
  vault_token_account: string;
  hold_window_sec: HoldWindowSec;
  demo_red_team_mode: boolean;
  updated_at: string;
}

export interface VaultOwnerUpdate {
  hold_window_sec?: HoldWindowSec;
  demo_red_team_mode?: boolean;
}

export interface MerchantLabelRow {
  id: string;
  vault_pda: string;
  pay_to_pubkey: string;
  domain_label: string;
  is_quick_add: boolean;
}

export interface MerchantLabelUpsert {
  vault_pda: string;
  pay_to_pubkey: string;
  domain_label: string;
  is_quick_add?: boolean;
}

export interface SessionRow {
  session_pda: string;
  vault_pda: string;
  session_pubkey: string;
  label: string;
  status: SessionStatus;
  swept_on_kill_atomic: AtomicUsdcValue;
  kill_tx_sig: string | null;
  kill_source?: SessionKillSource | null;
  created_at: string;
  killed_at: string | null;
}

export interface PaymentEventRow {
  id: string;
  vault_pda: string;
  session_pda: string;
  status: PaymentEventStatus;
  event_kind?: PaymentEventKind;
  amount_atomic: AtomicUsdcValue;
  origin_url: string;
  merchant_label: string;
  pay_to_pubkey: string;
  v12_exploit: V12ExploitType;
  error_code: string | null;
  tx_sig: string | null;
  raw_payment_required: PaymentRequiredPayload | Record<string, unknown> | null;
  /** Strictly UNTRUSTED_AGENT_RUNTIME display-only (sanitized <= 240 chars). */
  agent_task: string | null;
  /** Strictly UNTRUSTED_AGENT_RUNTIME display-only (sanitized <= 512 chars). */
  agent_referrer_url: string | null;
  created_at: string;
}

export interface EscalationRow {
  id: string;
  vault_pda: string;
  session_pda: string;
  escalation_pda: string;
  escalation_nonce: AtomicUsdcValue;
  status: EscalationStatus;
  amount_atomic: AtomicUsdcValue;
  origin_url: string;
  pay_to_pubkey: string;
  is_allowlisted: boolean;
  facilitator_label: string;
  sim_error_code: string;
  v12_exploit: V12ExploitType;
  raw_payment_required: PaymentRequiredPayload | Record<string, unknown>;
  /** Strictly UNTRUSTED_AGENT_RUNTIME display-only (sanitized <= 240 chars). */
  agent_task: string | null;
  /** Strictly UNTRUSTED_AGENT_RUNTIME display-only (sanitized <= 512 chars). */
  agent_referrer_url: string | null;
  prompt_injection_vector?: string | null;
  preflight_sim_log?: string | null;
  signing_in_progress: boolean;
  expires_at: string;
  resolution_tx_sig: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface EscalationOwnerUpdate {
  status?: "denied";
  signing_in_progress?: boolean;
  expires_at?: string;
}

export type RealtimeChangeEventType = "INSERT" | "UPDATE" | "DELETE";

export interface RealtimePostgresChangesPayload<
  TRow,
  TTable extends string = string,
  TEvent extends RealtimeChangeEventType = RealtimeChangeEventType,
> {
  schema: "public";
  table: TTable;
  commit_timestamp: string;
  eventType: TEvent;
  new: TEvent extends "DELETE" ? Record<string, never> : TRow;
  old: TEvent extends "INSERT" ? Record<string, never> : Partial<TRow>;
  errors: string[] | null;
}

export type PaymentEventsInsertPayload = RealtimePostgresChangesPayload<
  PaymentEventRow,
  "payment_events",
  "INSERT"
>;

export type EscalationsInsertPayload = RealtimePostgresChangesPayload<
  EscalationRow,
  "escalations",
  "INSERT"
>;

export type EscalationsUpdatePayload = RealtimePostgresChangesPayload<
  EscalationRow,
  "escalations",
  "UPDATE"
>;

export type SessionsInsertPayload = RealtimePostgresChangesPayload<
  SessionRow,
  "sessions",
  "INSERT"
>;

export type SessionsUpdatePayload = RealtimePostgresChangesPayload<
  SessionRow,
  "sessions",
  "UPDATE"
>;

export type VaultsUpdatePayload = RealtimePostgresChangesPayload<
  VaultRow,
  "vaults",
  "UPDATE"
>;

export type VaultOpsRealtimeEvent =
  | PaymentEventsInsertPayload
  | EscalationsInsertPayload
  | EscalationsUpdatePayload
  | SessionsInsertPayload
  | SessionsUpdatePayload
  | VaultsUpdatePayload;

export function getVaultOpsChannelName(vaultPda: string): string {
  return `vault-ops-${vaultPda}`;
}
