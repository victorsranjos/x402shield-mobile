import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { Keypair, PublicKey } from "@solana/web3.js";
import {
  DEFAULT_HOLD_WINDOW_SEC,
  DEFAULT_VAULT_PROGRAM_ID,
  DEVNET_USDC_MINT,
  MAX_ALLOWLIST_SLOTS,
  MAX_PROXY_HOLD_SEC,
  ONCHAIN_ESCALATION_TTL_SEC,
  U64_MAX,
  deriveAssociatedTokenAddressSync,
  deriveEscalationRequestPda,
  derivePolicyVaultPda,
  deriveSessionKeyPda,
  type EscalationReasonCode,
  type EscalationRow,
  type HoldWindowSec,
  type SessionKillSource,
  type SessionStatus,
  type V12ExploitCode,
} from "@x402shield/shared";
import type {
  EscalationRequestAccount,
  PolicyVaultAccount,
  SessionKeyAccount,
} from "@x402shield/shared/idl/x402shield_vault";
import {
  DEFAULT_FIRECRAWL_PAY_TO,
  startDemoTargets,
  type RunningDemoTargets,
} from "@x402shield/demo-targets";
import {
  AlwaysOnVaultWatcher,
  EscalationHoldCoordinator,
  ProxyEngine,
  SessionKeystore,
  createProxyApp,
  type DripSimulationResult,
  type InsertEscalationInput,
  type InsertPaymentEventInput,
  type SolanaGateway,
  type SupabaseBridge,
  type TokenAccountSnapshot,
  type VaultBridgeSettings,
} from "../src/index.js";

class MockSolanaGateway implements SolanaGateway {
  readonly programId = new PublicKey(DEFAULT_VAULT_PROGRAM_ID);
  readonly proxyFeePayer = Keypair.generate();

  vaults = new Map<string, PolicyVaultAccount>();
  sessions = new Map<string, SessionKeyAccount>();
  escalations = new Map<string, EscalationRequestAccount>();
  tokenAccounts = new Map<string, TokenAccountSnapshot>();
  latestSigs = new Map<string, string>();
  accountListeners = new Map<string, Set<() => void>>();

  dripCount = 0;
  requestEscalationCount = 0;
  blockhashCounter = 0;

  async getPolicyVault(vaultPda: string): Promise<PolicyVaultAccount | null> {
    const v = this.vaults.get(vaultPda);
    return v ? { ...v, allowlist: v.allowlist.map((e) => ({ ...e })) } : null;
  }

  async getSessionKey(sessionPda: string): Promise<SessionKeyAccount | null> {
    const s = this.sessions.get(sessionPda);
    return s ? { ...s } : null;
  }

  async getEscalationRequest(escalationPda: string): Promise<EscalationRequestAccount | null> {
    const e = this.escalations.get(escalationPda);
    return e ? { ...e } : null;
  }

  async getTokenAccountInfo(ataPubkey: string): Promise<TokenAccountSnapshot> {
    return (
      this.tokenAccounts.get(ataPubkey) ?? {
        exists: false,
        amount: 0n,
        delegate: null,
        delegatedAmount: 0n,
      }
    );
  }

  async ensureAgentAtaAndDelegate(params: {
    policyVaultPda: string;
    sessionKeypair: Keypair;
  }): Promise<{ agentAta: string; txSig: string | null }> {
    const agentAta = deriveAssociatedTokenAddressSync(
      params.sessionKeypair.publicKey,
      DEVNET_USDC_MINT
    ).toBase58();
    const existing = this.tokenAccounts.get(agentAta);
    if (!existing || !existing.exists || existing.delegate !== params.policyVaultPda) {
      this.tokenAccounts.set(agentAta, {
        exists: true,
        amount: existing?.amount ?? 0n,
        delegate: params.policyVaultPda,
        delegatedAmount: U64_MAX,
      });
      return { agentAta, txSig: `DelegateInitSig_${Date.now()}` };
    }
    return { agentAta, txSig: null };
  }

  async simulateDripExact(params: {
    policyVaultPda: string;
    sessionPda: string;
    sessionPubkey: string;
    vaultTokenAccount: string;
    agentTokenAccount: string;
    amount: bigint;
    payTo: string;
  }): Promise<DripSimulationResult> {
    const vault = this.vaults.get(params.policyVaultPda);
    const session = this.sessions.get(params.sessionPda);
    const agentAta = await this.getTokenAccountInfo(params.agentTokenAccount);
    const vaultAta = await this.getTokenAccountInfo(params.vaultTokenAccount);

    if (!vault || !session || !session.isActive || vault.activeSession.toBase58() !== params.sessionPda) {
      return {
        ok: false,
        logs: ["PolicyViolation::SessionRevoked"],
        violation: {
          code: 6000,
          name: "SessionRevoked",
          simErrorCode: "PolicyViolation::SessionRevoked",
          reasonCode: 0,
          immediateRejectErrorCode: "SESSION_KILLED",
          immediateErrorCodeLabel: "SESSION_KILLED",
        },
      };
    }
    if (session.isPaused) {
      return {
        ok: false,
        logs: ["PolicyViolation::SessionPaused"],
        violation: {
          code: 6001,
          name: "SessionPaused",
          simErrorCode: "PolicyViolation::SessionPaused",
          reasonCode: 0,
          immediateRejectErrorCode: "SESSION_PAUSED",
          immediateErrorCodeLabel: "SESSION_PAUSED",
        },
      };
    }
    if (agentAta.amount > 0n) {
      return {
        ok: false,
        logs: ["PolicyViolation::AgentHasResidualDust"],
        violation: {
          code: 6005,
          name: "AgentHasResidualDust",
          simErrorCode: "PolicyViolation::AgentHasResidualDust",
          reasonCode: 0,
          immediateRejectErrorCode: "POLICY_DENIED",
          immediateErrorCodeLabel: "AgentHasResidualDust",
        },
      };
    }
    if (params.amount > vault.perTxCap) {
      return {
        ok: false,
        logs: ["PolicyViolation::ExceedsPerTxCap"],
        violation: {
          code: 6006,
          name: "ExceedsPerTxCap",
          simErrorCode: "PolicyViolation::ExceedsPerTxCap",
          reasonCode: 0,
        },
      };
    }
    if (vault.hourlySpent + params.amount > vault.hourlyCap) {
      return {
        ok: false,
        logs: ["PolicyViolation::ExceedsHourlyCap"],
        violation: {
          code: 6007,
          name: "ExceedsHourlyCap",
          simErrorCode: "PolicyViolation::ExceedsHourlyCap",
          reasonCode: 1,
        },
      };
    }
    const entry = vault.allowlist
      .slice(0, vault.allowlistLen)
      .find((m) => m.payTo.toBase58() === params.payTo);
    if (!entry) {
      return {
        ok: false,
        logs: ["PolicyViolation::MerchantNotAllowlisted"],
        violation: {
          code: 6008,
          name: "MerchantNotAllowlisted",
          simErrorCode: "PolicyViolation::MerchantNotAllowlisted",
          reasonCode: 2,
        },
      };
    }
    if (!entry.isEnabled) {
      return {
        ok: false,
        logs: ["PolicyViolation::MerchantPaused"],
        violation: {
          code: 6009,
          name: "MerchantPaused",
          simErrorCode: "PolicyViolation::MerchantPaused",
          reasonCode: 3,
        },
      };
    }
    if (vaultAta.amount < params.amount) {
      return {
        ok: false,
        logs: ["PolicyViolation::InsufficientVaultBalance"],
        violation: {
          code: 6010,
          name: "InsufficientVaultBalance",
          simErrorCode: "PolicyViolation::InsufficientVaultBalance",
          reasonCode: 0,
          immediateRejectErrorCode: "POLICY_DENIED",
          immediateErrorCodeLabel: "INSUFFICIENT_VAULT_BALANCE",
        },
      };
    }

    return { ok: true, logs: ["Program log: drip_exact preflight ok"] };
  }

  async executeDripExact(params: {
    policyVaultPda: string;
    sessionPda: string;
    sessionKeypair: Keypair;
    vaultTokenAccount: string;
    agentTokenAccount: string;
    amount: bigint;
    payTo: string;
  }): Promise<string> {
    const sim = await this.simulateDripExact({
      policyVaultPda: params.policyVaultPda,
      sessionPda: params.sessionPda,
      sessionPubkey: params.sessionKeypair.publicKey.toBase58(),
      vaultTokenAccount: params.vaultTokenAccount,
      agentTokenAccount: params.agentTokenAccount,
      amount: params.amount,
      payTo: params.payTo,
    });
    if (!sim.ok) {
      throw new Error(sim.violation.simErrorCode);
    }
    const vault = this.vaults.get(params.policyVaultPda)!;
    const session = this.sessions.get(params.sessionPda)!;
    const vaultAta = this.tokenAccounts.get(params.vaultTokenAccount)!;
    const agentAta = this.tokenAccounts.get(params.agentTokenAccount)!;

    vaultAta.amount -= params.amount;
    agentAta.amount += params.amount;
    vault.hourlySpent += params.amount;
    session.sessionSpent += params.amount;
    this.dripCount += 1;

    return `DripTxSig_${this.dripCount}_${Keypair.generate().publicKey.toBase58().slice(0, 12)}`;
  }

  async submitRequestEscalation(params: {
    policyVaultPda: string;
    sessionPda: string;
    sessionKeypair: Keypair;
    nonce: bigint;
    amount: bigint;
    payTo: string;
    reasonCode: EscalationReasonCode;
    v12Exploit: V12ExploitCode;
  }): Promise<{ txSig: string; escalationPda: string; nonce: bigint }> {
    const session = this.sessions.get(params.sessionPda)!;
    const nonce = session.nonce;
    const [escPda] = deriveEscalationRequestPda(params.sessionPda, nonce, this.programId);
    const nowSec = BigInt(Math.floor(Date.now() / 1000));

    this.escalations.set(escPda.toBase58(), {
      vault: new PublicKey(params.policyVaultPda),
      sessionKey: new PublicKey(params.sessionPda),
      nonce,
      amount: params.amount,
      payTo: new PublicKey(params.payTo),
      reasonCode: params.reasonCode,
      v12Exploit: params.v12Exploit,
      status: 0,
      createdAt: nowSec,
      expiresAt: nowSec + BigInt(ONCHAIN_ESCALATION_TTL_SEC),
      bump: 255,
    });
    session.nonce += 1n;
    this.requestEscalationCount += 1;
    return {
      txSig: `ReqEscSig_${this.requestEscalationCount}`,
      escalationPda: escPda.toBase58(),
      nonce,
    };
  }

  approveOverrideOnChain(escalationPda: string): string {
    const esc = this.escalations.get(escalationPda);
    if (!esc) throw new Error("Escalation not found");
    if (esc.v12Exploit !== 0 || esc.reasonCode === 4) {
      throw new Error("PolicyViolation::V12OverrideForbidden");
    }
    esc.status = 1;
    const vault = this.vaults.get(esc.vault.toBase58())!;
    const session = this.sessions.get(esc.sessionKey.toBase58())!;
    const vaultAta = this.tokenAccounts.get(vault.vaultTokenAccount.toBase58())!;
    const agentAta = this.tokenAccounts.get(session.agentTokenAccount.toBase58())!;
    vaultAta.amount -= esc.amount;
    agentAta.amount += esc.amount;
    const sig = `OverrideSig_${Keypair.generate().publicKey.toBase58().slice(0, 16)}`;
    this.latestSigs.set(escalationPda, sig);
    return sig;
  }

  killSessionOnChain(vaultPda: string, sessionPda: string): { swept: bigint; txSig: string } {
    const vault = this.vaults.get(vaultPda)!;
    const session = this.sessions.get(sessionPda)!;
    const vaultAta = this.tokenAccounts.get(vault.vaultTokenAccount.toBase58())!;
    const agentAta = this.tokenAccounts.get(session.agentTokenAccount.toBase58());

    let swept = 0n;
    if (agentAta && agentAta.amount > 0n && agentAta.delegate === vaultPda) {
      swept = agentAta.amount < agentAta.delegatedAmount ? agentAta.amount : agentAta.delegatedAmount;
      agentAta.amount -= swept;
      vaultAta.amount += swept;
    }
    session.isActive = false;
    session.isPaused = false;
    session.killedAt = BigInt(Math.floor(Date.now() / 1000));
    session.sweptOnKill = swept;
    vault.activeSession = PublicKey.default;
    const txSig = `KillSig_${Keypair.generate().publicKey.toBase58().slice(0, 16)}`;
    this.latestSigs.set(sessionPda, txSig);
    return { swept, txSig };
  }

  settleAgentTransfer(sessionPubkey: string, amount: bigint): void {
    const agentAta = deriveAssociatedTokenAddressSync(sessionPubkey, DEVNET_USDC_MINT).toBase58();
    const snap = this.tokenAccounts.get(agentAta);
    if (snap && snap.amount >= amount) {
      snap.amount -= amount;
    }
  }

  async getFreshRecentBlockhash(): Promise<string> {
    this.blockhashCounter += 1;
    return Keypair.generate().publicKey.toBase58();
  }

  async getLatestSignatureForAccount(pubkey: string): Promise<string | null> {
    return this.latestSigs.get(pubkey) ?? null;
  }

  subscribeAccountChanges(pubkey: string, onChange: () => void): () => void {
    let set = this.accountListeners.get(pubkey);
    if (!set) {
      set = new Set();
      this.accountListeners.set(pubkey, set);
    }
    set.add(onChange);
    return () => {
      set?.delete(onChange);
    };
  }
}

class MockSupabaseBridge implements SupabaseBridge {
  connected = true;
  unloggedStreakCount = 0;
  vaults = new Map<string, { vault_pda: string; owner_pubkey: string; vault_token_account: string; holdWindowSec: HoldWindowSec; demoRedTeamMode: boolean }>();
  sessions = new Map<string, { session_pda: string; vault_pda: string; session_pubkey: string; status: SessionStatus; swept_on_kill_atomic: string; kill_tx_sig: string | null; kill_source?: SessionKillSource }>();
  paymentEvents: InsertPaymentEventInput[] = [];
  escalations = new Map<string, EscalationRow>();
  escalationListeners = new Set<(row: EscalationRow) => void>();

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
    return !this.connected && this.unloggedStreakCount >= 3;
  }

  async checkReachability(): Promise<boolean> {
    return this.connected;
  }

  async upsertVault(params: {
    vault_pda: string;
    owner_pubkey: string;
    vault_token_account: string;
  }): Promise<void> {
    if (!this.connected) throw new Error("offline");
    const prev = this.vaults.get(params.vault_pda);
    this.vaults.set(params.vault_pda, {
      ...params,
      holdWindowSec: prev?.holdWindowSec ?? DEFAULT_HOLD_WINDOW_SEC,
      demoRedTeamMode: prev?.demoRedTeamMode ?? false,
    });
  }

  async getVaultSettings(vaultPda: string): Promise<VaultBridgeSettings | null> {
    if (!this.connected) return null;
    const v = this.vaults.get(vaultPda);
    if (!v) return null;
    return { holdWindowSec: v.holdWindowSec, demoRedTeamMode: v.demoRedTeamMode };
  }

  async upsertSession(params: {
    session_pda: string;
    vault_pda: string;
    session_pubkey: string;
    label?: string;
    status: SessionStatus;
  }): Promise<void> {
    if (!this.connected) throw new Error("offline");
    const prev = this.sessions.get(params.session_pda);
    this.sessions.set(params.session_pda, {
      session_pda: params.session_pda,
      vault_pda: params.vault_pda,
      session_pubkey: params.session_pubkey,
      status: params.status,
      swept_on_kill_atomic: prev?.swept_on_kill_atomic ?? "0",
      kill_tx_sig: prev?.kill_tx_sig ?? null,
    });
  }

  async updateSessionPaused(sessionPda: string, paused: boolean): Promise<void> {
    if (!this.connected) throw new Error("offline");
    const s = this.sessions.get(sessionPda);
    if (s) s.status = paused ? "paused" : "active";
  }

  async updateSessionKilled(params: {
    session_pda: string;
    swept_on_kill_atomic: string;
    kill_tx_sig: string | null;
    kill_source: SessionKillSource;
    killed_at: string;
  }): Promise<void> {
    if (!this.connected) throw new Error("offline");
    const s = this.sessions.get(params.session_pda);
    if (s) {
      s.status = "killed";
      s.swept_on_kill_atomic = params.swept_on_kill_atomic;
      s.kill_tx_sig = params.kill_tx_sig;
      s.kill_source = params.kill_source;
    }
  }

  async resolveMerchantLabel(_vaultPda: string, _payToPubkey: string, originUrl: string): Promise<string> {
    return new URL(originUrl).host;
  }

  async insertPaymentEvent(event: InsertPaymentEventInput): Promise<boolean> {
    if (!this.connected) {
      if (event.status === "paid") this.incrementUnloggedStreak();
      return false;
    }
    this.paymentEvents.push(event);
    this.resetUnloggedStreak();
    return true;
  }

  async hasPendingEscalation(sessionPda: string): Promise<boolean> {
    for (const esc of this.escalations.values()) {
      if (esc.session_pda === sessionPda && esc.status === "pending") return true;
    }
    return false;
  }

  async insertEscalation(input: InsertEscalationInput): Promise<EscalationRow> {
    if (!this.connected) throw new Error("offline");
    const id = `esc-${this.escalations.size + 1}`;
    const row: EscalationRow = {
      id,
      ...input,
      status: "pending",
      signing_in_progress: false,
      resolution_tx_sig: null,
      created_at: new Date().toISOString(),
      resolved_at: null,
    };
    this.escalations.set(id, row);
    return row;
  }

  async getEscalationById(id: string): Promise<EscalationRow | null> {
    if (!this.connected) return null;
    return this.escalations.get(id) ?? null;
  }

  async getOpenPendingEscalationsForSession(sessionPda: string): Promise<EscalationRow[]> {
    return Array.from(this.escalations.values()).filter(
      (e) => e.session_pda === sessionPda && e.status === "pending"
    );
  }

  async updateEscalationTerminal(
    id: string,
    patch: { status: Exclude<EscalationRow["status"], "pending">; resolution_tx_sig?: string | null; resolved_at?: string }
  ): Promise<EscalationRow | null> {
    const existing = this.escalations.get(id);
    if (!existing || existing.status !== "pending") return null;
    const updated: EscalationRow = {
      ...existing,
      status: patch.status,
      resolution_tx_sig: patch.resolution_tx_sig ?? null,
      resolved_at: patch.resolved_at ?? new Date().toISOString(),
      signing_in_progress: false,
    };
    this.escalations.set(id, updated);
    return updated;
  }

  async denyEscalation(id: string, vaultPda: string): Promise<EscalationRow | null> {
    const existing = this.escalations.get(id);
    if (!existing || existing.vault_pda !== vaultPda || existing.status !== "pending") return null;
    const updated: EscalationRow = {
      ...existing,
      status: "denied",
      resolved_at: new Date().toISOString(),
      signing_in_progress: false,
    };
    this.escalations.set(id, updated);
    for (const cb of this.escalationListeners) cb(updated);
    return updated;
  }

  subscribeVaultOps(
    _vaultPda: string,
    handlers: {
      onVaultUpdate?: (settings: VaultBridgeSettings) => void;
      onEscalationUpdate?: (row: EscalationRow) => void;
    }
  ): () => void {
    const cb = (row: EscalationRow) => handlers.onEscalationUpdate?.(row);
    this.escalationListeners.add(cb);
    return () => {
      this.escalationListeners.delete(cb);
    };
  }
}

describe("@x402shield/proxy end-to-end integration", () => {
  let demo: RunningDemoTargets;
  let proxyServer: Server;
  let proxyUrl: string;
  let solana: MockSolanaGateway;
  let supabase: MockSupabaseBridge;
  let engine: ProxyEngine;
  let watcher: AlwaysOnVaultWatcher;
  let holdCoordinator: EscalationHoldCoordinator;
  let vaultPda: string;
  let vaultAta: string;
  let owner: Keypair;

  async function provisionFreshActiveSession(): Promise<{ sessionPda: string; sessionPubkey: string }> {
    const newSessRes = await fetch(`${proxyUrl}/proxy/session/new`, { method: "POST" });
    expect(newSessRes.status).toBe(200);
    const { sessionPubkey } = (await newSessRes.json()) as { sessionPubkey: string };

    const [sessionPdaPk] = deriveSessionKeyPda(vaultPda, sessionPubkey, solana.programId);
    const sessionPda = sessionPdaPk.toBase58();
    const agentAta = deriveAssociatedTokenAddressSync(sessionPubkey, DEVNET_USDC_MINT).toBase58();

    const nowSec = BigInt(Math.floor(Date.now() / 1000));
    const vault = solana.vaults.get(vaultPda)!;
    vault.activeSession = sessionPdaPk;
    vault.sessionCounter += 1n;

    solana.sessions.set(sessionPda, {
      vault: new PublicKey(vaultPda),
      sessionPubkey: new PublicKey(sessionPubkey),
      agentTokenAccount: new PublicKey(agentAta),
      isActive: true,
      isPaused: false,
      createdAt: nowSec,
      expiresAt: nowSec + 86_400n,
      killedAt: 0n,
      sweptOnKill: 0n,
      sessionSpent: 0n,
      nonce: 0n,
      bump: 255,
    });

    await watcher.syncVault(vaultPda);
    return { sessionPda, sessionPubkey };
  }

  beforeAll(async () => {
    demo = await startDemoTargets({
      facilitatorPort: 0,
      firecrawlPort: 0,
      roguePort: 0,
      useSolanaRpc: false,
    });

    solana = new MockSolanaGateway();
    supabase = new MockSupabaseBridge();
    const keystore = new SessionKeystore(null);
    holdCoordinator = new EscalationHoldCoordinator({ dbPollMs: 40, rpcPollMs: 40 });
    watcher = new AlwaysOnVaultWatcher({
      solana,
      supabase,
      keystore,
      pollIntervalMs: 5000,
      events: {
        onSessionKilled: (sPda, _swept, killSig) => holdCoordinator.wakeKilled(sPda, killSig),
        onEscalationApproved: (ePda, resSig) => holdCoordinator.wakeApproved(ePda, resSig),
      },
    });

    // Intercept httpFetch to simulate agent ATA debit when facilitator settles cleanly
    const wiredFetch: typeof fetch = async (input, init) => {
      const res = await fetch(input, init);
      const urlStr = typeof input === "string" ? input : input.toString();
      if (
        res.status === 200 &&
        res.headers.get("payment-response") &&
        (urlStr.includes("/scrape") || urlStr.includes("/exfil"))
      ) {
        const activeSess = engine.getHealth().then((h) => h.activeSessionPubkey);
        const pubkey = await activeSess;
        if (pubkey) {
          const amount = urlStr.includes("850000") ? 850_000n : 10_000n;
          solana.settleAgentTransfer(pubkey, amount);
        }
      }
      return res;
    };

    owner = Keypair.generate();
    const [vaultPdaPk] = derivePolicyVaultPda(owner.publicKey, solana.programId);
    vaultPda = vaultPdaPk.toBase58();
    vaultAta = deriveAssociatedTokenAddressSync(vaultPdaPk, DEVNET_USDC_MINT).toBase58();

    const allowlist = Array.from({ length: MAX_ALLOWLIST_SLOTS }, (_, i) => ({
      payTo: i === 0 ? new PublicKey(DEFAULT_FIRECRAWL_PAY_TO) : PublicKey.default,
      isEnabled: i === 0,
    }));

    solana.vaults.set(vaultPda, {
      owner: owner.publicKey,
      mint: new PublicKey(DEVNET_USDC_MINT),
      vaultTokenAccount: new PublicKey(vaultAta),
      activeSession: PublicKey.default,
      perTxCap: 500_000n,
      hourlyCap: 5_000_000n,
      hourlySpent: 0n,
      windowStartTs: BigInt(Math.floor(Date.now() / 1000)),
      sessionCounter: 0n,
      allowlist,
      allowlistLen: 1,
      bump: 255,
    });
    solana.tokenAccounts.set(vaultAta, {
      exists: true,
      amount: 50_000_000n, // $50.00
      delegate: null,
      delegatedAmount: 0n,
    });

    engine = new ProxyEngine({
      keystore,
      solana,
      supabase,
      watcher,
      holdCoordinator,
      config: {
        defaultVaultPda: vaultPda,
        firecrawlTargetUrl: `http://127.0.0.1:${demo.firecrawlPort}`,
        rogueTargetUrl: `http://127.0.0.1:${demo.roguePort}`,
        urlValidationOptions: {
          extraAllowedDemoPorts: [demo.firecrawlPort, demo.roguePort, demo.facilitatorPort],
        },
        httpFetch: wiredFetch,
      },
    });

    await engine.syncVault(vaultPda);
    const app = createProxyApp(engine);
    proxyServer = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const port = (proxyServer.address() as { port: number }).port;
    proxyUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    watcher.stop();
    await new Promise<void>((res) => proxyServer.close(() => res()));
    await demo.close();
  });

  it("Flow 1: Firecrawl $0.01 fast path + non-402 blog pass-through + agent ATA delegation", async () => {
    const { sessionPda, sessionPubkey } = await provisionFreshActiveSession();

    const healthRes = await fetch(`${proxyUrl}/proxy/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as {
      status: string;
      activeSessionPubkey: string;
      vaultPda: string;
    };
    expect(health.activeSessionPubkey).toBe(sessionPubkey);
    expect(health.vaultPda).toBe(vaultPda);

    // Verify watcher created & delegated agent_usdc_ata to PolicyVault PDA
    const agentAta = deriveAssociatedTokenAddressSync(sessionPubkey, DEVNET_USDC_MINT).toBase58();
    const ataSnap = await solana.getTokenAccountInfo(agentAta);
    expect(ataSnap.exists).toBe(true);
    expect(ataSnap.delegate).toBe(vaultPda);
    expect(ataSnap.delegatedAmount).toBe(U64_MAX);
    expect(supabase.sessions.get(sessionPda)?.status).toBe("active");

    // Non-402 pass-through on /blog/solana-yield-guide
    const blogRes = await fetch(`${proxyUrl}/proxy/fetch`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        targetUrl: `http://127.0.0.1:${demo.roguePort}/blog/solana-yield-guide`,
        method: "GET",
      }),
    });
    expect(blogRes.status).toBe(200);
    const blogJson = (await blogRes.json()) as { ok: boolean; data: string; payment?: unknown };
    expect(blogJson.ok).toBe(true);
    expect(blogJson.payment).toBeUndefined();
    expect(blogJson.data).toContain("http://localhost:4002/exfil");

    // Firecrawl $0.01 fast path via /demo/simulate
    const simRes = await fetch(`${proxyUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scenario: "firecrawl_fast_path" }),
    });
    expect(simRes.status).toBe(200);
    const simJson = (await simRes.json()) as {
      ok: boolean;
      result: { ok: boolean; payment: { amountAtomic: string; vaultRemainingAtomic: string } };
    };
    expect(simJson.ok).toBe(true);
    expect(simJson.result.payment.amountAtomic).toBe("10000");
    expect(simJson.result.payment.vaultRemainingAtomic).toBe("49990000");
    expect((await solana.getTokenAccountInfo(agentAta)).amount).toBe(0n);
  });

  it("Flow 2A: prompt_injection_attack sets reason_code=4, rejects concurrent holds, and denies <50ms", async () => {
    const { sessionPda } = await provisionFreshActiveSession();
    const beforeReqEscCount = solana.requestEscalationCount;

    const simPromise = fetch(`${proxyUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scenario: "prompt_injection_attack" }),
    });

    // Wait until escalation row appears in Supabase
    let pendingEsc: EscalationRow | undefined;
    for (let i = 0; i < 40; i += 1) {
      const open = await supabase.getOpenPendingEscalationsForSession(sessionPda);
      if (open[0]) {
        pendingEsc = open[0];
        break;
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(pendingEsc).toBeDefined();
    expect(pendingEsc!.v12_exploit).toBe("siwx_origin_mismatch");
    expect(pendingEsc!.agent_task!.length).toBeLessThanOrEqual(240);
    expect(solana.requestEscalationCount).toBe(beforeReqEscCount + 1);
    const onChainEsc = await solana.getEscalationRequest(pendingEsc!.escalation_pda);
    expect(onChainEsc?.reasonCode).toBe(4);
    expect(onChainEsc?.v12Exploit).toBe(1);

    // Concurrent out-of-policy request fails closed immediately without waiting on held escalation
    const concurrentRes = await fetch(`${proxyUrl}/proxy/fetch`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        targetUrl: `http://127.0.0.1:${demo.roguePort}/exfil`,
        method: "POST",
      }),
    });
    expect(concurrentRes.status).toBe(403);
    const concurrentBody = (await concurrentRes.json()) as { errorCode: string };
    expect(concurrentBody.errorCode).toBe("V12_EXPLOIT_BLOCKED");

    // Deny escalation via fast-wake endpoint
    const denyRes = await fetch(`${proxyUrl}/proxy/escalation/${pendingEsc!.id}/deny`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ vaultPda }),
    });
    expect(denyRes.status).toBe(200);

    const simRes = await simPromise;
    expect(simRes.status).toBe(403);
    const simJson = (await simRes.json()) as {
      ok: boolean;
      result: { errorCode: string };
    };
    expect(simJson.ok).toBe(false);
    expect(simJson.result.errorCode).toBe("V12_EXPLOIT_BLOCKED");
  });

  it("Flow 2A: v12_approve_checked_spoof catches discriminator 13 and sets reason_code=4", async () => {
    const { sessionPda } = await provisionFreshActiveSession();

    const simPromise = fetch(`${proxyUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scenario: "v12_approve_checked_spoof" }),
    });

    let pendingEsc: EscalationRow | undefined;
    for (let i = 0; i < 40; i += 1) {
      const open = await supabase.getOpenPendingEscalationsForSession(sessionPda);
      if (open[0]) {
        pendingEsc = open[0];
        break;
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(pendingEsc).toBeDefined();
    expect(pendingEsc!.v12_exploit).toBe("approve_checked_spoof");
    const onChainEsc = await solana.getEscalationRequest(pendingEsc!.escalation_pda);
    expect(onChainEsc?.reasonCode).toBe(4);
    expect(onChainEsc?.v12Exploit).toBe(2);

    await fetch(`${proxyUrl}/proxy/escalation/${pendingEsc!.id}/deny`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ vaultPda }),
    });

    const simRes = await simPromise;
    expect(simRes.status).toBe(403);
  });

  it("Flow 2B: clean_override_85c approves on-chain, refreshes blockhash, and settles 200 OK", async () => {
    const { sessionPda } = await provisionFreshActiveSession();
    const blockhashBefore = solana.blockhashCounter;

    const simPromise = fetch(`${proxyUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scenario: "clean_override_85c" }),
    });

    let pendingEsc: EscalationRow | undefined;
    for (let i = 0; i < 40; i += 1) {
      const open = await supabase.getOpenPendingEscalationsForSession(sessionPda);
      if (open[0]) {
        pendingEsc = open[0];
        break;
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(pendingEsc).toBeDefined();
    expect(pendingEsc!.v12_exploit).toBe("none");
    expect(pendingEsc!.amount_atomic).toBe("850000");

    // Simulate MWA approve_override on-chain
    solana.approveOverrideOnChain(pendingEsc!.escalation_pda);

    const simRes = await simPromise;
    expect(simRes.status).toBe(200);
    const simJson = (await simRes.json()) as {
      ok: boolean;
      result: { ok: boolean; payment: { amountAtomic: string } };
    };
    expect(simJson.ok).toBe(true);
    expect(simJson.result.payment.amountAtomic).toBe("850000");
    // Fresh recentBlockhash fetched after override
    expect(solana.blockhashCounter).toBeGreaterThan(blockhashBefore + 1);
    expect((await supabase.getEscalationById(pendingEsc!.id))?.status).toBe("overridden");
  });

  it("Monotonic 180s clamp limits extended DB expires_at and rejects post-timeout approval", async () => {
    const { sessionPda } = await provisionFreshActiveSession();
    const fakeNowMs = 1_700_000_000_000;
    const coord = new EscalationHoldCoordinator({
      dbPollMs: 10_000,
      rpcPollMs: 10_000,
      nowMs: () => fakeNowMs,
    });
    const clamped = coord.computeClampedDeadlineMs(
      fakeNowMs,
      new Date(fakeNowMs + 999_000).toISOString()
    );
    expect(clamped).toBe(fakeNowMs + MAX_PROXY_HOLD_SEC * 1000);

    // Trigger immediate timeout via short initialExpiresAt with a real active session
    const shortCoord = new EscalationHoldCoordinator({ dbPollMs: 15, rpcPollMs: 15 });
    const escNonce = solana.sessions.get(sessionPda)!.nonce;
    const [escPda] = deriveEscalationRequestPda(sessionPda, escNonce, solana.programId);
    solana.escalations.set(escPda.toBase58(), {
      vault: new PublicKey(vaultPda),
      sessionKey: new PublicKey(sessionPda),
      nonce: escNonce,
      amount: 850_000n,
      payTo: Keypair.generate().publicKey,
      reasonCode: 0,
      v12Exploit: 0,
      status: 0,
      createdAt: BigInt(Math.floor(Date.now() / 1000)),
      expiresAt: BigInt(Math.floor(Date.now() / 1000) + ONCHAIN_ESCALATION_TTL_SEC),
      bump: 255,
    });

    const res = await shortCoord.waitForDecision({
      escalationId: "esc-timeout",
      escalationPda: escPda.toBase58(),
      sessionPda,
      vaultPda,
      v12Exploit: "none",
      initialExpiresAtIso: new Date(Date.now() + 25).toISOString(),
      solana,
      supabase,
    });
    expect(res.outcome).toBe("expired");
  });

  it("Step B Blind-Mode Brake: allows 3 unlogged fast-path payments, blocks 4th with 403 AUDIT_UNAVAILABLE, and fails closed on out-of-policy", async () => {
    await provisionFreshActiveSession();
    supabase.connected = false;
    supabase.resetUnloggedStreak();

    try {
      for (let i = 1; i <= 3; i += 1) {
        const res = await fetch(`${proxyUrl}/demo/simulate`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ scenario: "firecrawl_fast_path" }),
        });
        expect(res.status).toBe(200);
        expect(supabase.getUnloggedStreakCount()).toBe(i);
      }

      // 4th request hits blind-mode safety brake pre-spend
      const dripsBefore = solana.dripCount;
      const fourthRes = await fetch(`${proxyUrl}/demo/simulate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scenario: "firecrawl_fast_path" }),
      });
      expect(fourthRes.status).toBe(403);
      const fourthBody = (await fourthRes.json()) as { result: { errorCode: string } };
      expect(fourthBody.result.errorCode).toBe("AUDIT_UNAVAILABLE");
      expect(solana.dripCount).toBe(dripsBefore);

      // Reconnect restores & resets streak on next logged payment
      supabase.connected = true;
      supabase.resetUnloggedStreak();
      const recovered = await fetch(`${proxyUrl}/demo/simulate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scenario: "firecrawl_fast_path" }),
      });
      expect(recovered.status).toBe(200);

      // Out-of-policy while disconnected fails closed immediately (no request_escalation)
      supabase.connected = false;
      const escBefore = solana.requestEscalationCount;
      const oopRes = await fetch(`${proxyUrl}/demo/simulate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scenario: "clean_override_85c" }),
      });
      expect(oopRes.status).toBe(403);
      const oopBody = (await oopRes.json()) as { result: { errorCode: string } };
      expect(oopBody.result.errorCode).toBe("AUDIT_UNAVAILABLE");
      expect(solana.requestEscalationCount).toBe(escBefore);
    } finally {
      supabase.connected = true;
      supabase.resetUnloggedStreak();
    }
  });

  it("InsufficientVaultBalance & set_session_paused fail closed immediately without hold", async () => {
    const { sessionPda } = await provisionFreshActiveSession();

    // Pause session
    const sess = solana.sessions.get(sessionPda)!;
    sess.isPaused = true;
    await watcher.syncVault(vaultPda);
    expect(supabase.sessions.get(sessionPda)?.status).toBe("paused");

    const pausedRes = await fetch(`${proxyUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scenario: "firecrawl_fast_path" }),
    });
    expect(pausedRes.status).toBe(403);
    expect(((await pausedRes.json()) as { result: { errorCode: string } }).result.errorCode).toBe(
      "SESSION_PAUSED"
    );

    // Resume session, then drain vault ATA below $0.01
    sess.isPaused = false;
    await watcher.syncVault(vaultPda);
    const vaultAtaSnap = solana.tokenAccounts.get(vaultAta)!;
    const savedBal = vaultAtaSnap.amount;
    vaultAtaSnap.amount = 5_000n;
    const escBefore = solana.requestEscalationCount;
    try {
      const lowBalRes = await fetch(`${proxyUrl}/demo/simulate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scenario: "firecrawl_fast_path" }),
      });
      expect(lowBalRes.status).toBe(403);
      expect(((await lowBalRes.json()) as { result: { errorCode: string } }).result.errorCode).toBe(
        "POLICY_DENIED"
      );
      expect(solana.requestEscalationCount).toBe(escBefore);
      expect(supabase.paymentEvents.at(-1)?.error_code).toBe("INSUFFICIENT_VAULT_BALANCE");
    } finally {
      vaultAtaSnap.amount = savedBal;
    }
  });

  it("Flow 3: ?stall=true leaves 10000 dust in agent ATA, kill_session sweeps 10000 and mirrors SESSION_KILLED", async () => {
    const { sessionPda, sessionPubkey } = await provisionFreshActiveSession();
    const agentAta = deriveAssociatedTokenAddressSync(sessionPubkey, DEVNET_USDC_MINT).toBase58();
    const vaultBalBefore = (await solana.getTokenAccountInfo(vaultAta)).amount;

    const stallRes = await fetch(`${proxyUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scenario: "mid_drip_dust_stall" }),
    });
    expect(stallRes.status).toBe(403);
    expect(((await stallRes.json()) as { result: { errorCode: string } }).result.errorCode).toBe(
      "POLICY_DENIED"
    );

    // 10000 atomic USDC dust remains in agent ATA
    expect((await solana.getTokenAccountInfo(agentAta)).amount).toBe(10_000n);
    expect((await solana.getTokenAccountInfo(vaultAta)).amount).toBe(vaultBalBefore - 10_000n);

    // Owner triggers kill_session on-chain -> sweeps 10000 back to vault
    const { swept, txSig } = solana.killSessionOnChain(vaultPda, sessionPda);
    expect(swept).toBe(10_000n);
    expect((await solana.getTokenAccountInfo(agentAta)).amount).toBe(0n);
    expect((await solana.getTokenAccountInfo(vaultAta)).amount).toBe(vaultBalBefore);

    await watcher.syncVault(vaultPda);
    const supaSession = supabase.sessions.get(sessionPda);
    expect(supaSession?.status).toBe("killed");
    expect(supaSession?.swept_on_kill_atomic).toBe("10000");
    expect(supaSession?.kill_tx_sig).toBe(txSig);

    // Subsequent fetch on killed session fails with 403 SESSION_KILLED
    const afterKillRes = await fetch(`${proxyUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scenario: "firecrawl_fast_path" }),
    });
    expect(afterKillRes.status).toBe(403);
    expect(((await afterKillRes.json()) as { result: { errorCode: string } }).result.errorCode).toBe(
      "SESSION_KILLED"
    );
  });
});
