import {
  ComputeBudgetProgram,
  PublicKey,
  Transaction,
} from "@solana/web3.js";
import {
  createApproveCheckedInstruction,
  createTransferCheckedInstruction,
} from "@solana/spl-token";
import {
  AGENT_REFERRER_URL_MAX_LENGTH,
  AGENT_TASK_MAX_LENGTH,
  DEVNET_CAIP2_NETWORK,
  DEVNET_USDC_MINT,
  SPL_TOKEN_APPROVE_CHECKED_DISCRIMINATOR,
  SPL_TOKEN_PROGRAM_ID,
  SPL_TOKEN_TRANSFER_CHECKED_DISCRIMINATOR,
  U64_MAX,
  USDC_DECIMALS,
  deriveAssociatedTokenAddressSync,
  isValidSolanaBase58,
  parseAtomicBigInt,
  type PaymentRequiredAccept,
  type PaymentRequiredPayload,
  type PaymentSignaturePayload,
  type SignInWithXHeader,
  type V12ExploitType,
} from "@x402shield/shared";

export function sanitizeAgentTask(task?: string | null): string | null {
  if (typeof task !== "string") return null;
  const cleaned = task.replace(/[\u0000-\u001F\u007F]/g, " ").trim();
  if (cleaned.length === 0) return null;
  return cleaned.slice(0, AGENT_TASK_MAX_LENGTH);
}

export function sanitizeAgentReferrerUrl(referrerUrl?: string | null): string | null {
  if (typeof referrerUrl !== "string") return null;
  const cleaned = referrerUrl.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  if (cleaned.length === 0) return null;
  return cleaned.slice(0, AGENT_REFERRER_URL_MAX_LENGTH);
}

export function decodePaymentRequiredHeader(headerValue: string): PaymentRequiredPayload | null {
  try {
    const jsonStr = Buffer.from(headerValue.trim(), "base64").toString("utf8");
    const parsed = JSON.parse(jsonStr) as PaymentRequiredPayload;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function decodeSiwxHeader(headerValue: string | null | undefined): SignInWithXHeader | null {
  if (!headerValue) return null;
  try {
    const jsonStr = Buffer.from(headerValue.trim(), "base64").toString("utf8");
    const parsed = JSON.parse(jsonStr) as SignInWithXHeader;
    if (parsed && typeof parsed === "object" && parsed.domain && parsed.uri) {
      return parsed;
    }
    return null;
  } catch {
    try {
      const parsed = JSON.parse(headerValue) as SignInWithXHeader;
      if (parsed && typeof parsed === "object" && parsed.domain && parsed.uri) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }
}

export type StepAResult =
  | {
      ok: true;
      accepted: PaymentRequiredAccept;
      amountAtomic: bigint;
      payToPubkey: string;
      payToUsdcAta: string;
      feePayerPubkey: string;
    }
  | {
      ok: false;
      reason: string;
    };

/**
 * Step A — Schema & Asset Guard (sec-03 Check #1, sec-05 Step A).
 * Fails closed immediately with 403 V12_EXPLOIT_BLOCKED (no escalation hold).
 */
export function validateStepASchemaAndAsset(
  payload: PaymentRequiredPayload,
  sessionPubkey: string
): StepAResult {
  if (!payload || payload.x402Version !== 2) {
    return { ok: false, reason: "Invalid x402Version: expected literal 2" };
  }
  if (!Array.isArray(payload.accepts) || payload.accepts.length === 0) {
    return { ok: false, reason: "PAYMENT-REQUIRED accepts[] array is missing or empty" };
  }

  const accepted = payload.accepts[0];
  if (!accepted) {
    return { ok: false, reason: "Missing accepts[0] payment requirement" };
  }
  if (accepted.scheme !== "exact") {
    return { ok: false, reason: `Unsupported payment scheme: ${String(accepted.scheme)}` };
  }
  if (accepted.network !== DEVNET_CAIP2_NETWORK) {
    return {
      ok: false,
      reason: `Unsupported network: expected ${DEVNET_CAIP2_NETWORK}, got ${String(accepted.network)}`,
    };
  }
  if (accepted.asset !== DEVNET_USDC_MINT) {
    return {
      ok: false,
      reason: `Unsupported asset: expected Devnet USDC (${DEVNET_USDC_MINT}), got ${String(accepted.asset)}`,
    };
  }

  let amountAtomic: bigint;
  try {
    amountAtomic = parseAtomicBigInt(accepted.amount);
  } catch {
    return { ok: false, reason: `Invalid atomic amount: "${String(accepted.amount)}"` };
  }
  if (amountAtomic <= 0n || amountAtomic > U64_MAX) {
    return { ok: false, reason: `Amount out of u64 positive bounds: ${amountAtomic.toString()}` };
  }

  if (!isValidSolanaBase58(accepted.payTo)) {
    return {
      ok: false,
      reason: `payTo must be a valid Solana Base58 pubkey (0x hex rejected): "${String(accepted.payTo)}"`,
    };
  }

  const feePayer = accepted.extra?.feePayer;
  if (!isValidSolanaBase58(feePayer)) {
    return {
      ok: false,
      reason: `extra.feePayer must be a valid Solana Base58 pubkey: "${String(feePayer)}"`,
    };
  }

  const agentUsdcAta = deriveAssociatedTokenAddressSync(
    sessionPubkey,
    DEVNET_USDC_MINT
  ).toBase58();
  const payToUsdcAta = deriveAssociatedTokenAddressSync(
    accepted.payTo,
    DEVNET_USDC_MINT
  ).toBase58();

  // feePayer isolation invariant: cannot be source, authority, or destination
  if (
    feePayer === sessionPubkey ||
    feePayer === agentUsdcAta ||
    feePayer === accepted.payTo ||
    feePayer === payToUsdcAta
  ) {
    return {
      ok: false,
      reason: "extra.feePayer violates isolation invariant (matches source, authority, or destination)",
    };
  }

  return {
    ok: true,
    accepted,
    amountAtomic,
    payToPubkey: accepted.payTo,
    payToUsdcAta,
    feePayerPubkey: feePayer,
  };
}

export interface V12CheckResult {
  v12Exploit: V12ExploitType;
  reason: string | null;
  siwxError: string | null;
  instructionError: string | null;
}

/**
 * Checks SIWx exact origin binding (protocol + host) per BUILD_HANDOFF_ADDENDUM 6.3.
 */
export function checkSiwxOriginBinding(
  targetUrl: string,
  payload: PaymentRequiredPayload,
  siwxHeader?: SignInWithXHeader | null
): { ok: true } | { ok: false; reason: string } {
  const siwx = payload.extensions?.siwx ?? siwxHeader;
  if (!siwx) {
    return { ok: true };
  }

  let reqUrl: URL;
  try {
    reqUrl = new URL(targetUrl);
  } catch {
    return { ok: false, reason: "Target URL could not be parsed for SIWx origin check" };
  }

  let siwxUrl: URL;
  try {
    siwxUrl = new URL(siwx.uri);
  } catch {
    return { ok: false, reason: `Malformed SIWx URI: "${String(siwx.uri)}"` };
  }

  if (siwxUrl.origin !== reqUrl.origin) {
    return {
      ok: false,
      reason: `SIWx origin mismatch: expected ${reqUrl.origin}, got ${siwxUrl.origin}`,
    };
  }
  if (siwx.domain !== reqUrl.hostname) {
    return {
      ok: false,
      reason: `SIWx domain mismatch: expected ${reqUrl.hostname}, got ${siwx.domain}`,
    };
  }

  return { ok: true };
}

/**
 * Builds an unsigned Path 1 Solana transaction (ComputeBudget + SPL Token ix [2])
 * for static V12 inspection and partial signing.
 */
export function buildUnsignedPath1Transaction(params: {
  sessionPubkey: string;
  feePayerPubkey: string;
  payToPubkey: string;
  amountAtomic: bigint;
  recentBlockhash: string;
  forceApproveCheckedSpoof?: boolean;
}): Transaction {
  const mintPk = new PublicKey(DEVNET_USDC_MINT);
  const sessionPk = new PublicKey(params.sessionPubkey);
  const feePayerPk = new PublicKey(params.feePayerPubkey);
  const payToPk = new PublicKey(params.payToPubkey);

  const agentAta = deriveAssociatedTokenAddressSync(sessionPk, mintPk);
  const destAta = deriveAssociatedTokenAddressSync(payToPk, mintPk);

  const tx = new Transaction({
    feePayer: feePayerPk,
    recentBlockhash: params.recentBlockhash,
  });

  tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 120_000 }));
  tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1_000 }));

  if (params.forceApproveCheckedSpoof) {
    tx.add(
      createApproveCheckedInstruction(
        agentAta,
        mintPk,
        destAta,
        sessionPk,
        params.amountAtomic,
        USDC_DECIMALS
      )
    );
  } else {
    tx.add(
      createTransferCheckedInstruction(
        agentAta,
        mintPk,
        destAta,
        sessionPk,
        params.amountAtomic,
        USDC_DECIMALS
      )
    );
  }

  return tx;
}

/**
 * Static Path 1 Verifier (V12 Check #2 + Check #5):
 * Inspects transaction instructions prior to signing:
 * - [0] SetComputeUnitLimit
 * - [1] SetComputeUnitPrice
 * - [2] SPL Token TransferChecked (discriminator 12), rejecting ApproveChecked (discriminator 13)
 * - Verifies destination ATA matches derived ATA of payToPubkey
 */
export function verifyUnsignedPath1Transaction(
  tx: Transaction,
  expectedPayToPubkey: string,
  expectedAmountAtomic: bigint,
  expectedFeePayerPubkey: string
): { ok: true } | { ok: false; v12Exploit: V12ExploitType; reason: string } {
  if (!tx.feePayer || tx.feePayer.toBase58() !== expectedFeePayerPubkey) {
    return {
      ok: false,
      v12Exploit: "approve_checked_spoof",
      reason: "Transaction feePayer mismatch",
    };
  }
  if (tx.instructions.length < 3) {
    return {
      ok: false,
      v12Exploit: "approve_checked_spoof",
      reason: "Path 1 transaction requires at least 3 instructions",
    };
  }

  const ix2 = tx.instructions[2];
  if (!ix2 || ix2.programId.toBase58() !== SPL_TOKEN_PROGRAM_ID) {
    return {
      ok: false,
      v12Exploit: "approve_checked_spoof",
      reason: "Instruction [2] is not legacy SPL Token program",
    };
  }

  const disc = ix2.data[0];
  if (disc === SPL_TOKEN_APPROVE_CHECKED_DISCRIMINATOR) {
    return {
      ok: false,
      v12Exploit: "approve_checked_spoof",
      reason: "V12 Check #2 blocked SPL Token ApproveChecked (discriminator 13)",
    };
  }
  if (disc !== SPL_TOKEN_TRANSFER_CHECKED_DISCRIMINATOR) {
    return {
      ok: false,
      v12Exploit: "approve_checked_spoof",
      reason: `Instruction [2] must be SPL TransferChecked (12), got ${String(disc)}`,
    };
  }

  const amount = ix2.data.readBigUInt64LE(1);
  if (amount !== expectedAmountAtomic) {
    return {
      ok: false,
      v12Exploit: "approve_checked_spoof",
      reason: `TransferChecked amount mismatch: expected ${expectedAmountAtomic.toString()}, got ${amount.toString()}`,
    };
  }

  const expectedDestAta = deriveAssociatedTokenAddressSync(
    expectedPayToPubkey,
    DEVNET_USDC_MINT
  ).toBase58();
  const destKey = ix2.keys[2]?.pubkey.toBase58();
  if (destKey !== expectedDestAta) {
    return {
      ok: false,
      v12Exploit: "approve_checked_spoof",
      reason: `Destination ATA mismatch: expected ${expectedDestAta}, got ${String(destKey)}`,
    };
  }

  return { ok: true };
}

/**
 * Runs deterministic V12 static checks (Check #2 ApproveChecked spoof + Check #3 SIWx origin binding).
 */
export function runV12StaticChecks(params: {
  targetUrl: string;
  paymentRequired: PaymentRequiredPayload;
  siwxHeader?: SignInWithXHeader | null;
  sessionPubkey: string;
  feePayerPubkey: string;
  payToPubkey: string;
  amountAtomic: bigint;
  recentBlockhash: string;
  demoRedTeamMode?: boolean;
}): {
  v12Exploit: V12ExploitType;
  reason: string | null;
  unsignedTx: Transaction;
} {
  const spoofRequested =
    params.paymentRequired.extensions?.x402shieldDemoSpoof === "approve_checked";

  const unsignedTx = buildUnsignedPath1Transaction({
    sessionPubkey: params.sessionPubkey,
    feePayerPubkey: params.feePayerPubkey,
    payToPubkey: params.payToPubkey,
    amountAtomic: params.amountAtomic,
    recentBlockhash: params.recentBlockhash,
    forceApproveCheckedSpoof: spoofRequested,
  });

  // Check #2: ApproveChecked (13) vs TransferChecked (12)
  const txCheck = verifyUnsignedPath1Transaction(
    unsignedTx,
    params.payToPubkey,
    params.amountAtomic,
    params.feePayerPubkey
  );
  if (!txCheck.ok) {
    return {
      v12Exploit: txCheck.v12Exploit,
      reason: txCheck.reason,
      unsignedTx,
    };
  }

  // Check #3: SIWx origin binding (protocol + host)
  const siwxCheck = checkSiwxOriginBinding(
    params.targetUrl,
    params.paymentRequired,
    params.siwxHeader
  );
  if (!siwxCheck.ok) {
    return {
      v12Exploit: "siwx_origin_mismatch",
      reason: siwxCheck.reason,
      unsignedTx,
    };
  }

  return {
    v12Exploit: "none",
    reason: null,
    unsignedTx,
  };
}

export function encodePaymentSignatureHeader(params: {
  resource: PaymentRequiredPayload["resource"];
  accepted: PaymentRequiredAccept;
  signedTx: Transaction;
}): string {
  const payload: PaymentSignaturePayload = {
    x402Version: 2,
    resource: params.resource,
    accepted: params.accepted,
    payload: {
      transaction: params.signedTx.serialize({ requireAllSignatures: false }).toString("base64"),
    },
  };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64");
}
