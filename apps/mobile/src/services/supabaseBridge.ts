import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { getVaultOpsChannelName } from "@x402shield/shared";
import type {
  EscalationRow,
  MerchantLabelRow,
  MerchantLabelUpsert,
  PaymentEventRow,
  SessionRow,
  VaultRow,
} from "@x402shield/shared";
import { APP_CONFIG } from "./config";

let client: SupabaseClient | null = null;
let clientVaultPda: string | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    APP_CONFIG.supabaseUrl &&
      APP_CONFIG.supabaseAnonKey &&
      !APP_CONFIG.supabaseUrl.includes("your-project-ref")
  );
}

export function getSupabaseClient(vaultPda: string): SupabaseClient | null {
  if (!isSupabaseConfigured() || !vaultPda) {
    return null;
  }
  if (!client || clientVaultPda !== vaultPda) {
    client = createClient(APP_CONFIG.supabaseUrl, APP_CONFIG.supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: {
        headers: {
          "x-vault-pda": vaultPda,
        },
      },
    });
    clientVaultPda = vaultPda;
  }
  return client;
}

export function resetSupabaseClient(): void {
  client = null;
  clientVaultPda = null;
}

function normalizePgIntString(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.trunc(value).toString();
  }
  return "0";
}

function normalizePaymentEventRow(raw: PaymentEventRow): PaymentEventRow {
  return {
    ...raw,
    amount_atomic: normalizePgIntString(raw.amount_atomic),
  };
}

function normalizeEscalationRow(raw: EscalationRow): EscalationRow {
  return {
    ...raw,
    amount_atomic: normalizePgIntString(raw.amount_atomic),
    escalation_nonce: normalizePgIntString(raw.escalation_nonce),
  };
}

function normalizeSessionRow(raw: SessionRow): SessionRow {
  return {
    ...raw,
    swept_on_kill_atomic: normalizePgIntString(raw.swept_on_kill_atomic),
  };
}

export interface CatchUpSnapshot {
  vaultConfig: VaultRow | null;
  merchantLabels: MerchantLabelRow[];
  paymentEvents: PaymentEventRow[];
  pendingEscalations: EscalationRow[];
  pastEscalations: EscalationRow[];
  latestSession: SessionRow | null;
}

export async function fetchCatchUpSnapshot(vaultPda: string): Promise<CatchUpSnapshot> {
  const sb = getSupabaseClient(vaultPda);
  if (!sb) {
    return {
      vaultConfig: null,
      merchantLabels: [],
      paymentEvents: [],
      pendingEscalations: [],
      pastEscalations: [],
      latestSession: null,
    };
  }

  const nowIso = new Date().toISOString();

  const [
    vaultRes,
    labelsRes,
    eventsRes,
    pendingRes,
    pastRes,
    sessionsRes,
  ] = await Promise.all([
    sb.from("vaults").select("*").eq("vault_pda", vaultPda).maybeSingle(),
    sb.from("merchant_labels").select("*").eq("vault_pda", vaultPda),
    sb
      .from("payment_events")
      .select("*")
      .eq("vault_pda", vaultPda)
      .order("created_at", { ascending: false })
      .limit(50),
    sb
      .from("escalations")
      .select("*")
      .eq("vault_pda", vaultPda)
      .eq("status", "pending")
      .gt("expires_at", nowIso)
      .order("expires_at", { ascending: true }),
    sb
      .from("escalations")
      .select("*")
      .eq("vault_pda", vaultPda)
      .neq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(50),
    sb
      .from("sessions")
      .select("*")
      .eq("vault_pda", vaultPda)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  if (vaultRes.error) throw vaultRes.error;
  if (labelsRes.error) throw labelsRes.error;
  if (eventsRes.error) throw eventsRes.error;
  if (pendingRes.error) throw pendingRes.error;
  if (pastRes.error) throw pastRes.error;
  if (sessionsRes.error) throw sessionsRes.error;

  const rawLatestSession = ((sessionsRes.data as SessionRow[] | null) ?? [])[0] ?? null;
  return {
    vaultConfig: (vaultRes.data as VaultRow | null) ?? null,
    merchantLabels: (labelsRes.data as MerchantLabelRow[] | null) ?? [],
    paymentEvents: ((eventsRes.data as PaymentEventRow[] | null) ?? []).map(
      normalizePaymentEventRow
    ),
    pendingEscalations: ((pendingRes.data as EscalationRow[] | null) ?? []).map(
      normalizeEscalationRow
    ),
    pastEscalations: ((pastRes.data as EscalationRow[] | null) ?? []).map(
      normalizeEscalationRow
    ),
    latestSession: rawLatestSession ? normalizeSessionRow(rawLatestSession) : null,
  };
}

export async function denyEscalationOffChain(
  escalationId: string,
  vaultPda: string
): Promise<void> {
  const sb = getSupabaseClient(vaultPda);
  if (!sb) {
    throw new Error("Supabase bridge is not configured");
  }
  const { error } = await sb
    .from("escalations")
    .update({ status: "denied" })
    .eq("id", escalationId)
    .eq("vault_pda", vaultPda)
    .eq("status", "pending");

  if (error) {
    throw error;
  }
}

export async function setEscalationSigningInProgress(
  escalationId: string,
  vaultPda: string,
  signingInProgress: boolean
): Promise<void> {
  const sb = getSupabaseClient(vaultPda);
  if (!sb) return;
  const { error } = await sb
    .from("escalations")
    .update({ signing_in_progress: signingInProgress })
    .eq("id", escalationId)
    .eq("vault_pda", vaultPda)
    .eq("status", "pending");

  if (error) {
    throw error;
  }
}

export async function updateVaultDemoRedTeamMode(
  vaultPda: string,
  enabled: boolean
): Promise<void> {
  const sb = getSupabaseClient(vaultPda);
  if (!sb) {
    throw new Error("Supabase bridge is not configured");
  }
  const { error } = await sb
    .from("vaults")
    .update({ demo_red_team_mode: enabled })
    .eq("vault_pda", vaultPda);

  if (error) {
    throw error;
  }
}

export async function syncMerchantLabelsAfterPolicyUpdate(
  vaultPda: string,
  activeLabels: MerchantLabelUpsert[]
): Promise<MerchantLabelRow[]> {
  const sb = getSupabaseClient(vaultPda);
  if (!sb) {
    return [];
  }

  const activePubkeys = new Set(activeLabels.map((l) => l.pay_to_pubkey));
  const { data: existingRows, error: fetchErr } = await sb
    .from("merchant_labels")
    .select("*")
    .eq("vault_pda", vaultPda);
  if (fetchErr) throw fetchErr;

  const toDeleteIds = ((existingRows as MerchantLabelRow[] | null) ?? [])
    .filter((row) => !activePubkeys.has(row.pay_to_pubkey))
    .map((row) => row.id);

  if (toDeleteIds.length > 0) {
    const { error: delErr } = await sb
      .from("merchant_labels")
      .delete()
      .in("id", toDeleteIds);
    if (delErr) throw delErr;
  }

  if (activeLabels.length > 0) {
    const { error: upsertErr } = await sb
      .from("merchant_labels")
      .upsert(activeLabels, { onConflict: "vault_pda,pay_to_pubkey" });
    if (upsertErr) throw upsertErr;
  }

  const { data: refreshed, error: refreshErr } = await sb
    .from("merchant_labels")
    .select("*")
    .eq("vault_pda", vaultPda);
  if (refreshErr) throw refreshErr;

  return (refreshed as MerchantLabelRow[] | null) ?? [];
}

export interface VaultOpsSubscriptionHandlers {
  onSubscribed: () => void;
  onStatusChange: (status: "connecting" | "subscribed" | "degraded") => void;
  onPaymentEventInsert: (row: PaymentEventRow) => void;
  onEscalationInsert: (row: EscalationRow) => void;
  onEscalationUpdate: (row: EscalationRow) => void;
  onSessionChange: (row: SessionRow) => void;
  onVaultUpdate: (row: VaultRow) => void;
}

export function subscribeVaultOpsChannel(
  vaultPda: string,
  handlers: VaultOpsSubscriptionHandlers
): () => void {
  const sb = getSupabaseClient(vaultPda);
  if (!sb) {
    handlers.onStatusChange("degraded");
    return () => {};
  }

  handlers.onStatusChange("connecting");
  const channelName = getVaultOpsChannelName(vaultPda);
  const filter = `vault_pda=eq.${vaultPda}`;

  const channel: RealtimeChannel = sb
    .channel(channelName)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "payment_events", filter },
      (payload) => {
        if (payload.new) {
          handlers.onPaymentEventInsert(
            normalizePaymentEventRow(payload.new as PaymentEventRow)
          );
        }
      }
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "escalations", filter },
      (payload) => {
        if (payload.new) {
          handlers.onEscalationInsert(
            normalizeEscalationRow(payload.new as EscalationRow)
          );
        }
      }
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "escalations", filter },
      (payload) => {
        if (payload.new) {
          handlers.onEscalationUpdate(
            normalizeEscalationRow(payload.new as EscalationRow)
          );
        }
      }
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "sessions", filter },
      (payload) => {
        if (payload.new) {
          handlers.onSessionChange(normalizeSessionRow(payload.new as SessionRow));
        }
      }
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "sessions", filter },
      (payload) => {
        if (payload.new) {
          handlers.onSessionChange(normalizeSessionRow(payload.new as SessionRow));
        }
      }
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "vaults", filter },
      (payload) => {
        if (payload.new) {
          handlers.onVaultUpdate(payload.new as VaultRow);
        }
      }
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") {
        handlers.onStatusChange("subscribed");
        handlers.onSubscribed();
      } else if (
        status === "CHANNEL_ERROR" ||
        status === "TIMED_OUT" ||
        status === "CLOSED"
      ) {
        handlers.onStatusChange("degraded");
      }
    });

  return () => {
    void sb.removeChannel(channel);
  };
}
