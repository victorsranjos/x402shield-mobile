import { createHash } from "node:crypto";
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  MAX_ALLOWLIST_SLOTS,
  POLICY_VIOLATION_ERRORS,
  SPL_TOKEN_PROGRAM_ID,
  type EscalationReasonCode,
  type V12ExploitCode,
} from "@x402shield/shared";
import {
  ESCALATION_REQUEST_ACCOUNT_SIZE,
  POLICY_VAULT_ACCOUNT_SIZE,
  SESSION_KEY_ACCOUNT_SIZE,
  type EscalationRequestAccount,
  type MerchantEntry,
  type OnChainEscalationStatusCode,
  type PolicyVaultAccount,
  type SessionKeyAccount,
} from "@x402shield/shared/idl/x402shield_vault";

export function anchorInstructionDiscriminator(name: string): Buffer {
  return createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
}

export function anchorAccountDiscriminator(name: string): Buffer {
  return createHash("sha256").update(`account:${name}`).digest().subarray(0, 8);
}

export function decodePolicyVault(data: Buffer): PolicyVaultAccount {
  if (data.length < POLICY_VAULT_ACCOUNT_SIZE) {
    throw new Error(
      `Invalid PolicyVault buffer size: expected >= ${POLICY_VAULT_ACCOUNT_SIZE}, got ${data.length}`
    );
  }
  let offset = 8; // skip 8-byte Anchor discriminator
  const readPubkey = () => {
    const pk = new PublicKey(data.subarray(offset, offset + 32));
    offset += 32;
    return pk;
  };
  const readU64 = () => {
    const val = data.readBigUInt64LE(offset);
    offset += 8;
    return val;
  };
  const readI64 = () => {
    const val = data.readBigInt64LE(offset);
    offset += 8;
    return val;
  };

  const owner = readPubkey();
  const mint = readPubkey();
  const vaultTokenAccount = readPubkey();
  const activeSession = readPubkey();
  const perTxCap = readU64();
  const hourlyCap = readU64();
  const hourlySpent = readU64();
  const windowStartTs = readI64();
  const sessionCounter = readU64();

  const allowlist: MerchantEntry[] = [];
  for (let i = 0; i < MAX_ALLOWLIST_SLOTS; i += 1) {
    const payTo = readPubkey();
    const isEnabled = data.readUInt8(offset) !== 0;
    offset += 1;
    allowlist.push({ payTo, isEnabled });
  }
  const allowlistLen = data.readUInt8(offset);
  offset += 1;
  const bump = data.readUInt8(offset);

  return {
    owner,
    mint,
    vaultTokenAccount,
    activeSession,
    perTxCap,
    hourlyCap,
    hourlySpent,
    windowStartTs,
    sessionCounter,
    allowlist,
    allowlistLen,
    bump,
  };
}

export function encodePolicyVault(vault: PolicyVaultAccount): Buffer {
  const buf = Buffer.alloc(POLICY_VAULT_ACCOUNT_SIZE);
  anchorAccountDiscriminator("PolicyVault").copy(buf, 0);
  let offset = 8;
  const writePubkey = (pk: PublicKey) => {
    pk.toBuffer().copy(buf, offset);
    offset += 32;
  };
  writePubkey(vault.owner);
  writePubkey(vault.mint);
  writePubkey(vault.vaultTokenAccount);
  writePubkey(vault.activeSession);
  buf.writeBigUInt64LE(vault.perTxCap, offset);
  offset += 8;
  buf.writeBigUInt64LE(vault.hourlyCap, offset);
  offset += 8;
  buf.writeBigUInt64LE(vault.hourlySpent, offset);
  offset += 8;
  buf.writeBigInt64LE(vault.windowStartTs, offset);
  offset += 8;
  buf.writeBigUInt64LE(vault.sessionCounter, offset);
  offset += 8;
  for (let i = 0; i < MAX_ALLOWLIST_SLOTS; i += 1) {
    const entry = vault.allowlist[i] ?? { payTo: PublicKey.default, isEnabled: false };
    writePubkey(entry.payTo);
    buf.writeUInt8(entry.isEnabled ? 1 : 0, offset);
    offset += 1;
  }
  buf.writeUInt8(vault.allowlistLen, offset);
  offset += 1;
  buf.writeUInt8(vault.bump, offset);
  return buf;
}

export function decodeSessionKey(data: Buffer): SessionKeyAccount {
  if (data.length < SESSION_KEY_ACCOUNT_SIZE) {
    throw new Error(
      `Invalid SessionKey buffer size: expected >= ${SESSION_KEY_ACCOUNT_SIZE}, got ${data.length}`
    );
  }
  let offset = 8;
  const readPubkey = () => {
    const pk = new PublicKey(data.subarray(offset, offset + 32));
    offset += 32;
    return pk;
  };
  const readBool = () => {
    const val = data.readUInt8(offset) !== 0;
    offset += 1;
    return val;
  };
  const readU64 = () => {
    const val = data.readBigUInt64LE(offset);
    offset += 8;
    return val;
  };
  const readI64 = () => {
    const val = data.readBigInt64LE(offset);
    offset += 8;
    return val;
  };

  const vault = readPubkey();
  const sessionPubkey = readPubkey();
  const agentTokenAccount = readPubkey();
  const isActive = readBool();
  const isPaused = readBool();
  const createdAt = readI64();
  const expiresAt = readI64();
  const killedAt = readI64();
  const sweptOnKill = readU64();
  const sessionSpent = readU64();
  const nonce = readU64();
  const bump = data.readUInt8(offset);

  return {
    vault,
    sessionPubkey,
    agentTokenAccount,
    isActive,
    isPaused,
    createdAt,
    expiresAt,
    killedAt,
    sweptOnKill,
    sessionSpent,
    nonce,
    bump,
  };
}

export function decodeEscalationRequest(data: Buffer): EscalationRequestAccount {
  if (data.length < ESCALATION_REQUEST_ACCOUNT_SIZE) {
    throw new Error(
      `Invalid EscalationRequest buffer size: expected >= ${ESCALATION_REQUEST_ACCOUNT_SIZE}, got ${data.length}`
    );
  }
  let offset = 8;
  const readPubkey = () => {
    const pk = new PublicKey(data.subarray(offset, offset + 32));
    offset += 32;
    return pk;
  };

  const vault = readPubkey();
  const sessionKey = readPubkey();
  const nonce = data.readBigUInt64LE(offset);
  offset += 8;
  const amount = data.readBigUInt64LE(offset);
  offset += 8;
  const payTo = readPubkey();
  const reasonCode = data.readUInt8(offset);
  offset += 1;
  const v12Exploit = data.readUInt8(offset);
  offset += 1;
  const status = data.readUInt8(offset) as OnChainEscalationStatusCode;
  offset += 1;
  const createdAt = data.readBigInt64LE(offset);
  offset += 8;
  const expiresAt = data.readBigInt64LE(offset);
  offset += 8;
  const bump = data.readUInt8(offset);

  return {
    vault,
    sessionKey,
    nonce,
    amount,
    payTo,
    reasonCode,
    v12Exploit,
    status,
    createdAt,
    expiresAt,
    bump,
  };
}

export function buildDripExactInstruction(params: {
  programId: PublicKey;
  sessionSigner: PublicKey;
  policyVault: PublicKey;
  sessionKey: PublicKey;
  vaultTokenAccount: PublicKey;
  agentTokenAccount: PublicKey;
  mint: PublicKey;
  amount: bigint;
  payTo: PublicKey;
}): TransactionInstruction {
  const data = Buffer.alloc(8 + 8 + 32);
  anchorInstructionDiscriminator("drip_exact").copy(data, 0);
  data.writeBigUInt64LE(params.amount, 8);
  params.payTo.toBuffer().copy(data, 16);

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.sessionSigner, isSigner: true, isWritable: false },
      { pubkey: params.policyVault, isSigner: false, isWritable: true },
      { pubkey: params.sessionKey, isSigner: false, isWritable: true },
      { pubkey: params.vaultTokenAccount, isSigner: false, isWritable: true },
      { pubkey: params.agentTokenAccount, isSigner: false, isWritable: true },
      { pubkey: params.mint, isSigner: false, isWritable: false },
      { pubkey: new PublicKey(SPL_TOKEN_PROGRAM_ID), isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function buildRequestEscalationInstruction(params: {
  programId: PublicKey;
  sessionSigner: PublicKey;
  proxyFeePayer: PublicKey;
  policyVault: PublicKey;
  sessionKey: PublicKey;
  escalationRequest: PublicKey;
  amount: bigint;
  payTo: PublicKey;
  reasonCode: EscalationReasonCode;
  v12Exploit: V12ExploitCode;
}): TransactionInstruction {
  const data = Buffer.alloc(8 + 8 + 32 + 1 + 1);
  anchorInstructionDiscriminator("request_escalation").copy(data, 0);
  data.writeBigUInt64LE(params.amount, 8);
  params.payTo.toBuffer().copy(data, 16);
  data.writeUInt8(params.reasonCode, 48);
  data.writeUInt8(params.v12Exploit, 49);

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.sessionSigner, isSigner: true, isWritable: false },
      { pubkey: params.proxyFeePayer, isSigner: true, isWritable: true },
      { pubkey: params.policyVault, isSigner: false, isWritable: false },
      { pubkey: params.sessionKey, isSigner: false, isWritable: true },
      { pubkey: params.escalationRequest, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export interface ParsedPolicyViolation {
  code: number | null;
  name: string;
  simErrorCode: string;
  reasonCode: EscalationReasonCode;
  immediateRejectErrorCode?: "POLICY_DENIED" | "SESSION_KILLED" | "SESSION_PAUSED";
  immediateErrorCodeLabel?: string;
}

export function parseSimulationPolicyViolation(logs: string[] | null, err: unknown): ParsedPolicyViolation {
  const joined = `${(logs ?? []).join("\n")}\n${JSON.stringify(err ?? "")}`;

  let matched = POLICY_VIOLATION_ERRORS.find(
    (e) =>
      joined.includes(e.name) ||
      joined.includes(`0x${e.code.toString(16)}`) ||
      joined.includes(`custom program error: ${e.code}`)
  );

  if (!matched && err && typeof err === "object" && "InstructionError" in err) {
    const ixErr = (err as { InstructionError?: [number, unknown] }).InstructionError;
    const detail = ixErr?.[1];
    if (detail && typeof detail === "object" && "Custom" in detail) {
      const code = Number((detail as { Custom: number }).Custom);
      matched = POLICY_VIOLATION_ERRORS.find((e) => e.code === code);
    }
  }

  if (!matched) {
    return {
      code: null,
      name: "SimulationFailed",
      simErrorCode: "PolicyViolation::SimulationFailed",
      reasonCode: 0,
    };
  }

  switch (matched.name) {
    case "SessionRevoked":
    case "SessionExpired":
      return {
        code: matched.code,
        name: matched.name,
        simErrorCode: `PolicyViolation::${matched.name}`,
        reasonCode: 0,
        immediateRejectErrorCode: "SESSION_KILLED",
        immediateErrorCodeLabel: "SESSION_KILLED",
      };
    case "SessionPaused":
      return {
        code: matched.code,
        name: matched.name,
        simErrorCode: `PolicyViolation::${matched.name}`,
        reasonCode: 0,
        immediateRejectErrorCode: "SESSION_PAUSED",
        immediateErrorCodeLabel: "SESSION_PAUSED",
      };
    case "InsufficientVaultBalance":
      // BUILD_HANDOFF_ADDENDUM sec 4.5: fail closed immediately (no 90s hold)
      return {
        code: matched.code,
        name: matched.name,
        simErrorCode: `PolicyViolation::${matched.name}`,
        reasonCode: 0,
        immediateRejectErrorCode: "POLICY_DENIED",
        immediateErrorCodeLabel: "INSUFFICIENT_VAULT_BALANCE",
      };
    case "AgentHasResidualDust":
    case "MissingOrInsufficientDelegate":
    case "InvalidAmount":
      return {
        code: matched.code,
        name: matched.name,
        simErrorCode: `PolicyViolation::${matched.name}`,
        reasonCode: 0,
        immediateRejectErrorCode: "POLICY_DENIED",
        immediateErrorCodeLabel: matched.name,
      };
    case "ExceedsPerTxCap":
      return {
        code: matched.code,
        name: matched.name,
        simErrorCode: "PolicyViolation::ExceedsPerTxCap",
        reasonCode: 0,
      };
    case "ExceedsHourlyCap":
      return {
        code: matched.code,
        name: matched.name,
        simErrorCode: "PolicyViolation::ExceedsHourlyCap",
        reasonCode: 1,
      };
    case "MerchantNotAllowlisted":
      return {
        code: matched.code,
        name: matched.name,
        simErrorCode: "PolicyViolation::MerchantNotAllowlisted",
        reasonCode: 2,
      };
    case "MerchantPaused":
      return {
        code: matched.code,
        name: matched.name,
        simErrorCode: "PolicyViolation::MerchantPaused",
        reasonCode: 3,
      };
    default:
      return {
        code: matched.code,
        name: matched.name,
        simErrorCode: `PolicyViolation::${matched.name}`,
        reasonCode: 0,
      };
  }
}
