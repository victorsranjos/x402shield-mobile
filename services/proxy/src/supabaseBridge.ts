import {
  createClient,
  type RealtimeChannel,
  type SupabaseClient,
} from "@supabase/supabase-js";
import {
  BLIND_MODE_MAX_UNLOGGED_STREAK,
  CURATED_QUICK_ADD_MERCHANTS,
  DEFAULT_HOLD_WINDOW_SEC,
  type HoldWindowSec,
  truncateBase58,
  type EscalationRow,
  type EscalationStatus,
  type PaymentEventKind,
  type PaymentEventStatus,
  type PaymentRequiredPayload,
  type SessionKillSource,
  type SessionStatus,
  type V12ExploitType,
} from "@x402shield/shared";

export interface InsertPaymentEventInput {
  vault_pda: string;
  session_pda: string;
  status: PaymentEventStatus;
  event_kind: PaymentEventKind;
  amount_atomic: string;
  origin_url: string;
  merchant_label: string;
  pay_to_pubkey: string;
  v12_exploit: V12ExploitType;
  error_code: string | null;
  tx_sig: string | null;
  raw_payment_required: PaymentRequiredPayload | Record<string, unknown> | null;
  agent_task: string | null;
  agent_referrer_url: string | null;
}

export interface InsertEscalationInput {
  vault_pda: string;
  session_pda: string;
  escalation_pda: string;
  escalation_nonce: string;
  amount_atomic: string;
  origin_url: string;
  pay_to_pubkey: string;
  is_allowlisted: boolean;
  facilitator_label: string;
  sim_error_code: string;
  v12_exploit: V12ExploitType;
  raw_payment_required: PaymentRequiredPayload | Record<string, unknown>;
  agent_task: string | null;
  agent_referrer_url: string | null;
  prompt_injection_vector?: string | null;
  preflight_sim_log?: string | null;
  expires_at: string;
}

export interface EscalationTerminalPatch {
  status: Exclude<EscalationStatus, "pending">;
  resolution_tx_sig?: string | null;
  resolved_at?: string;
}

export interface VaultBridgeSettings {
  holdWindowSec: HoldWindowSec;
  demoRedTeamMode: boolean;
}

export interface SupabaseBridge {
  isConnected(): boolean;
  getUnloggedStreakCount(): number;
  resetUnloggedStreak(): void;
  incrementUnloggedStreak(): number;
  isBlindModeBrakeTripped(): boolean;
  checkReachability(): Promise<boolean>;

  upsertVault(params: {
    vault_pda: string;
    owner_pubkey: string;
    vault_token_account: string;
  }): Promise<void>;
  getVaultSettings(vaultPda: string): Promise<VaultBridgeSettings | null>;

  upsertSession(params: {
    session_pda: string;
    vault_pda: string;
    session_pubkey: string;
    label?: string;
    status: SessionStatus;
  }): Promise<void>;
  updateSessionPaused(sessionPda: string, paused: boolean): Promise<void>;
  updateSessionKilled(params: {
    session_pda: string;
    swept_on_kill_atomic: string;
    kill_tx_sig: string | null;
    kill_source: SessionKillSource;
    killed_at: string;
  }): Promise<void>;

  resolveMerchantLabel(vaultPda: string, payToPubkey: string, originUrl: string): Promise<string>;
  insertPaymentEvent(event: InsertPaymentEventInput): Promise<boolean>;

  hasPendingEscalation(sessionPda: string): Promise<boolean>;
  insertEscalation(input: InsertEscalationInput): Promise<EscalationRow>;
  getEscalationById(id: string): Promise<EscalationRow | null>;
  getOpenPendingEscalationsForSession(sessionPda: string): Promise<EscalationRow[]>;
  updateEscalationTerminal(id: string, patch: EscalationTerminalPatch): Promise<EscalationRow | null>;
  denyEscalation(id: string, vaultPda: string): Promise<EscalationRow | null>;

  subscribeVaultOps(
    vaultPda: string,
    handlers: {
      onVaultUpdate?: (settings: VaultBridgeSettings) => void;
      onEscalationUpdate?: (row: EscalationRow) => void;
    }
  ): () => void;
}

export class ServiceRoleSupabaseBridge implements SupabaseBridge {
  private readonly client: SupabaseClient | null;
  private connected = false;
  private unloggedStreakCount = 0;

  constructor(params: { url?: string; serviceRoleKey?: string }) {
    const url = params.url?.trim() ?? "";
    const key = params.serviceRoleKey?.trim() ?? "";
    if (url && key && !url.includes("your-project-ref")) {
      this.client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      this.connected = true;
    } else {
      this.client = null;
      this.connected = false;
    }
  }

  isConnected(): boolean {
    return this.connected;
  }

  getUnloggedStreakCount(): number {
    return this.unloggedStreakCount;
  }

  resetUnloggedStreak(): void {
    this.unloggedStreakCount = 0;
  }

  incrementUnloggedStreak(): number {
    this.unloggedStreakCount += 1;
    return this.unloggedStreakCount;
  }

  isBlindModeBrakeTripped(): boolean {
    return !this.connected && this.unloggedStreakCount >= BLIND_MODE_MAX_UNLOGGED_STREAK;
  }

  async checkReachability(): Promise<boolean> {
    if (!this.client) {
      this.connected = false;
      return false;
    }
    try {
      const { error } = await this.client.from("vaults").select("vault_pda").limit(1);
      if (error) {
        this.connected = false;
        return false;
      }
      this.connected = true;
      return true;
    } catch {
      this.connected = false;
      return false;
    }
  }

  async upsertVault(params: {
    vault_pda: string;
    owner_pubkey: string;
    vault_token_account: string;
  }): Promise<void> {
    if (!this.client) {
      this.connected = false;
      return;
    }
    const { error } = await this.client.from("vaults").upsert(
      {
        vault_pda: params.vault_pda,
        owner_pubkey: params.owner_pubkey,
        vault_token_account: params.vault_token_account,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "vault_pda" }
    );
    if (error) {
      this.connected = false;
      throw new Error(`Supabase upsertVault failed: ${error.message}`);
    }
    this.connected = true;
  }

  async getVaultSettings(vaultPda: string): Promise<VaultBridgeSettings | null> {
    if (!this.client) {
      this.connected = false;
      return null;
    }
    const { data, error } = await this.client
      .from("vaults")
      .select("hold_window_sec, demo_red_team_mode")
      .eq("vault_pda", vaultPda)
      .maybeSingle();

    if (error) {
      this.connected = false;
      return null;
    }
    this.connected = true;
    if (!data) return null;
    const hold = data.hold_window_sec;
    return {
      holdWindowSec:
        hold === 45 || hold === 90 || hold === 120 ? hold : DEFAULT_HOLD_WINDOW_SEC,
      demoRedTeamMode: Boolean(data.demo_red_team_mode),
    };
  }

  async upsertSession(params: {
    session_pda: string;
    vault_pda: string;
    session_pubkey: string;
    label?: string;
    status: SessionStatus;
  }): Promise<void> {
    if (!this.client) {
      this.connected = false;
      return;
    }
    const { error } = await this.client.from("sessions").upsert(
      {
        session_pda: params.session_pda,
        vault_pda: params.vault_pda,
        session_pubkey: params.session_pubkey,
        label: params.label ?? "AI Agent #04",
        status: params.status,
      },
      { onConflict: "session_pda" }
    );
    if (error) {
      this.connected = false;
      throw new Error(`Supabase upsertSession failed: ${error.message}`);
    }
    this.connected = true;
  }

  async updateSessionPaused(sessionPda: string, paused: boolean): Promise<void> {
    if (!this.client) {
      this.connected = false;
      return;
    }
    const { error } = await this.client
      .from("sessions")
      .update({ status: paused ? "paused" : "active" })
      .eq("session_pda", sessionPda);
    if (error) {
      this.connected = false;
      throw new Error(`Supabase updateSessionPaused failed: ${error.message}`);
    }
    this.connected = true;
  }

  async updateSessionKilled(params: {
    session_pda: string;
    swept_on_kill_atomic: string;
    kill_tx_sig: string | null;
    kill_source: SessionKillSource;
    killed_at: string;
  }): Promise<void> {
    if (!this.client) {
      this.connected = false;
      return;
    }
    const { error } = await this.client
      .from("sessions")
      .update({
        status: "killed",
        swept_on_kill_atomic: params.swept_on_kill_atomic,
        kill_tx_sig: params.kill_tx_sig,
        kill_source: params.kill_source,
        killed_at: params.killed_at,
      })
      .eq("session_pda", params.session_pda);
    if (error) {
      this.connected = false;
      throw new Error(`Supabase updateSessionKilled failed: ${error.message}`);
    }
    this.connected = true;
  }

  async resolveMerchantLabel(
    vaultPda: string,
    payToPubkey: string,
    originUrl: string
  ): Promise<string> {
    if (this.client) {
      try {
        const { data } = await this.client
          .from("merchant_labels")
          .select("domain_label")
          .eq("vault_pda", vaultPda)
          .eq("pay_to_pubkey", payToPubkey)
          .maybeSingle();
        if (data?.domain_label) {
          return String(data.domain_label);
        }
      } catch {
        // Fallback below
      }
    }

    const quick = CURATED_QUICK_ADD_MERCHANTS.find((m) => m.payToPubkey === payToPubkey);
    if (quick) return quick.domainLabel;

    try {
      const u = new URL(originUrl);
      return u.host;
    } catch {
      return truncateBase58(payToPubkey);
    }
  }

  async insertPaymentEvent(event: InsertPaymentEventInput): Promise<boolean> {
    if (!this.client) {
      this.connected = false;
      if (event.status === "paid") {
        this.incrementUnloggedStreak();
      }
      return false;
    }
    try {
      const { error } = await this.client.from("payment_events").insert(event);
      if (error) {
        this.connected = false;
        if (event.status === "paid") {
          this.incrementUnloggedStreak();
        }
        return false;
      }
      this.connected = true;
      this.resetUnloggedStreak();
      return true;
    } catch {
      this.connected = false;
      if (event.status === "paid") {
        this.incrementUnloggedStreak();
      }
      return false;
    }
  }

  async hasPendingEscalation(sessionPda: string): Promise<boolean> {
    if (!this.client) return false;
    const { data, error } = await this.client
      .from("escalations")
      .select("id")
      .eq("session_pda", sessionPda)
      .eq("status", "pending")
      .limit(1);
    if (error) {
      this.connected = false;
      throw new Error(`Supabase hasPendingEscalation failed: ${error.message}`);
    }
    this.connected = true;
    return Array.isArray(data) && data.length > 0;
  }

  async insertEscalation(input: InsertEscalationInput): Promise<EscalationRow> {
    if (!this.client) {
      this.connected = false;
      throw new Error("Supabase bridge disconnected");
    }
    const { data, error } = await this.client
      .from("escalations")
      .insert({
        ...input,
        status: "pending",
        signing_in_progress: false,
      })
      .select("*")
      .single();

    if (error || !data) {
      this.connected = false;
      throw new Error(`Supabase insertEscalation failed: ${error?.message ?? "unknown"}`);
    }
    this.connected = true;
    return data as EscalationRow;
  }

  async getEscalationById(id: string): Promise<EscalationRow | null> {
    if (!this.client) {
      this.connected = false;
      return null;
    }
    const { data, error } = await this.client
      .from("escalations")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) {
      this.connected = false;
      return null;
    }
    this.connected = true;
    return (data as EscalationRow | null) ?? null;
  }

  async getOpenPendingEscalationsForSession(sessionPda: string): Promise<EscalationRow[]> {
    if (!this.client) return [];
    const { data, error } = await this.client
      .from("escalations")
      .select("*")
      .eq("session_pda", sessionPda)
      .eq("status", "pending");
    if (error) {
      this.connected = false;
      return [];
    }
    this.connected = true;
    return (data as EscalationRow[] | null) ?? [];
  }

  async updateEscalationTerminal(
    id: string,
    patch: EscalationTerminalPatch
  ): Promise<EscalationRow | null> {
    if (!this.client) {
      this.connected = false;
      return null;
    }
    const { data, error } = await this.client
      .from("escalations")
      .update({
        status: patch.status,
        resolution_tx_sig: patch.resolution_tx_sig ?? null,
        resolved_at: patch.resolved_at ?? new Date().toISOString(),
        signing_in_progress: false,
      })
      .eq("id", id)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();
    if (error) {
      this.connected = false;
      return null;
    }
    this.connected = true;
    return (data as EscalationRow | null) ?? null;
  }

  async denyEscalation(id: string, vaultPda: string): Promise<EscalationRow | null> {
    if (!this.client) {
      this.connected = false;
      return null;
    }
    const { data, error } = await this.client
      .from("escalations")
      .update({
        status: "denied",
        resolved_at: new Date().toISOString(),
        signing_in_progress: false,
      })
      .eq("id", id)
      .eq("vault_pda", vaultPda)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();
    if (error) {
      this.connected = false;
      return null;
    }
    this.connected = true;
    return (data as EscalationRow | null) ?? null;
  }

  subscribeVaultOps(
    vaultPda: string,
    handlers: {
      onVaultUpdate?: (settings: VaultBridgeSettings) => void;
      onEscalationUpdate?: (row: EscalationRow) => void;
    }
  ): () => void {
    if (!this.client) return () => {};
    let channel: RealtimeChannel | null = null;
    try {
      channel = this.client
        .channel(`proxy-vault-ops-${vaultPda}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "vaults",
            filter: `vault_pda=eq.${vaultPda}`,
          },
          (payload) => {
            const row = payload.new as { hold_window_sec?: number; demo_red_team_mode?: boolean };
            if (row && handlers.onVaultUpdate) {
              const hold = row.hold_window_sec;
              handlers.onVaultUpdate({
                holdWindowSec:
                  hold === 45 || hold === 90 || hold === 120 ? hold : DEFAULT_HOLD_WINDOW_SEC,
                demoRedTeamMode: Boolean(row.demo_red_team_mode),
              });
            }
          }
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "escalations",
            filter: `vault_pda=eq.${vaultPda}`,
          },
          (payload) => {
            if (payload.new && handlers.onEscalationUpdate) {
              handlers.onEscalationUpdate(payload.new as EscalationRow);
            }
          }
        )
        .subscribe();
    } catch {
      return () => {};
    }

    return () => {
      if (channel && this.client) {
        void this.client.removeChannel(channel);
      }
    };
  }
}
