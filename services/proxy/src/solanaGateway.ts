import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  createApproveInstruction,
  createAssociatedTokenAccountIdempotentInstruction,
  unpackAccount,
} from "@solana/spl-token";
import {
  DEVNET_USDC_MINT,
  U64_MAX,
  deriveAssociatedTokenAddressSync,
  deriveEscalationRequestPda,
  type EscalationReasonCode,
  type V12ExploitCode,
} from "@x402shield/shared";
import type {
  EscalationRequestAccount,
  PolicyVaultAccount,
  SessionKeyAccount,
} from "@x402shield/shared/idl/x402shield_vault";
import {
  buildDripExactInstruction,
  buildRequestEscalationInstruction,
  decodeEscalationRequest,
  decodePolicyVault,
  decodeSessionKey,
  parseSimulationPolicyViolation,
  type ParsedPolicyViolation,
} from "./anchorCodec.js";

export interface TokenAccountSnapshot {
  exists: boolean;
  amount: bigint;
  delegate: string | null;
  delegatedAmount: bigint;
}

export type DripSimulationResult =
  | { ok: true; logs: string[] }
  | {
      ok: false;
      logs: string[];
      violation: ParsedPolicyViolation;
    };

export interface SolanaGateway {
  readonly programId: PublicKey;
  readonly proxyFeePayer: Keypair;
  getPolicyVault(vaultPda: string): Promise<PolicyVaultAccount | null>;
  getSessionKey(sessionPda: string): Promise<SessionKeyAccount | null>;
  getEscalationRequest(escalationPda: string): Promise<EscalationRequestAccount | null>;
  getTokenAccountInfo(ataPubkey: string): Promise<TokenAccountSnapshot>;
  ensureAgentAtaAndDelegate(params: {
    policyVaultPda: string;
    sessionKeypair: Keypair;
  }): Promise<{ agentAta: string; txSig: string | null }>;
  simulateDripExact(params: {
    policyVaultPda: string;
    sessionPda: string;
    sessionPubkey: string;
    vaultTokenAccount: string;
    agentTokenAccount: string;
    amount: bigint;
    payTo: string;
  }): Promise<DripSimulationResult>;
  executeDripExact(params: {
    policyVaultPda: string;
    sessionPda: string;
    sessionKeypair: Keypair;
    vaultTokenAccount: string;
    agentTokenAccount: string;
    amount: bigint;
    payTo: string;
  }): Promise<string>;
  submitRequestEscalation(params: {
    policyVaultPda: string;
    sessionPda: string;
    sessionKeypair: Keypair;
    nonce: bigint;
    amount: bigint;
    payTo: string;
    reasonCode: EscalationReasonCode;
    v12Exploit: V12ExploitCode;
  }): Promise<{ txSig: string; escalationPda: string; nonce: bigint }>;
  getFreshRecentBlockhash(): Promise<string>;
  getLatestSignatureForAccount(pubkey: string): Promise<string | null>;
  subscribeAccountChanges(pubkey: string, onChange: () => void): () => void;
}

export class RpcSolanaGateway implements SolanaGateway {
  readonly programId: PublicKey;
  readonly proxyFeePayer: Keypair;
  private readonly connection: Connection;

  constructor(params: {
    connection: Connection;
    programId: PublicKey;
    proxyFeePayer: Keypair;
  }) {
    this.connection = params.connection;
    this.programId = params.programId;
    this.proxyFeePayer = params.proxyFeePayer;
  }

  async getPolicyVault(vaultPda: string): Promise<PolicyVaultAccount | null> {
    const info = await this.connection.getAccountInfo(new PublicKey(vaultPda), "confirmed");
    if (!info || !info.data) return null;
    return decodePolicyVault(Buffer.from(info.data));
  }

  async getSessionKey(sessionPda: string): Promise<SessionKeyAccount | null> {
    const info = await this.connection.getAccountInfo(new PublicKey(sessionPda), "confirmed");
    if (!info || !info.data) return null;
    return decodeSessionKey(Buffer.from(info.data));
  }

  async getEscalationRequest(escalationPda: string): Promise<EscalationRequestAccount | null> {
    const info = await this.connection.getAccountInfo(new PublicKey(escalationPda), "confirmed");
    if (!info || !info.data) return null;
    return decodeEscalationRequest(Buffer.from(info.data));
  }

  async getTokenAccountInfo(ataPubkey: string): Promise<TokenAccountSnapshot> {
    const pk = new PublicKey(ataPubkey);
    const info = await this.connection.getAccountInfo(pk, "confirmed");
    if (!info) {
      return { exists: false, amount: 0n, delegate: null, delegatedAmount: 0n };
    }
    const unpacked = unpackAccount(pk, info);
    return {
      exists: true,
      amount: unpacked.amount,
      delegate: unpacked.delegate ? unpacked.delegate.toBase58() : null,
      delegatedAmount: unpacked.delegatedAmount,
    };
  }

  async ensureAgentAtaAndDelegate(params: {
    policyVaultPda: string;
    sessionKeypair: Keypair;
  }): Promise<{ agentAta: string; txSig: string | null }> {
    const mintPk = new PublicKey(DEVNET_USDC_MINT);
    const vaultPk = new PublicKey(params.policyVaultPda);
    const sessionPk = params.sessionKeypair.publicKey;
    const agentAtaPk = deriveAssociatedTokenAddressSync(sessionPk, mintPk);

    const snapshot = await this.getTokenAccountInfo(agentAtaPk.toBase58());
    const needsDelegate =
      !snapshot.exists ||
      snapshot.delegate !== vaultPk.toBase58() ||
      snapshot.delegatedAmount < U64_MAX / 2n;

    if (!needsDelegate) {
      return { agentAta: agentAtaPk.toBase58(), txSig: null };
    }

    const tx = new Transaction();
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(
        this.proxyFeePayer.publicKey,
        agentAtaPk,
        sessionPk,
        mintPk
      )
    );
    tx.add(
      createApproveInstruction(
        agentAtaPk,
        vaultPk,
        sessionPk,
        U64_MAX
      )
    );

    const txSig = await sendAndConfirmTransaction(
      this.connection,
      tx,
      [this.proxyFeePayer, params.sessionKeypair],
      { commitment: "confirmed" }
    );

    return { agentAta: agentAtaPk.toBase58(), txSig };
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
    const ix = buildDripExactInstruction({
      programId: this.programId,
      sessionSigner: new PublicKey(params.sessionPubkey),
      policyVault: new PublicKey(params.policyVaultPda),
      sessionKey: new PublicKey(params.sessionPda),
      vaultTokenAccount: new PublicKey(params.vaultTokenAccount),
      agentTokenAccount: new PublicKey(params.agentTokenAccount),
      mint: new PublicKey(DEVNET_USDC_MINT),
      amount: params.amount,
      payTo: new PublicKey(params.payTo),
    });

    const latest = await this.connection.getLatestBlockhash("confirmed");
    const tx = new Transaction({
      feePayer: this.proxyFeePayer.publicKey,
      recentBlockhash: latest.blockhash,
    }).add(ix);

    const sim = await this.connection.simulateTransaction(tx, undefined, true);
    const logs = sim.value.logs ?? [];
    if (sim.value.err) {
      return {
        ok: false,
        logs,
        violation: parseSimulationPolicyViolation(logs, sim.value.err),
      };
    }

    return { ok: true, logs };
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
    const ix = buildDripExactInstruction({
      programId: this.programId,
      sessionSigner: params.sessionKeypair.publicKey,
      policyVault: new PublicKey(params.policyVaultPda),
      sessionKey: new PublicKey(params.sessionPda),
      vaultTokenAccount: new PublicKey(params.vaultTokenAccount),
      agentTokenAccount: new PublicKey(params.agentTokenAccount),
      mint: new PublicKey(DEVNET_USDC_MINT),
      amount: params.amount,
      payTo: new PublicKey(params.payTo),
    });

    const tx = new Transaction().add(ix);
    return sendAndConfirmTransaction(
      this.connection,
      tx,
      [this.proxyFeePayer, params.sessionKeypair],
      { commitment: "confirmed" }
    );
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
    const [escalationPdaPk] = deriveEscalationRequestPda(
      params.sessionPda,
      params.nonce,
      this.programId
    );
    const ix = buildRequestEscalationInstruction({
      programId: this.programId,
      sessionSigner: params.sessionKeypair.publicKey,
      proxyFeePayer: this.proxyFeePayer.publicKey,
      policyVault: new PublicKey(params.policyVaultPda),
      sessionKey: new PublicKey(params.sessionPda),
      escalationRequest: escalationPdaPk,
      amount: params.amount,
      payTo: new PublicKey(params.payTo),
      reasonCode: params.reasonCode,
      v12Exploit: params.v12Exploit,
    });

    const tx = new Transaction().add(ix);
    const txSig = await sendAndConfirmTransaction(
      this.connection,
      tx,
      [this.proxyFeePayer, params.sessionKeypair],
      { commitment: "confirmed" }
    );

    return {
      txSig,
      escalationPda: escalationPdaPk.toBase58(),
      nonce: params.nonce,
    };
  }

  async getFreshRecentBlockhash(): Promise<string> {
    const latest = await this.connection.getLatestBlockhash("confirmed");
    return latest.blockhash;
  }

  async getLatestSignatureForAccount(pubkey: string): Promise<string | null> {
    const sigs = await this.connection.getSignaturesForAddress(
      new PublicKey(pubkey),
      { limit: 1 },
      "confirmed"
    );
    return sigs[0]?.signature ?? null;
  }

  subscribeAccountChanges(pubkey: string, onChange: () => void): () => void {
    try {
      const subId = this.connection.onAccountChange(
        new PublicKey(pubkey),
        () => onChange(),
        "confirmed"
      );
      return () => {
        void this.connection.removeAccountChangeListener(subId);
      };
    } catch {
      return () => {};
    }
  }
}
