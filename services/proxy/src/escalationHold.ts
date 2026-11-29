import { MAX_PROXY_HOLD_SEC, type V12ExploitType } from "@x402shield/shared";
import { ESCALATION_STATUS_CODE } from "@x402shield/shared/idl/x402shield_vault";
import type { SolanaGateway } from "./solanaGateway.js";
import type { SupabaseBridge } from "./supabaseBridge.js";

export type EscalationHoldResolution =
  | { outcome: "denied"; escalationId: string }
  | { outcome: "killed"; escalationId: string; txSig: string | null }
  | { outcome: "overridden"; escalationId: string; txSig: string | null }
  | { outcome: "expired"; escalationId: string };

export interface ActiveHoldHandle {
  escalationId: string;
  escalationPda: string;
  sessionPda: string;
  vaultPda: string;
  v12Exploit: V12ExploitType;
  wakeWithResolution: (res: EscalationHoldResolution) => void;
}

/**
 * Coordinates the long-lived pendingEscalation gate per SessionKey (sec-05):
 * - Enforces max 1 active escalation per SessionKey.
 * - Combines Supabase Realtime + 1.5s DB poll + 2.5s Solana RPC poll.
 * - Clamps monotonic proxy clock strictly at proxyCreatedAt + 180s (MAX_PROXY_HOLD_SEC).
 * - Prevents settling after expiry or on any V12 exploit.
 */
export class EscalationHoldCoordinator {
  private readonly activeBySession = new Map<string, ActiveHoldHandle>();
  private readonly activeById = new Map<string, ActiveHoldHandle>();

  private readonly dbPollMs: number;
  private readonly rpcPollMs: number;
  private readonly nowMs: () => number;

  constructor(options?: {
    dbPollMs?: number;
    rpcPollMs?: number;
    nowMs?: () => number;
  }) {
    this.dbPollMs = options?.dbPollMs ?? 1500;
    this.rpcPollMs = options?.rpcPollMs ?? 2500;
    this.nowMs = options?.nowMs ?? (() => Date.now());
  }

  hasPendingHold(sessionPda: string): boolean {
    return this.activeBySession.has(sessionPda);
  }

  getPendingHold(sessionPda: string): ActiveHoldHandle | undefined {
    return this.activeBySession.get(sessionPda);
  }

  wakeDenied(escalationId: string): boolean {
    const handle = this.activeById.get(escalationId);
    if (!handle) return false;
    handle.wakeWithResolution({ outcome: "denied", escalationId });
    return true;
  }

  wakeKilled(sessionPda: string, txSig: string | null): boolean {
    const handle = this.activeBySession.get(sessionPda);
    if (!handle) return false;
    handle.wakeWithResolution({
      outcome: "killed",
      escalationId: handle.escalationId,
      txSig,
    });
    return true;
  }

  wakeApproved(escalationPda: string, txSig: string | null): boolean {
    for (const handle of this.activeById.values()) {
      if (handle.escalationPda === escalationPda) {
        handle.wakeWithResolution({
          outcome: "overridden",
          escalationId: handle.escalationId,
          txSig,
        });
        return true;
      }
    }
    return false;
  }

  /**
   * Computes monotonic clamped deadline: never exceeds proxyCreatedAt + 180s.
   */
  computeClampedDeadlineMs(proxyCreatedAtMs: number, requestedExpiresAtIso: string): number {
    const maxDeadlineMs = proxyCreatedAtMs + MAX_PROXY_HOLD_SEC * 1000;
    const parsedMs = Date.parse(requestedExpiresAtIso);
    if (!Number.isFinite(parsedMs)) {
      return maxDeadlineMs;
    }
    return Math.min(parsedMs, maxDeadlineMs);
  }

  async waitForDecision(params: {
    escalationId: string;
    escalationPda: string;
    sessionPda: string;
    vaultPda: string;
    v12Exploit: V12ExploitType;
    initialExpiresAtIso: string;
    solana: SolanaGateway;
    supabase: SupabaseBridge;
  }): Promise<EscalationHoldResolution> {
    const proxyCreatedAtMs = this.nowMs();
    const maxDeadlineMs = proxyCreatedAtMs + MAX_PROXY_HOLD_SEC * 1000;
    let clampedDeadlineMs = this.computeClampedDeadlineMs(
      proxyCreatedAtMs,
      params.initialExpiresAtIso
    );

    return new Promise<EscalationHoldResolution>((resolve) => {
      let settled = false;
      let dbTimer: ReturnType<typeof setInterval> | null = null;
      let rpcTimer: ReturnType<typeof setInterval> | null = null;
      let expiryTimer: ReturnType<typeof setTimeout> | null = null;
      let unsubRealtime: () => void = () => {};

      const cleanup = () => {
        if (dbTimer) clearInterval(dbTimer);
        if (rpcTimer) clearInterval(rpcTimer);
        if (expiryTimer) clearTimeout(expiryTimer);
        unsubRealtime();
        this.activeBySession.delete(params.sessionPda);
        this.activeById.delete(params.escalationId);
      };

      const finish = (resolution: EscalationHoldResolution) => {
        if (settled) return;
        // One-way invariant: never approve V12 exploits or after expiry ceiling
        if (
          resolution.outcome === "overridden" &&
          (params.v12Exploit !== "none" || this.nowMs() > maxDeadlineMs)
        ) {
          return;
        }
        settled = true;
        cleanup();
        resolve(resolution);
      };

      const rescheduleExpiryTimer = () => {
        if (expiryTimer) clearTimeout(expiryTimer);
        const remaining = Math.max(0, clampedDeadlineMs - this.nowMs());
        expiryTimer = setTimeout(() => {
          finish({ outcome: "expired", escalationId: params.escalationId });
        }, remaining);
      };

      const handle: ActiveHoldHandle = {
        escalationId: params.escalationId,
        escalationPda: params.escalationPda,
        sessionPda: params.sessionPda,
        vaultPda: params.vaultPda,
        v12Exploit: params.v12Exploit,
        wakeWithResolution: finish,
      };

      this.activeBySession.set(params.sessionPda, handle);
      this.activeById.set(params.escalationId, handle);
      rescheduleExpiryTimer();

      const inspectDbRow = (row: {
        id: string;
        status: string;
        expires_at: string;
        resolution_tx_sig: string | null;
      }) => {
        if (row.id !== params.escalationId || settled) return;
        if (row.status === "denied") {
          finish({ outcome: "denied", escalationId: params.escalationId });
          return;
        }
        if (row.status === "killed") {
          finish({
            outcome: "killed",
            escalationId: params.escalationId,
            txSig: row.resolution_tx_sig,
          });
          return;
        }
        if (row.status === "expired") {
          finish({ outcome: "expired", escalationId: params.escalationId });
          return;
        }
        if (row.status === "overridden") {
          // Wait/confirm on-chain EscalationRequest status before trusting DB overridden
          void inspectRpc();
          return;
        }
        // Pending row may have updated expires_at (+30s / signing_in_progress) -> clamp to 180s
        const nextClamped = this.computeClampedDeadlineMs(proxyCreatedAtMs, row.expires_at);
        if (nextClamped !== clampedDeadlineMs) {
          clampedDeadlineMs = nextClamped;
          rescheduleExpiryTimer();
        }
      };

      const inspectRpc = async () => {
        if (settled) return;
        if (this.nowMs() > clampedDeadlineMs) {
          finish({ outcome: "expired", escalationId: params.escalationId });
          return;
        }

        try {
          const [sessionAcct, escAcct] = await Promise.all([
            params.solana.getSessionKey(params.sessionPda),
            params.solana.getEscalationRequest(params.escalationPda),
          ]);

          if (settled) return;

          if (!sessionAcct || !sessionAcct.isActive) {
            const killSig = await params.solana.getLatestSignatureForAccount(params.sessionPda);
            finish({
              outcome: "killed",
              escalationId: params.escalationId,
              txSig: killSig,
            });
            return;
          }

          if (escAcct && escAcct.status === ESCALATION_STATUS_CODE.ApprovedExecuted) {
            if (params.v12Exploit !== "none" || escAcct.v12Exploit !== 0) {
              // Strictly forbidden by V12 invariant
              finish({ outcome: "denied", escalationId: params.escalationId });
              return;
            }
            if (this.nowMs() > maxDeadlineMs || this.nowMs() > clampedDeadlineMs) {
              finish({ outcome: "expired", escalationId: params.escalationId });
              return;
            }
            const resSig = await params.solana.getLatestSignatureForAccount(
              params.escalationPda
            );
            finish({
              outcome: "overridden",
              escalationId: params.escalationId,
              txSig: resSig,
            });
          }
        } catch {
          // Transient RPC error; next poll retries
        }
      };

      unsubRealtime = params.supabase.subscribeVaultOps(params.vaultPda, {
        onEscalationUpdate: (row) => inspectDbRow(row),
      });

      dbTimer = setInterval(async () => {
        if (settled) return;
        if (this.nowMs() > clampedDeadlineMs) {
          finish({ outcome: "expired", escalationId: params.escalationId });
          return;
        }
        try {
          const row = await params.supabase.getEscalationById(params.escalationId);
          if (row) inspectDbRow(row);
        } catch {
          // Bridge outage does not break hold; RPC poller continues
        }
      }, this.dbPollMs);

      rpcTimer = setInterval(() => {
        void inspectRpc();
      }, this.rpcPollMs);
    });
  }
}
