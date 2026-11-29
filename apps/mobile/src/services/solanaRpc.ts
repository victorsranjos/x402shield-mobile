import { Connection, PublicKey } from "@solana/web3.js";
import {
  DEVNET_USDC_MINT,
  ESCALATION_REQUEST_ACCOUNT_SIZE,
  MAX_ALLOWLIST_SLOTS,
  POLICY_VAULT_ACCOUNT_SIZE,
  SESSION_KEY_ACCOUNT_SIZE,
  assertValidSolanaBase58,
  deriveAssociatedTokenAddressSync,
  derivePolicyVaultPda,
} from "@x402shield/shared";
import type {
  EscalationRequestAccount,
  MerchantEntry,
  OnChainEscalationStatusCode,
  PolicyVaultAccount,
  SessionKeyAccount,
} from "@x402shield/shared";
import { APP_CONFIG } from "./config";

const DEFAULT_PUBKEY_STR = "11111111111111111111111111111111";

let sharedConnection: Connection | null = null;

export function getDevnetConnection(): Connection {
  if (!sharedConnection) {
    sharedConnection = new Connection(APP_CONFIG.solanaRpcUrl, {
      commitment: "confirmed",
      wsEndpoint: APP_CONFIG.solanaWsUrl,
    });
  }
  return sharedConnection;
}

function readPubkey(buf: Uint8Array, offset: number): PublicKey {
  return new PublicKey(buf.slice(offset, offset + 32));
}

function readU64Le(view: DataView, offset: number): bigint {
  return view.getBigUint64(offset, true);
}

function readI64Le(view: DataView, offset: number): bigint {
  return view.getBigInt64(offset, true);
}

/**
 * Decodes exact 442-byte PolicyVault account layout (sec-07).
 */
export function decodePolicyVaultAccount(data: Uint8Array): PolicyVaultAccount {
  if (data.length < POLICY_VAULT_ACCOUNT_SIZE) {
    throw new Error(
      `Invalid PolicyVault account size: expected >= ${POLICY_VAULT_ACCOUNT_SIZE}, got ${data.length}`
    );
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let offset = 8; // skip Anchor discriminator

  const owner = readPubkey(data, offset);
  offset += 32;
  const mint = readPubkey(data, offset);
  offset += 32;
  const vaultTokenAccount = readPubkey(data, offset);
  offset += 32;
  const activeSession = readPubkey(data, offset);
  offset += 32;
  const perTxCap = readU64Le(view, offset);
  offset += 8;
  const hourlyCap = readU64Le(view, offset);
  offset += 8;
  const hourlySpent = readU64Le(view, offset);
  offset += 8;
  const windowStartTs = readI64Le(view, offset);
  offset += 8;
  const sessionCounter = readU64Le(view, offset);
  offset += 8;

  const allowlist: MerchantEntry[] = [];
  for (let i = 0; i < MAX_ALLOWLIST_SLOTS; i += 1) {
    const payTo = readPubkey(data, offset);
    offset += 32;
    const isEnabled = data[offset] === 1;
    offset += 1;
    allowlist.push({ payTo, isEnabled });
  }

  const allowlistLen = data[offset] ?? 0;
  offset += 1;
  const bump = data[offset] ?? 0;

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

/**
 * Decodes exact 155-byte SessionKey account layout (sec-08).
 */
export function decodeSessionKeyAccount(data: Uint8Array): SessionKeyAccount {
  if (data.length < SESSION_KEY_ACCOUNT_SIZE) {
    throw new Error(
      `Invalid SessionKey account size: expected >= ${SESSION_KEY_ACCOUNT_SIZE}, got ${data.length}`
    );
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let offset = 8;

  const vault = readPubkey(data, offset);
  offset += 32;
  const sessionPubkey = readPubkey(data, offset);
  offset += 32;
  const agentTokenAccount = readPubkey(data, offset);
  offset += 32;
  const isActive = data[offset] === 1;
  offset += 1;
  const isPaused = data[offset] === 1;
  offset += 1;
  const createdAt = readI64Le(view, offset);
  offset += 8;
  const expiresAt = readI64Le(view, offset);
  offset += 8;
  const killedAt = readI64Le(view, offset);
  offset += 8;
  const sweptOnKill = readU64Le(view, offset);
  offset += 8;
  const sessionSpent = readU64Le(view, offset);
  offset += 8;
  const nonce = readU64Le(view, offset);
  offset += 8;
  const bump = data[offset] ?? 0;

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

/**
 * Decodes exact 140-byte EscalationRequest account layout (sec-09).
 */
export function decodeEscalationRequestAccount(data: Uint8Array): EscalationRequestAccount {
  if (data.length < ESCALATION_REQUEST_ACCOUNT_SIZE) {
    throw new Error(
      `Invalid EscalationRequest account size: expected >= ${ESCALATION_REQUEST_ACCOUNT_SIZE}, got ${data.length}`
    );
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let offset = 8;

  const vault = readPubkey(data, offset);
  offset += 32;
  const sessionKey = readPubkey(data, offset);
  offset += 32;
  const nonce = readU64Le(view, offset);
  offset += 8;
  const amount = readU64Le(view, offset);
  offset += 8;
  const payTo = readPubkey(data, offset);
  offset += 32;
  const reasonCode = data[offset] ?? 0;
  offset += 1;
  const v12Exploit = data[offset] ?? 0;
  offset += 1;
  const status = (data[offset] ?? 0) as OnChainEscalationStatusCode;
  offset += 1;
  const createdAt = readI64Le(view, offset);
  offset += 8;
  const expiresAt = readI64Le(view, offset);
  offset += 8;
  const bump = data[offset] ?? 0;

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

function decodeSplTokenAmountFromAccountInfo(
  info: { data: Uint8Array } | null | undefined
): bigint {
  if (!info || info.data.length < 72) {
    return 0n;
  }
  const view = new DataView(info.data.buffer, info.data.byteOffset, info.data.byteLength);
  return view.getBigUint64(64, true);
}

export async function fetchSplTokenAmountAtomic(
  ataPubkey: PublicKey,
  connection: Connection = getDevnetConnection()
): Promise<bigint> {
  const info = await connection.getAccountInfo(ataPubkey, "confirmed");
  return decodeSplTokenAmountFromAccountInfo(info);
}

export interface PolicyVaultSnapshotResult {
  exists: boolean;
  vaultPda: string;
  policyVault: PolicyVaultAccount | null;
  treasuryUsdcAtomic: bigint;
  walletUsdcAtomic: bigint;
  walletSolLamports: bigint;
  activeSession: SessionKeyAccount | null;
  activeSessionPda: string | null;
  agentUsdcAtomic: bigint;
  agentSolLamports: bigint;
}

const inFlightVaultSnapshots = new Map<string, Promise<PolicyVaultSnapshotResult>>();
const recentVaultSnapshots = new Map<
  string,
  { timestamp: number; result: PolicyVaultSnapshotResult }
>();
const SNAPSHOT_DEDUPE_WINDOW_MS = 2000;

export function invalidatePolicyVaultSnapshotCache(ownerPubkeyStr?: string): void {
  if (ownerPubkeyStr) {
    recentVaultSnapshots.delete(ownerPubkeyStr);
  } else {
    recentVaultSnapshots.clear();
  }
}

async function fetchPolicyVaultSnapshotUncached(
  ownerPubkeyStr: string,
  connection: Connection
): Promise<PolicyVaultSnapshotResult> {
  const ownerPk = assertValidSolanaBase58(ownerPubkeyStr, "ownerPubkey");
  const programPk = assertValidSolanaBase58(APP_CONFIG.vaultProgramId, "vaultProgramId");
  const [vaultPdaPk] = derivePolicyVaultPda(ownerPk, programPk);
  const mintPk = new PublicKey(DEVNET_USDC_MINT);
  const userUsdcAta = deriveAssociatedTokenAddressSync(ownerPk, mintPk);
  const vaultUsdcAta = deriveAssociatedTokenAddressSync(vaultPdaPk, mintPk);

  // Batch all 4 base lookups into 1 single RPC call to avoid Devnet 429 rate limits
  const [vaultInfo, ownerInfo, userUsdcInfo, vaultUsdcInfo] =
    await connection.getMultipleAccountsInfo(
      [vaultPdaPk, ownerPk, userUsdcAta, vaultUsdcAta],
      "confirmed"
    );

  const walletSolLamports = BigInt(ownerInfo?.lamports ?? 0);
  const walletUsdcAtomic = decodeSplTokenAmountFromAccountInfo(userUsdcInfo);
  const treasuryUsdcAtomic = decodeSplTokenAmountFromAccountInfo(vaultUsdcInfo);

  if (!vaultInfo) {
    return {
      exists: false,
      vaultPda: vaultPdaPk.toBase58(),
      policyVault: null,
      treasuryUsdcAtomic: 0n,
      walletUsdcAtomic,
      walletSolLamports,
      activeSession: null,
      activeSessionPda: null,
      agentUsdcAtomic: 0n,
      agentSolLamports: 0n,
    };
  }

  const policyVault = decodePolicyVaultAccount(vaultInfo.data);
  const activeSessionStr = policyVault.activeSession.toBase58();
  let activeSession: SessionKeyAccount | null = null;
  let activeSessionPda: string | null = null;
  let agentUsdcAtomic = 0n;
  let agentSolLamports = 0n;

  if (activeSessionStr !== DEFAULT_PUBKEY_STR) {
    const sessionInfo = await connection.getAccountInfo(policyVault.activeSession, "confirmed");
    if (sessionInfo) {
      const decodedSession = decodeSessionKeyAccount(sessionInfo.data);
      const nowSec = BigInt(Math.floor(Date.now() / 1000));
      if (decodedSession.isActive && decodedSession.expiresAt >= nowSec) {
        activeSession = decodedSession;
        activeSessionPda = activeSessionStr;
        const [agentUsdcInfo, agentWalletInfo] = await connection.getMultipleAccountsInfo(
          [decodedSession.agentTokenAccount, decodedSession.sessionPubkey],
          "confirmed"
        );
        agentUsdcAtomic = decodeSplTokenAmountFromAccountInfo(agentUsdcInfo);
        agentSolLamports = BigInt(agentWalletInfo?.lamports ?? 0);
      }
    }
  }

  return {
    exists: true,
    vaultPda: vaultPdaPk.toBase58(),
    policyVault,
    treasuryUsdcAtomic,
    walletUsdcAtomic,
    walletSolLamports,
    activeSession,
    activeSessionPda,
    agentUsdcAtomic,
    agentSolLamports,
  };
}

export async function fetchPolicyVaultSnapshot(
  ownerPubkeyStr: string,
  connection: Connection = getDevnetConnection(),
  options?: { force?: boolean }
): Promise<PolicyVaultSnapshotResult> {
  const now = Date.now();
  if (!options?.force) {
    const cached = recentVaultSnapshots.get(ownerPubkeyStr);
    if (cached && now - cached.timestamp < SNAPSHOT_DEDUPE_WINDOW_MS) {
      return cached.result;
    }
  }

  const existingInFlight = inFlightVaultSnapshots.get(ownerPubkeyStr);
  if (existingInFlight) {
    return existingInFlight;
  }

  const promise = fetchPolicyVaultSnapshotUncached(ownerPubkeyStr, connection)
    .then((result) => {
      recentVaultSnapshots.set(ownerPubkeyStr, { timestamp: Date.now(), result });
      return result;
    })
    .finally(() => {
      inFlightVaultSnapshots.delete(ownerPubkeyStr);
    });

  inFlightVaultSnapshots.set(ownerPubkeyStr, promise);
  return promise;
}

export async function fetchSessionKeyAccount(
  sessionPdaStr: string,
  connection: Connection = getDevnetConnection()
): Promise<SessionKeyAccount | null> {
  const pk = assertValidSolanaBase58(sessionPdaStr, "sessionPda");
  const info = await connection.getAccountInfo(pk, "confirmed");
  if (!info) return null;
  return decodeSessionKeyAccount(info.data);
}

export async function fetchEscalationAccount(
  escalationPdaStr: string,
  connection: Connection = getDevnetConnection()
): Promise<EscalationRequestAccount | null> {
  const pk = assertValidSolanaBase58(escalationPdaStr, "escalationPda");
  const info = await connection.getAccountInfo(pk, "confirmed");
  if (!info) return null;
  return decodeEscalationRequestAccount(info.data);
}

export async function fetchTransactionLogMessages(
  signature: string,
  connection: Connection = getDevnetConnection()
): Promise<string[]> {
  try {
    const tx = await connection.getTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    return tx?.meta?.logMessages ?? [];
  } catch {
    return [];
  }
}

export async function checkSolanaRpcHealth(
  connection: Connection = getDevnetConnection()
): Promise<boolean> {
  try {
    await connection.getSlot("confirmed");
    return true;
  } catch {
    return false;
  }
}
