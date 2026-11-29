import { PublicKey } from "@solana/web3.js";
import {
  DEFAULT_HOLD_WINDOW_SEC,
  type HoldWindowSec,
  deriveSessionKeyPda,
} from "@x402shield/shared";
import type { SessionKeyAccount } from "@x402shield/shared/idl/x402shield_vault";
import type { SessionKeystore } from "./keystore.js";
import type { SolanaGateway } from "./solanaGateway.js";
import type { SupabaseBridge, VaultBridgeSettings } from "./supabaseBridge.js";

export interface WatchedVaultState {
  vaultPda: string;
  ownerPubkey: string;
  vaultTokenAccount: string;
  activeSessionPda: string | null;
  activeSessionPubkey: string | null;
  lastSessionSnapshot: SessionKeyAccount | null;
  holdWindowSec: HoldWindowSec;
  demoRedTeamMode: boolean;
}

export interface WatcherEvents {
  onSessionKilled?: (sessionPda: string, sweptOnKill: bigint, killTxSig: string | null) => void;
  onEscalationApproved?: (escalationPda: string, resolutionTxSig: string | null) => void;
}

/**
 * Always-on Solana RPC Watcher (sec-15 B):
 * - Runs onAccountChange + 2.5s poll fallback for watched PolicyVaults and active SessionKey PDAs.
 * - Mirrors PolicyVault init, register_session (+ agent_usdc_ata creation & SPL delegate),
 *   set_session_paused, kill_session, and approve_override to SUPABASE_BRIDGE (service_role).
 */
export class AlwaysOnVaultWatcher {
  private readonly solana: SolanaGateway;
  private readonly supabase: SupabaseBridge;
  private readonly keystore: SessionKeystore;
  private readonly pollIntervalMs: number;
  private readonly events: WatcherEvents;

  private readonly vaults = new Map<string, WatchedVaultState>();
  private readonly watchedEscalations = new Map<
    string,
    { escalationId: string; vaultPda: string; sessionPda: string }
  >();
  private readonly unsubFns = new Map<string, () => void>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private syncing = false;

  constructor(params: {
    solana: SolanaGateway;
    supabase: SupabaseBridge;
    keystore: SessionKeystore;
    pollIntervalMs?: number;
    events?: WatcherEvents;
  }) {
    this.solana = params.solana;
    this.supabase = params.supabase;
    this.keystore = params.keystore;
    this.pollIntervalMs = params.pollIntervalMs ?? 2500;
    this.events = params.events ?? {};
  }

  start(): void {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      void this.syncAll();
    }, this.pollIntervalMs);
  }

  stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    for (const unsub of this.unsubFns.values()) {
      unsub();
    }
    this.unsubFns.clear();
  }

  registerEscalationWatch(
    escalationPda: string,
    info: { escalationId: string; vaultPda: string; sessionPda: string }
  ): void {
    this.watchedEscalations.set(escalationPda, info);
  }

  unregisterEscalationWatch(escalationPda: string): void {
    this.watchedEscalations.delete(escalationPda);
  }

  getWatchedVault(vaultPda: string): WatchedVaultState | undefined {
    return this.vaults.get(vaultPda);
  }

  getPrimaryVault(): WatchedVaultState | undefined {
    const first = this.vaults.values().next();
    return first.done ? undefined : first.value;
  }

  async registerVault(vaultPda: string): Promise<WatchedVaultState | null> {
    if (!this.vaults.has(vaultPda)) {
      this.vaults.set(vaultPda, {
        vaultPda,
        ownerPubkey: "",
        vaultTokenAccount: "",
        activeSessionPda: null,
        activeSessionPubkey: null,
        lastSessionSnapshot: null,
        holdWindowSec: DEFAULT_HOLD_WINDOW_SEC,
        demoRedTeamMode: false,
      });

      const unsubVaultRpc = this.solana.subscribeAccountChanges(vaultPda, () => {
        void this.syncVault(vaultPda);
      });
      const unsubSupa = this.supabase.subscribeVaultOps(vaultPda, {
        onVaultUpdate: (settings: VaultBridgeSettings) => {
          const state = this.vaults.get(vaultPda);
          if (state) {
            state.holdWindowSec = settings.holdWindowSec;
            state.demoRedTeamMode = settings.demoRedTeamMode;
          }
        },
      });

      this.unsubFns.set(`vault:${vaultPda}`, () => {
        unsubVaultRpc();
        unsubSupa();
      });
    }

    await this.syncVault(vaultPda);
    return this.vaults.get(vaultPda) ?? null;
  }

  async syncAll(): Promise<void> {
    if (this.syncing) return;
    this.syncing = true;
    try {
      for (const vaultPda of this.vaults.keys()) {
        await this.syncVault(vaultPda);
      }
      await this.syncWatchedEscalations();
    } finally {
      this.syncing = false;
    }
  }

  async syncVault(vaultPda: string): Promise<void> {
    const vaultAccount = await this.solana.getPolicyVault(vaultPda);
    if (!vaultAccount) return;

    const existing = this.vaults.get(vaultPda) ?? {
      vaultPda,
      ownerPubkey: vaultAccount.owner.toBase58(),
      vaultTokenAccount: vaultAccount.vaultTokenAccount.toBase58(),
      activeSessionPda: null,
      activeSessionPubkey: null,
      lastSessionSnapshot: null,
      holdWindowSec: DEFAULT_HOLD_WINDOW_SEC,
      demoRedTeamMode: false,
    };

    const ownerChanged = existing.ownerPubkey !== vaultAccount.owner.toBase58();
    existing.ownerPubkey = vaultAccount.owner.toBase58();
    existing.vaultTokenAccount = vaultAccount.vaultTokenAccount.toBase58();
    this.vaults.set(vaultPda, existing);

    if (ownerChanged) {
      try {
        await this.supabase.upsertVault({
          vault_pda: vaultPda,
          owner_pubkey: existing.ownerPubkey,
          vault_token_account: existing.vaultTokenAccount,
        });
      } catch {
        // Supabase outage handled gracefully
      }
    }

    // Refresh hold_window_sec & demo_red_team_mode from Supabase
    const bridgeSettings = await this.supabase.getVaultSettings(vaultPda);
    if (bridgeSettings) {
      existing.holdWindowSec = bridgeSettings.holdWindowSec;
      existing.demoRedTeamMode = bridgeSettings.demoRedTeamMode;
    }

    const activeSessionStr = vaultAccount.activeSession.toBase58();
    const hasOnChainActive = activeSessionStr !== PublicKey.default.toBase58();

    // Check if previously tracked active session was killed
    if (
      existing.activeSessionPda &&
      (!hasOnChainActive || existing.activeSessionPda !== activeSessionStr)
    ) {
      await this.checkAndMirrorSessionKill(existing, existing.activeSessionPda);
      if (!hasOnChainActive) {
        existing.activeSessionPda = null;
        existing.activeSessionPubkey = null;
        existing.lastSessionSnapshot = null;
      }
    }

    if (!hasOnChainActive) {
      return;
    }

    const sessionAccount = await this.solana.getSessionKey(activeSessionStr);
    if (!sessionAccount) return;

    const prev = existing.lastSessionSnapshot;
    const isNewlyObservedSession =
      existing.activeSessionPda !== activeSessionStr || prev === null;

    if (isNewlyObservedSession) {
      existing.activeSessionPda = activeSessionStr;
      existing.activeSessionPubkey = sessionAccount.sessionPubkey.toBase58();

      // Subscribe RPC account change for this SessionKey PDA
      const subKey = `session:${activeSessionStr}`;
      if (!this.unsubFns.has(subKey)) {
        const unsub = this.solana.subscribeAccountChanges(activeSessionStr, () => {
          void this.syncVault(vaultPda);
        });
        this.unsubFns.set(subKey, unsub);
      }

      // If proxy holds the ephemeral keypair, ensure agent_usdc_ata exists & is delegated to PolicyVault PDA
      const kp = this.keystore.getKeypair(existing.activeSessionPubkey);
      if (kp && sessionAccount.isActive) {
        try {
          await this.solana.ensureAgentAtaAndDelegate({
            policyVaultPda: vaultPda,
            sessionKeypair: kp,
          });
        } catch {
          // Will retry on next poll or before drip_exact
        }
      }

      try {
        await this.supabase.upsertSession({
          session_pda: activeSessionStr,
          vault_pda: vaultPda,
          session_pubkey: existing.activeSessionPubkey,
          label: `AI Agent #${vaultAccount.sessionCounter.toString().padStart(2, "0")}`,
          status: !sessionAccount.isActive
            ? "killed"
            : sessionAccount.isPaused
              ? "paused"
              : "active",
        });
      } catch {
        // Ignore bridge failure
      }
    }

    // Detect set_session_paused toggle
    if (prev && prev.isPaused !== sessionAccount.isPaused && sessionAccount.isActive) {
      try {
        await this.supabase.updateSessionPaused(activeSessionStr, sessionAccount.isPaused);
      } catch {
        // Ignore bridge failure
      }
    }

    // Detect kill_session even if PolicyVault.active_session hasn't updated yet
    if (prev && prev.isActive && !sessionAccount.isActive) {
      await this.checkAndMirrorSessionKill(existing, activeSessionStr);
      existing.activeSessionPda = null;
      existing.activeSessionPubkey = null;
    }

    existing.lastSessionSnapshot = { ...sessionAccount };
  }

  /**
   * Resolves active session PDA from either PolicyVault.activeSession or keystore candidates.
   */
  async resolveSessionForVault(vaultPda: string): Promise<{
    sessionPda: string;
    sessionPubkey: string;
  } | null> {
    const state = this.vaults.get(vaultPda);
    if (state?.activeSessionPda && state.activeSessionPubkey) {
      return {
        sessionPda: state.activeSessionPda,
        sessionPubkey: state.activeSessionPubkey,
      };
    }

    await this.syncVault(vaultPda);
    const updated = this.vaults.get(vaultPda);
    if (updated?.activeSessionPda && updated.activeSessionPubkey) {
      return {
        sessionPda: updated.activeSessionPda,
        sessionPubkey: updated.activeSessionPubkey,
      };
    }

    // Fallback check against keystore pubkeys
    for (const pubkey of this.keystore.listSessionPubkeys()) {
      const [sessionPda] = deriveSessionKeyPda(vaultPda, pubkey, this.solana.programId);
      const acct = await this.solana.getSessionKey(sessionPda.toBase58());
      if (acct && acct.isActive) {
        return { sessionPda: sessionPda.toBase58(), sessionPubkey: pubkey };
      }
    }
    return null;
  }

  private async checkAndMirrorSessionKill(
    vaultState: WatchedVaultState,
    sessionPda: string
  ): Promise<void> {
    const killedSession = await this.solana.getSessionKey(sessionPda);
    if (!killedSession || killedSession.isActive) {
      return;
    }

    const killTxSig = await this.solana.getLatestSignatureForAccount(sessionPda);
    const killedAtIso =
      killedSession.killedAt > 0n
        ? new Date(Number(killedSession.killedAt) * 1000).toISOString()
        : new Date().toISOString();

    const openEscalations = await this.supabase.getOpenPendingEscalationsForSession(sessionPda);
    const killSource = openEscalations.length > 0 ? "escalation" : "manual_vault";

    try {
      await this.supabase.updateSessionKilled({
        session_pda: sessionPda,
        swept_on_kill_atomic: killedSession.sweptOnKill.toString(),
        kill_tx_sig: killTxSig,
        kill_source: killSource,
        killed_at: killedAtIso,
      });
    } catch {
      // Ignore bridge failure
    }

    for (const esc of openEscalations) {
      try {
        await this.supabase.updateEscalationTerminal(esc.id, {
          status: "killed",
          resolution_tx_sig: killTxSig,
          resolved_at: killedAtIso,
        });
        const merchantLabel = await this.supabase.resolveMerchantLabel(
          vaultState.vaultPda,
          esc.pay_to_pubkey,
          esc.origin_url
        );
        await this.supabase.insertPaymentEvent({
          vault_pda: vaultState.vaultPda,
          session_pda: sessionPda,
          status: "blocked",
          event_kind: "killed",
          amount_atomic: String(esc.amount_atomic),
          origin_url: esc.origin_url,
          merchant_label: merchantLabel,
          pay_to_pubkey: esc.pay_to_pubkey,
          v12_exploit: esc.v12_exploit,
          // sec-15 Flow 3: standardized without "403 " prefix
          error_code: "SESSION_KILLED",
          tx_sig: killTxSig,
          raw_payment_required: esc.raw_payment_required,
          agent_task: esc.agent_task,
          agent_referrer_url: esc.agent_referrer_url,
        });
      } catch {
        // Ignore bridge failure
      }
    }

    this.events.onSessionKilled?.(sessionPda, killedSession.sweptOnKill, killTxSig);
  }

  private async syncWatchedEscalations(): Promise<void> {
    for (const [escalationPda, info] of this.watchedEscalations.entries()) {
      const acct = await this.solana.getEscalationRequest(escalationPda);
      if (!acct) continue;
      if (acct.status === 1) {
        const resSig = await this.solana.getLatestSignatureForAccount(escalationPda);
        try {
          await this.supabase.updateEscalationTerminal(info.escalationId, {
            status: "overridden",
            resolution_tx_sig: resSig,
            resolved_at: new Date().toISOString(),
          });
        } catch {
          // Ignore bridge failure
        }
        this.watchedEscalations.delete(escalationPda);
        this.events.onEscalationApproved?.(escalationPda, resSig);
      }
    }
  }
}
