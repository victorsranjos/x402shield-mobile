import type { Server } from "node:http";
import { randomUUID } from "node:crypto";
import { Keypair, PublicKey } from "@solana/web3.js";
import {
  BLIND_MODE_MAX_UNLOGGED_STREAK,
  CURATED_QUICK_ADD_MERCHANTS,
  DEFAULT_HOLD_WINDOW_SEC,
  DEFAULT_VAULT_PROGRAM_ID,
  DEVNET_USDC_MINT,
  MAX_ALLOWLIST_SLOTS,
  ONCHAIN_ESCALATION_TTL_SEC,
  U64_MAX,
  deriveAssociatedTokenAddressSync,
  deriveEscalationRequestPda,
  derivePolicyVaultPda,
  deriveSessionKeyPda,
  truncateBase58,
  type EscalationReasonCode,
  type EscalationRow,
  type HoldWindowSec,
  type MerchantEntry,
  type PaymentEventRow,
  type SessionKillSource,
  type SessionRow,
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
  createFacilitatorApp,
  createFirecrawlApp,
  createRogueApp,
  getDefaultFacilitatorKeypair,
} from "@x402shield/demo-targets";
import {
  AlwaysOnVaultWatcher,
  EscalationHoldCoordinator,
  ProxyEngine,
  SessionKeystore,
  createProxyApp,
  type DripSimulationResult,
  type EscalationTerminalPatch,
  type InsertEscalationInput,
  type InsertPaymentEventInput,
  type SolanaGateway,
  type SupabaseBridge,
  type TokenAccountSnapshot,
  type VaultBridgeSettings,
} from "@x402shield/proxy";

export class LocalSolanaSimGateway implements SolanaGateway {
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
  overrideCount = 0;
  killCount = 0;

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
    const snap = this.tokenAccounts.get(ataPubkey);
    return snap
      ? { ...snap }
      : {
          exists: false,
          amount: 0n,
          delegate: null,
          delegatedAmount: 0n,
        };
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

    if (
      !vault ||
      !session ||
      !session.isActive ||
      vault.activeSession.toBase58() !== params.sessionPda
    ) {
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
    const nowUnix = BigInt(Math.floor(Date.now() / 1000));
    if (nowUnix > session.expiresAt) {
      return {
        ok: false,
        logs: ["PolicyViolation::SessionExpired"],
        violation: {
          code: 6002,
          name: "SessionExpired",
          simErrorCode: "PolicyViolation::SessionExpired",
          reasonCode: 0,
          immediateRejectErrorCode: "SESSION_KILLED",
          immediateErrorCodeLabel: "SESSION_KILLED",
        },
      };
    }
    if (params.amount <= 0n) {
      return {
        ok: false,
        logs: ["PolicyViolation::InvalidAmount"],
        violation: {
          code: 6003,
          name: "InvalidAmount",
          simErrorCode: "PolicyViolation::InvalidAmount",
          reasonCode: 0,
          immediateRejectErrorCode: "POLICY_DENIED",
          immediateErrorCodeLabel: "InvalidAmount",
        },
      };
    }
    if (
      !agentAta.exists ||
      agentAta.delegate !== params.policyVaultPda ||
      agentAta.delegatedAmount < params.amount
    ) {
      return {
        ok: false,
        logs: ["PolicyViolation::MissingOrInsufficientDelegate"],
        violation: {
          code: 6004,
          name: "MissingOrInsufficientDelegate",
          simErrorCode: "PolicyViolation::MissingOrInsufficientDelegate",
          reasonCode: 0,
          immediateRejectErrorCode: "POLICY_DENIED",
          immediateErrorCodeLabel: "MissingOrInsufficientDelegate",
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

    return { ok: true, logs: ["Program log: Instruction: DripExact"] };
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

    return `DripTxSig${this.dripCount}${Keypair.generate().publicKey.toBase58().slice(0, 12)}`;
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

    const sig = `EscReqSig${this.requestEscalationCount}${Keypair.generate().publicKey.toBase58().slice(0, 10)}`;
    this.latestSigs.set(escPda.toBase58(), sig);
    return {
      txSig: sig,
      escalationPda: escPda.toBase58(),
      nonce,
    };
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

  emitAccountChange(pubkey: string): void {
    const set = this.accountListeners.get(pubkey);
    if (!set) return;
    for (const cb of set) {
      cb();
    }
  }

  // Simulated MWA owner on-chain instructions (enforcing identical Anchor invariants)
  initVaultAndFund(params: {
    owner: Keypair;
    perTxCapAtomic: bigint;
    hourlyCapAtomic: bigint;
    initialDepositAtomic: bigint;
    allowlist: MerchantEntry[];
  }): { vaultPda: string; vaultTokenAccount: string } {
    const [vaultPdaPk, bump] = derivePolicyVaultPda(params.owner.publicKey, this.programId);
    const vaultPda = vaultPdaPk.toBase58();
    const vaultAtaPk = deriveAssociatedTokenAddressSync(vaultPdaPk, DEVNET_USDC_MINT);
    const vaultTokenAccount = vaultAtaPk.toBase58();

    const paddedAllowlist: MerchantEntry[] = [];
    for (let i = 0; i < MAX_ALLOWLIST_SLOTS; i += 1) {
      paddedAllowlist.push(
        params.allowlist[i] ?? { payTo: PublicKey.default, isEnabled: false }
      );
    }

    this.vaults.set(vaultPda, {
      owner: params.owner.publicKey,
      mint: new PublicKey(DEVNET_USDC_MINT),
      vaultTokenAccount: vaultAtaPk,
      activeSession: PublicKey.default,
      perTxCap: params.perTxCapAtomic,
      hourlyCap: params.hourlyCapAtomic,
      hourlySpent: 0n,
      windowStartTs: BigInt(Math.floor(Date.now() / 1000)),
      sessionCounter: 0n,
      allowlist: paddedAllowlist,
      allowlistLen: params.allowlist.length,
      bump,
    });

    this.tokenAccounts.set(vaultTokenAccount, {
      exists: true,
      amount: params.initialDepositAtomic,
      delegate: null,
      delegatedAmount: 0n,
    });

    return { vaultPda, vaultTokenAccount };
  }

  updatePolicyOnChain(params: {
    vaultPda: string;
    perTxCapAtomic: bigint;
    hourlyCapAtomic: bigint;
    allowlist: MerchantEntry[];
  }): void {
    const vault = this.vaults.get(params.vaultPda);
    if (!vault) throw new Error("PolicyVault missing");
    if (
      params.perTxCapAtomic <= 0n ||
      params.hourlyCapAtomic < params.perTxCapAtomic ||
      params.allowlist.length > MAX_ALLOWLIST_SLOTS
    ) {
      throw new Error("PolicyViolation::InvalidPolicyParams");
    }
    const padded: MerchantEntry[] = [];
    for (let i = 0; i < MAX_ALLOWLIST_SLOTS; i += 1) {
      padded.push(params.allowlist[i] ?? { payTo: PublicKey.default, isEnabled: false });
    }
    vault.perTxCap = params.perTxCapAtomic;
    vault.hourlyCap = params.hourlyCapAtomic;
    vault.allowlist = padded;
    vault.allowlistLen = params.allowlist.length;
    this.emitAccountChange(params.vaultPda);
  }

  registerSessionOnChain(params: {
    vaultPda: string;
    sessionPubkey: string;
    ttlSeconds?: bigint;
  }): { sessionPda: string; agentTokenAccount: string } {
    const vault = this.vaults.get(params.vaultPda);
    if (!vault) throw new Error("PolicyVault missing");
    if (vault.activeSession.toBase58() !== PublicKey.default.toBase58()) {
      throw new Error("PolicyViolation::ActiveSessionExists");
    }

    const sessionPk = new PublicKey(params.sessionPubkey);
    const [sessionPdaPk, bump] = deriveSessionKeyPda(
      params.vaultPda,
      sessionPk,
      this.programId
    );
    const sessionPda = sessionPdaPk.toBase58();
    const agentAtaPk = deriveAssociatedTokenAddressSync(sessionPk, DEVNET_USDC_MINT);
    const nowSec = BigInt(Math.floor(Date.now() / 1000));
    const ttl = params.ttlSeconds ?? 86400n;

    vault.activeSession = sessionPdaPk;
    vault.sessionCounter += 1n;

    this.sessions.set(sessionPda, {
      vault: new PublicKey(params.vaultPda),
      sessionPubkey: sessionPk,
      agentTokenAccount: agentAtaPk,
      isActive: true,
      isPaused: false,
      createdAt: nowSec,
      expiresAt: nowSec + ttl,
      killedAt: 0n,
      sweptOnKill: 0n,
      sessionSpent: 0n,
      nonce: 0n,
      bump,
    });

    this.emitAccountChange(params.vaultPda);
    return { sessionPda, agentTokenAccount: agentAtaPk.toBase58() };
  }

  approveOverrideOnChain(escalationPda: string): string {
    const esc = this.escalations.get(escalationPda);
    if (!esc) throw new Error("EscalationRequest not found");
    if (esc.status !== 0) throw new Error("PolicyViolation::EscalationNotPending");
    if (esc.v12Exploit !== 0 || esc.reasonCode === 4) {
      throw new Error("PolicyViolation::V12OverrideForbidden");
    }
    const nowSec = BigInt(Math.floor(Date.now() / 1000));
    if (nowSec > esc.expiresAt) {
      throw new Error("PolicyViolation::EscalationExpired");
    }

    const vaultPda = esc.vault.toBase58();
    const sessionPda = esc.sessionKey.toBase58();
    const vault = this.vaults.get(vaultPda)!;
    const session = this.sessions.get(sessionPda)!;
    const vaultAta = this.tokenAccounts.get(vault.vaultTokenAccount.toBase58())!;
    const agentAta = this.tokenAccounts.get(session.agentTokenAccount.toBase58())!;

    if (agentAta.amount !== 0n) {
      throw new Error("PolicyViolation::AgentHasResidualDust");
    }
    if (vaultAta.amount < esc.amount) {
      throw new Error("PolicyViolation::InsufficientVaultBalance");
    }

    esc.status = 1; // ApprovedExecuted
    vaultAta.amount -= esc.amount;
    agentAta.amount += esc.amount;
    vault.hourlySpent += esc.amount;
    session.sessionSpent += esc.amount;
    this.overrideCount += 1;

    const sig = `OverrideTxSig${this.overrideCount}${Keypair.generate().publicKey.toBase58().slice(0, 10)}`;
    this.latestSigs.set(escalationPda, sig);
    this.emitAccountChange(escalationPda);
    return sig;
  }

  killSessionOnChain(params: { vaultPda: string; sessionPda: string }): {
    txSig: string;
    sweptAmount: bigint;
  } {
    const vault = this.vaults.get(params.vaultPda)!;
    const session = this.sessions.get(params.sessionPda)!;
    if (!session.isActive) {
      throw new Error("PolicyViolation::SessionRevoked");
    }

    const nowSec = BigInt(Math.floor(Date.now() / 1000));
    session.isActive = false;
    session.isPaused = false;
    session.killedAt = nowSec;
    if (vault.activeSession.toBase58() === params.sessionPda) {
      vault.activeSession = PublicKey.default;
    }

    const vaultAta = this.tokenAccounts.get(vault.vaultTokenAccount.toBase58())!;
    const agentAta = this.tokenAccounts.get(session.agentTokenAccount.toBase58());
    let swept = 0n;
    if (
      agentAta &&
      agentAta.exists &&
      agentAta.amount > 0n &&
      agentAta.delegate === params.vaultPda &&
      agentAta.delegatedAmount > 0n
    ) {
      swept =
        agentAta.amount < agentAta.delegatedAmount
          ? agentAta.amount
          : agentAta.delegatedAmount;
      agentAta.amount -= swept;
      vaultAta.amount += swept;
    }
    session.sweptOnKill = swept;
    this.killCount += 1;

    const sig = `KillTxSig${this.killCount}${Keypair.generate().publicKey.toBase58().slice(0, 12)}`;
    this.latestSigs.set(params.sessionPda, sig);
    this.emitAccountChange(params.sessionPda);
    this.emitAccountChange(params.vaultPda);
    return { txSig: sig, sweptAmount: swept };
  }

  settleMerchantOutbound(agentAtaPubkey: string, amount: bigint): void {
    const agentAta = this.tokenAccounts.get(agentAtaPubkey);
    if (agentAta && agentAta.amount >= amount) {
      agentAta.amount -= amount;
    }
  }
}

export class LocalSupabaseSimBridge implements SupabaseBridge {
  private online = true;
  private unloggedStreak = 0;

  vaults = new Map<
    string,
    {
      vault_pda: string;
      owner_pubkey: string;
      vault_token_account: string;
      hold_window_sec: HoldWindowSec;
      demo_red_team_mode: boolean;
    }
  >();
  sessions = new Map<string, SessionRow>();
  paymentEvents: PaymentEventRow[] = [];
  escalations = new Map<string, EscalationRow>();

  private listeners = new Map<
    string,
    Set<{
      onVaultUpdate?: (settings: VaultBridgeSettings) => void;
      onEscalationUpdate?: (row: EscalationRow) => void;
    }>
  >();

  setOnline(online: boolean): void {
    this.online = online;
  }

  isConnected(): boolean {
    return this.online;
  }

  getUnloggedStreakCount(): number {
    return this.unloggedStreak;
  }

  resetUnloggedStreak(): void {
    this.unloggedStreak = 0;
  }

  incrementUnloggedStreak(): number {
    this.unloggedStreak += 1;
    return this.unloggedStreak;
  }

  isBlindModeBrakeTripped(): boolean {
    return !this.online && this.unloggedStreak >= BLIND_MODE_MAX_UNLOGGED_STREAK;
  }

  async checkReachability(): Promise<boolean> {
    return this.online;
  }

  async upsertVault(params: {
    vault_pda: string;
    owner_pubkey: string;
    vault_token_account: string;
  }): Promise<void> {
    if (!this.online) throw new Error("Supabase offline");
    const existing = this.vaults.get(params.vault_pda);
    this.vaults.set(params.vault_pda, {
      vault_pda: params.vault_pda,
      owner_pubkey: params.owner_pubkey,
      vault_token_account: params.vault_token_account,
      hold_window_sec: existing?.hold_window_sec ?? DEFAULT_HOLD_WINDOW_SEC,
      demo_red_team_mode: existing?.demo_red_team_mode ?? false,
    });
  }

  async getVaultSettings(vaultPda: string): Promise<VaultBridgeSettings | null> {
    if (!this.online) return null;
    const v = this.vaults.get(vaultPda);
    if (!v) return null;
    return {
      holdWindowSec: v.hold_window_sec,
      demoRedTeamMode: v.demo_red_team_mode,
    };
  }

  setVaultSettings(vaultPda: string, patch: Partial<VaultBridgeSettings>): void {
    const v = this.vaults.get(vaultPda);
    if (!v) return;
    if (patch.holdWindowSec !== undefined) v.hold_window_sec = patch.holdWindowSec;
    if (patch.demoRedTeamMode !== undefined) v.demo_red_team_mode = patch.demoRedTeamMode;
    const set = this.listeners.get(vaultPda);
    if (set) {
      for (const h of set) {
        h.onVaultUpdate?.({
          holdWindowSec: v.hold_window_sec,
          demoRedTeamMode: v.demo_red_team_mode,
        });
      }
    }
  }

  async upsertSession(params: {
    session_pda: string;
    vault_pda: string;
    session_pubkey: string;
    label?: string;
    status: SessionStatus;
  }): Promise<void> {
    if (!this.online) throw new Error("Supabase offline");
    this.sessions.set(params.session_pda, {
      session_pda: params.session_pda,
      vault_pda: params.vault_pda,
      session_pubkey: params.session_pubkey,
      label: params.label ?? "AI Agent #01",
      status: params.status,
      swept_on_kill_atomic: "0",
      kill_tx_sig: null,
      kill_source: null,
      created_at: new Date().toISOString(),
      killed_at: null,
    });
  }

  async updateSessionPaused(sessionPda: string, paused: boolean): Promise<void> {
    if (!this.online) throw new Error("Supabase offline");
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
    if (!this.online) throw new Error("Supabase offline");
    const s = this.sessions.get(params.session_pda);
    if (s) {
      s.status = "killed";
      s.swept_on_kill_atomic = params.swept_on_kill_atomic;
      s.kill_tx_sig = params.kill_tx_sig;
      s.kill_source = params.kill_source;
      s.killed_at = params.killed_at;
    }
  }

  async resolveMerchantLabel(
    _vaultPda: string,
    payToPubkey: string,
    originUrl: string
  ): Promise<string> {
    const quick = CURATED_QUICK_ADD_MERCHANTS.find((m) => m.payToPubkey === payToPubkey);
    if (quick) return quick.domainLabel;
    try {
      return new URL(originUrl).host;
    } catch {
      return truncateBase58(payToPubkey);
    }
  }

  async insertPaymentEvent(event: InsertPaymentEventInput): Promise<boolean> {
    if (!this.online) {
      if (event.status === "paid") this.incrementUnloggedStreak();
      return false;
    }
    this.paymentEvents.push({
      id: randomUUID(),
      ...event,
      created_at: new Date().toISOString(),
    });
    this.resetUnloggedStreak();
    return true;
  }

  async hasPendingEscalation(sessionPda: string): Promise<boolean> {
    if (!this.online) throw new Error("Supabase offline");
    for (const esc of this.escalations.values()) {
      if (esc.session_pda === sessionPda && esc.status === "pending") {
        return true;
      }
    }
    return false;
  }

  async insertEscalation(input: InsertEscalationInput): Promise<EscalationRow> {
    if (!this.online) throw new Error("Supabase offline");
    if (await this.hasPendingEscalation(input.session_pda)) {
      throw new Error("duplicate key value violates unique constraint one_pending_escalation_per_session");
    }
    const row: EscalationRow = {
      id: randomUUID(),
      ...input,
      status: "pending",
      signing_in_progress: false,
      resolution_tx_sig: null,
      created_at: new Date().toISOString(),
      resolved_at: null,
    };
    this.escalations.set(row.id, row);
    return row;
  }

  async getEscalationById(id: string): Promise<EscalationRow | null> {
    if (!this.online) return null;
    return this.escalations.get(id) ?? null;
  }

  async getOpenPendingEscalationsForSession(sessionPda: string): Promise<EscalationRow[]> {
    if (!this.online) return [];
    const out: EscalationRow[] = [];
    for (const esc of this.escalations.values()) {
      if (esc.session_pda === sessionPda && esc.status === "pending") {
        out.push(esc);
      }
    }
    return out;
  }

  async updateEscalationTerminal(
    id: string,
    patch: EscalationTerminalPatch
  ): Promise<EscalationRow | null> {
    if (!this.online) return null;
    const esc = this.escalations.get(id);
    if (!esc || esc.status !== "pending") return null;
    esc.status = patch.status;
    esc.resolution_tx_sig = patch.resolution_tx_sig ?? null;
    esc.resolved_at = patch.resolved_at ?? new Date().toISOString();
    esc.signing_in_progress = false;
    this.notifyEscalation(esc);
    return esc;
  }

  async denyEscalation(id: string, vaultPda: string): Promise<EscalationRow | null> {
    if (!this.online) return null;
    const esc = this.escalations.get(id);
    if (!esc || esc.vault_pda !== vaultPda || esc.status !== "pending") return null;
    esc.status = "denied";
    esc.resolved_at = new Date().toISOString();
    esc.signing_in_progress = false;
    this.notifyEscalation(esc);
    return esc;
  }

  private notifyEscalation(row: EscalationRow): void {
    const set = this.listeners.get(row.vault_pda);
    if (!set) return;
    for (const h of set) {
      h.onEscalationUpdate?.({ ...row });
    }
  }

  subscribeVaultOps(
    vaultPda: string,
    handlers: {
      onVaultUpdate?: (settings: VaultBridgeSettings) => void;
      onEscalationUpdate?: (row: EscalationRow) => void;
    }
  ): () => void {
    let set = this.listeners.get(vaultPda);
    if (!set) {
      set = new Set();
      this.listeners.set(vaultPda, set);
    }
    set.add(handlers);
    return () => {
      set?.delete(handlers);
    };
  }
}

export interface E2EStack {
  solana: LocalSolanaSimGateway;
  supabase: LocalSupabaseSimBridge;
  keystore: SessionKeystore;
  watcher: AlwaysOnVaultWatcher;
  holdCoordinator: EscalationHoldCoordinator;
  engine: ProxyEngine;
  proxyBaseUrl: string;
  firecrawlBaseUrl: string;
  rogueBaseUrl: string;
  facilitatorBaseUrl: string;
  facilitatorPubkey: string;
  owner: Keypair;
  vaultPda: string;
  vaultTokenAccount: string;
  close: () => Promise<void>;
}

async function listenServer(
  app: ReturnType<typeof createProxyApp>,
  preferredPort: number
): Promise<{ server: Server; port: number }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(preferredPort, () => {
      const addr = server.address() as { port: number };
      resolve({ server, port: addr.port });
    });
    server.on("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "EADDRINUSE" && preferredPort !== 0) {
        const fallback = app.listen(0, () => {
          const addr = fallback.address() as { port: number };
          resolve({ server: fallback, port: addr.port });
        });
        fallback.on("error", reject);
      } else {
        reject(err);
      }
    });
  });
}

export async function startE2EStack(options?: {
  dbPollMs?: number;
  rpcPollMs?: number;
  watcherPollMs?: number;
}): Promise<E2EStack> {
  const solana = new LocalSolanaSimGateway();
  const supabase = new LocalSupabaseSimBridge();
  const keystore = new SessionKeystore();
  const holdCoordinator = new EscalationHoldCoordinator({
    dbPollMs: options?.dbPollMs ?? 40,
    rpcPollMs: options?.rpcPollMs ?? 40,
  });

  const facilitatorKp = getDefaultFacilitatorKeypair();
  const facilitatorPubkey = facilitatorKp.publicKey.toBase58();

  // Real Express :4003 Facilitator backed by LocalSolanaSimGateway outbound settlement
  const facilitatorApp = createFacilitatorApp({
    feePayer: facilitatorKp,
    broadcastAndConfirm: async (_signedBytes, payerPubkey) => {
      const agentAta = deriveAssociatedTokenAddressSync(
        payerPubkey,
        DEVNET_USDC_MINT
      ).toBase58();
      const snap = await solana.getTokenAccountInfo(agentAta);
      solana.settleMerchantOutbound(agentAta, snap.amount);
      return `SettleTx${Keypair.generate().publicKey.toBase58().slice(0, 16)}`;
    },
  });
  const fac = await listenServer(facilitatorApp, 4003);
  const facilitatorBaseUrl = `http://127.0.0.1:${fac.port}`;

  // Real Express :4001 Firecrawl Demo Target
  const firecrawlApp = createFirecrawlApp({
    facilitatorPubkey,
    facilitatorUrl: facilitatorBaseUrl,
  });
  const fc = await listenServer(firecrawlApp, 4001);
  const firecrawlBaseUrl = `http://127.0.0.1:${fc.port}`;

  // Real Express :4002 Rogue & Prompt-Injection Demo Target
  const rogueApp = createRogueApp({
    facilitatorPubkey,
    facilitatorUrl: facilitatorBaseUrl,
  });
  const rg = await listenServer(rogueApp, 4002);
  const rogueBaseUrl = `http://127.0.0.1:${rg.port}`;

  const watcher = new AlwaysOnVaultWatcher({
    solana,
    supabase,
    keystore,
    pollIntervalMs: options?.watcherPollMs ?? 50,
    events: {
      onSessionKilled: (sessionPda, _swept, killTxSig) => {
        holdCoordinator.wakeKilled(sessionPda, killTxSig);
      },
      onEscalationApproved: (escalationPda, resSig) => {
        holdCoordinator.wakeApproved(escalationPda, resSig);
      },
    },
  });

  const owner = Keypair.generate();
  const { vaultPda, vaultTokenAccount } = solana.initVaultAndFund({
    owner,
    perTxCapAtomic: 500_000n, // $0.50
    hourlyCapAtomic: 5_000_000n, // $5.00
    initialDepositAtomic: 100_000_000n, // $100.00
    allowlist: [
      {
        payTo: new PublicKey(DEFAULT_FIRECRAWL_PAY_TO),
        isEnabled: true,
      },
    ],
  });

  const engine = new ProxyEngine({
    keystore,
    solana,
    supabase,
    watcher,
    holdCoordinator,
    config: {
      defaultVaultPda: vaultPda,
      firecrawlTargetUrl: firecrawlBaseUrl,
      rogueTargetUrl: rogueBaseUrl,
      urlValidationOptions: {
        extraAllowedDemoPorts: [fac.port, fc.port, rg.port],
      },
    },
  });

  await engine.syncVault(vaultPda);
  watcher.start();

  const proxyApp = createProxyApp(engine);
  const px = await listenServer(proxyApp, 8787);
  const proxyBaseUrl = `http://127.0.0.1:${px.port}`;

  return {
    solana,
    supabase,
    keystore,
    watcher,
    holdCoordinator,
    engine,
    proxyBaseUrl,
    firecrawlBaseUrl,
    rogueBaseUrl,
    facilitatorBaseUrl,
    facilitatorPubkey,
    owner,
    vaultPda,
    vaultTokenAccount,
    close: async () => {
      watcher.stop();
      await Promise.all([
        new Promise<void>((res) => px.server.close(() => res())),
        new Promise<void>((res) => fc.server.close(() => res())),
        new Promise<void>((res) => rg.server.close(() => res())),
        new Promise<void>((res) => fac.server.close(() => res())),
      ]);
    },
  };
}
