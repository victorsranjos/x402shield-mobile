import { PublicKey } from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  DEFAULT_VAULT_PROGRAM_ID,
  DEVNET_USDC_MINT,
  SOLSCAN_BASE_URL,
  SOLSCAN_DEVNET_CLUSTER_QUERY,
  SPL_TOKEN_PROGRAM_ID,
} from "./constants.js";
import { U64_MAX } from "./money.js";

const BASE58_PUBKEY_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const HEX_PREFIX_REGEX = /^0x/i;
const textEncoder = new TextEncoder();

export const POLICY_VAULT_SEED = "policy_vault" as const;
export const SESSION_KEY_SEED = "session_key" as const;
export const ESCALATION_SEED = "escalation" as const;

function utf8Bytes(label: string): Uint8Array {
  return textEncoder.encode(label);
}

function toPublicKey(input: PublicKey | string, label: string): PublicKey {
  if (input instanceof PublicKey) {
    return input;
  }
  return assertValidSolanaBase58(input, label);
}

function encodeU64Le(value: bigint | number): Uint8Array {
  let bigValue: bigint;
  if (typeof value === "bigint") {
    bigValue = value;
  } else if (typeof value === "number") {
    if (!Number.isInteger(value) || value < 0 || !Number.isSafeInteger(value)) {
      throw new RangeError(`Nonce number must be a non-negative safe integer; received ${value}`);
    }
    bigValue = BigInt(value);
  } else {
    throw new TypeError("Nonce must be a bigint or safe integer");
  }

  if (bigValue < 0n || bigValue > U64_MAX) {
    throw new RangeError(`Nonce out of u64 range: ${bigValue.toString()}`);
  }

  const bytes = new Uint8Array(8);
  const view = new DataView(bytes.buffer);
  view.setBigUint64(0, bigValue, true);
  return bytes;
}

/**
 * Validates that a value is a canonical Solana Base58 32-byte public key.
 * Explicitly rejects `0x...` Ethereum/hex strings and malformed Base58 inputs.
 */
export function isValidSolanaBase58(value: unknown): value is string {
  if (typeof value !== "string") {
    return false;
  }
  if (value.length === 0 || HEX_PREFIX_REGEX.test(value.trim())) {
    return false;
  }
  if (!BASE58_PUBKEY_REGEX.test(value)) {
    return false;
  }
  try {
    const pk = new PublicKey(value);
    return pk.toBytes().length === 32 && pk.toBase58() === value;
  } catch {
    return false;
  }
}

/**
 * Asserts a string is a valid Solana Base58 pubkey (rejecting 0x hex) and returns its PublicKey.
 */
export function assertValidSolanaBase58(
  value: string,
  label = "Solana address"
): PublicKey {
  if (typeof value !== "string" || HEX_PREFIX_REGEX.test(value.trim())) {
    throw new Error(`${label} must be a valid Solana Base58 address (0x hex is rejected)`);
  }
  if (!isValidSolanaBase58(value)) {
    throw new Error(`${label} is not a valid Solana Base58 address: "${value}"`);
  }
  return new PublicKey(value);
}

/**
 * Truncates a Solana Base58 pubkey or tx signature for UI display (e.g. "7xKp...9mQz").
 */
export function truncateBase58(value: string, head = 4, tail = 4): string {
  if (value.length <= head + tail + 3) {
    return value;
  }
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

/**
 * Derives the deterministic PolicyVault PDA: `[b"policy_vault", owner]`.
 */
export function derivePolicyVaultPda(
  owner: PublicKey | string,
  programId: PublicKey | string = DEFAULT_VAULT_PROGRAM_ID
): [PublicKey, number] {
  const ownerPk = toPublicKey(owner, "owner");
  const programPk = toPublicKey(programId, "programId");
  return PublicKey.findProgramAddressSync(
    [utf8Bytes(POLICY_VAULT_SEED), ownerPk.toBytes()],
    programPk
  );
}

/**
 * Derives the SessionKey PDA: `[b"session_key", policy_vault, session_pubkey]`.
 */
export function deriveSessionKeyPda(
  policyVault: PublicKey | string,
  sessionPubkey: PublicKey | string,
  programId: PublicKey | string = DEFAULT_VAULT_PROGRAM_ID
): [PublicKey, number] {
  const vaultPk = toPublicKey(policyVault, "policyVault");
  const sessionPk = toPublicKey(sessionPubkey, "sessionPubkey");
  const programPk = toPublicKey(programId, "programId");
  return PublicKey.findProgramAddressSync(
    [utf8Bytes(SESSION_KEY_SEED), vaultPk.toBytes(), sessionPk.toBytes()],
    programPk
  );
}

/**
 * Derives the EscalationRequest PDA: `[b"escalation", session_key, nonce_le_u64]`.
 */
export function deriveEscalationRequestPda(
  sessionKey: PublicKey | string,
  nonce: bigint | number,
  programId: PublicKey | string = DEFAULT_VAULT_PROGRAM_ID
): [PublicKey, number] {
  const sessionKeyPk = toPublicKey(sessionKey, "sessionKey");
  const programPk = toPublicKey(programId, "programId");
  return PublicKey.findProgramAddressSync(
    [utf8Bytes(ESCALATION_SEED), sessionKeyPk.toBytes(), encodeU64Le(nonce)],
    programPk
  );
}

/**
 * Deterministically derives a legacy SPL Token Associated Token Account (ATA)
 * for the given owner and mint (defaults to Devnet USDC).
 */
export function deriveAssociatedTokenAddressSync(
  owner: PublicKey | string,
  mint: PublicKey | string = DEVNET_USDC_MINT
): PublicKey {
  const ownerPk = toPublicKey(owner, "owner");
  const mintPk = toPublicKey(mint, "mint");
  const tokenProgramPk = new PublicKey(SPL_TOKEN_PROGRAM_ID);
  const ataProgramPk = new PublicKey(ASSOCIATED_TOKEN_PROGRAM_ID);
  const [ata] = PublicKey.findProgramAddressSync(
    [ownerPk.toBytes(), tokenProgramPk.toBytes(), mintPk.toBytes()],
    ataProgramPk
  );
  return ata;
}

export function buildSolscanTxUrl(signature: string): string {
  const trimmed = signature.trim();
  if (!trimmed || HEX_PREFIX_REGEX.test(trimmed)) {
    throw new Error("Transaction signature must be a non-empty Base58 string");
  }
  return `${SOLSCAN_BASE_URL}/tx/${encodeURIComponent(trimmed)}${SOLSCAN_DEVNET_CLUSTER_QUERY}`;
}

export function buildSolscanAccountUrl(pubkey: PublicKey | string): string {
  const pk = toPublicKey(pubkey, "account pubkey");
  return `${SOLSCAN_BASE_URL}/account/${pk.toBase58()}${SOLSCAN_DEVNET_CLUSTER_QUERY}`;
}

export function buildSolscanTokenUrl(mint: PublicKey | string = DEVNET_USDC_MINT): string {
  const pk = toPublicKey(mint, "token mint");
  return `${SOLSCAN_BASE_URL}/token/${pk.toBase58()}${SOLSCAN_DEVNET_CLUSTER_QUERY}`;
}
