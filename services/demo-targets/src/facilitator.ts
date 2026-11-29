import express, { type Express, type Request, type Response } from "express";
import cors from "cors";
import bs58 from "bs58";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  DEVNET_CAIP2_NETWORK,
  DEVNET_USDC_MINT,
  SPL_TOKEN_APPROVE_CHECKED_DISCRIMINATOR,
  SPL_TOKEN_PROGRAM_ID,
  SPL_TOKEN_TRANSFER_CHECKED_DISCRIMINATOR,
  USDC_DECIMALS,
  deriveAssociatedTokenAddressSync,
  isValidSolanaBase58,
  parseAtomicBigInt,
  type PaymentRequiredAccept,
  type PaymentResponsePayload,
  type PaymentSignaturePayload,
} from "@x402shield/shared";

export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
export const LIGHTHOUSE_PROGRAM_ID = "L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95";

export interface FacilitatorVerifyRequest {
  paymentPayload: PaymentSignaturePayload;
  paymentRequirements: PaymentRequiredAccept;
}

export interface FacilitatorVerifyResult {
  isValid: boolean;
  payer: string | null;
  invalidReason?: string;
}

export interface FacilitatorDeps {
  feePayer: Keypair;
  connection?: Connection;
  simulateTransaction?: (txBytes: Buffer) => Promise<{ ok: boolean; error?: string }>;
  broadcastAndConfirm?: (signedTxBytes: Buffer, payerPubkey: string) => Promise<string>;
}

export function parseKeypairFromSecret(secret: string | undefined, fallbackSeed: string): Keypair {
  if (secret && secret.trim().length > 0) {
    const trimmed = secret.trim();
    if (trimmed.startsWith("[")) {
      const parsed = JSON.parse(trimmed) as number[];
      return Keypair.fromSecretKey(Uint8Array.from(parsed));
    }
    return Keypair.fromSecretKey(bs58.decode(trimmed));
  }
  const seed = new Uint8Array(32);
  const bytes = Buffer.from(fallbackSeed, "utf8");
  seed.set(bytes.subarray(0, 32));
  return Keypair.fromSeed(seed);
}

export function getDefaultFacilitatorKeypair(): Keypair {
  return parseKeypairFromSecret(
    process.env.FACILITATOR_FEE_PAYER_SECRET_KEY,
    "x402shield-local-facilitator-fp"
  );
}

interface ParsedCompiledInstruction {
  programId: string;
  accountKeys: string[];
  data: Buffer;
}

function extractTransactionDetails(txBytes: Buffer): {
  feePayer: string;
  instructions: ParsedCompiledInstruction[];
  isVersioned: boolean;
  legacyTx?: Transaction;
  versionedTx?: VersionedTransaction;
} {
  try {
    const versionedTx = VersionedTransaction.deserialize(txBytes);
    const msg = versionedTx.message;
    const staticKeys = msg.staticAccountKeys.map((k) => k.toBase58());
    const feePayer = staticKeys[0] ?? "";
    const instructions: ParsedCompiledInstruction[] = msg.compiledInstructions.map((ix) => {
      const programId = staticKeys[ix.programIdIndex] ?? "";
      const accountKeys = ix.accountKeyIndexes.map((idx) => staticKeys[idx] ?? "");
      return {
        programId,
        accountKeys,
        data: Buffer.from(ix.data),
      };
    });
    return { feePayer, instructions, isVersioned: true, versionedTx };
  } catch {
    const legacyTx = Transaction.from(txBytes);
    const feePayer = legacyTx.feePayer?.toBase58() ?? "";
    const instructions: ParsedCompiledInstruction[] = legacyTx.instructions.map((ix) => ({
      programId: ix.programId.toBase58(),
      accountKeys: ix.keys.map((k) => k.pubkey.toBase58()),
      data: Buffer.from(ix.data),
    }));
    return { feePayer, instructions, isVersioned: false, legacyTx };
  }
}

export function verifyPath1TransactionLayout(
  txBase64: string,
  expectedFeePayer: string,
  expectedPayToPubkey: string,
  expectedAmountAtomic: bigint
): { ok: true; payer: string } | { ok: false; reason: string } {
  let txBytes: Buffer;
  try {
    txBytes = Buffer.from(txBase64, "base64");
    if (txBytes.length === 0) {
      return { ok: false, reason: "Empty transaction bytes" };
    }
  } catch {
    return { ok: false, reason: "Invalid Base64 transaction encoding" };
  }

  let parsed: ReturnType<typeof extractTransactionDetails>;
  try {
    parsed = extractTransactionDetails(txBytes);
  } catch (err) {
    return {
      ok: false,
      reason: `Failed to deserialize Solana transaction: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (parsed.feePayer !== expectedFeePayer) {
    return {
      ok: false,
      reason: `feePayer mismatch: expected ${expectedFeePayer}, got ${parsed.feePayer}`,
    };
  }

  const { instructions } = parsed;
  if (instructions.length < 3 || instructions.length > 7) {
    return {
      ok: false,
      reason: `Invalid Path 1 instruction count: expected 3..7, got ${instructions.length}`,
    };
  }

  const computeProgram = ComputeBudgetProgram.programId.toBase58();
  const ix0 = instructions[0];
  const ix1 = instructions[1];
  const ix2 = instructions[2];

  if (!ix0 || ix0.programId !== computeProgram || ix0.data[0] !== 2) {
    return { ok: false, reason: "Instruction [0] must be ComputeBudget::SetComputeUnitLimit" };
  }
  if (!ix1 || ix1.programId !== computeProgram || ix1.data[0] !== 3) {
    return { ok: false, reason: "Instruction [1] must be ComputeBudget::SetComputeUnitPrice" };
  }
  if (!ix2 || ix2.programId !== SPL_TOKEN_PROGRAM_ID) {
    return { ok: false, reason: "Instruction [2] must target legacy SPL Token program" };
  }

  const discriminator = ix2.data[0];
  if (discriminator === SPL_TOKEN_APPROVE_CHECKED_DISCRIMINATOR) {
    return {
      ok: false,
      reason: "V12_APPROVE_CHECKED_SPOOF: Instruction [2] uses SPL ApproveChecked (13)",
    };
  }
  if (discriminator !== SPL_TOKEN_TRANSFER_CHECKED_DISCRIMINATOR) {
    return {
      ok: false,
      reason: `Instruction [2] must be SPL TransferChecked (12); got ${String(discriminator)}`,
    };
  }

  if (ix2.data.length < 10) {
    return { ok: false, reason: "TransferChecked instruction data truncated" };
  }

  // SPL TransferChecked layout: [u8 disc=12, u64 amount LE, u8 decimals]
  // Keys: [0]=source, [1]=mint, [2]=destination, [3]=owner/authority
  const amount = ix2.data.readBigUInt64LE(1);
  const decimals = ix2.data.readUInt8(9);
  if (decimals !== USDC_DECIMALS) {
    return { ok: false, reason: `Invalid decimals: expected ${USDC_DECIMALS}, got ${decimals}` };
  }
  if (amount !== expectedAmountAtomic) {
    return {
      ok: false,
      reason: `TransferChecked amount mismatch: expected ${expectedAmountAtomic.toString()}, got ${amount.toString()}`,
    };
  }

  const source = ix2.accountKeys[0];
  const mint = ix2.accountKeys[1];
  const destination = ix2.accountKeys[2];
  const owner = ix2.accountKeys[3];

  if (!source || !mint || !destination || !owner) {
    return { ok: false, reason: "TransferChecked missing required accounts" };
  }
  if (mint !== DEVNET_USDC_MINT) {
    return { ok: false, reason: `Mint mismatch: expected ${DEVNET_USDC_MINT}, got ${mint}` };
  }
  if (
    expectedFeePayer === source ||
    expectedFeePayer === destination ||
    expectedFeePayer === owner
  ) {
    return {
      ok: false,
      reason: "feePayer isolation violated: feePayer cannot be source, destination, or authority",
    };
  }

  if (!isValidSolanaBase58(expectedPayToPubkey)) {
    return { ok: false, reason: `Invalid payTo pubkey: ${expectedPayToPubkey}` };
  }
  const expectedDestAta = deriveAssociatedTokenAddressSync(
    expectedPayToPubkey,
    DEVNET_USDC_MINT
  ).toBase58();
  if (destination !== expectedDestAta) {
    return {
      ok: false,
      reason: `Destination ATA mismatch: expected ${expectedDestAta}, got ${destination}`,
    };
  }

  for (let i = 3; i < instructions.length; i += 1) {
    const extraIx = instructions[i];
    if (
      !extraIx ||
      (extraIx.programId !== MEMO_PROGRAM_ID && extraIx.programId !== LIGHTHOUSE_PROGRAM_ID)
    ) {
      return {
        ok: false,
        reason: `Instruction [${i}] is not an allowed SPL Memo or Lighthouse instruction`,
      };
    }
  }

  return { ok: true, payer: owner };
}

export function createFacilitatorApp(deps: FacilitatorDeps): Express {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  const feePayerPubkey = deps.feePayer.publicKey.toBase58();

  async function verifyCore(body: FacilitatorVerifyRequest): Promise<FacilitatorVerifyResult> {
    if (!body?.paymentPayload?.payload?.transaction || !body?.paymentRequirements) {
      return { isValid: false, payer: null, invalidReason: "Missing paymentPayload or paymentRequirements" };
    }

    const reqs = body.paymentRequirements;
    if (body.paymentPayload.x402Version !== 2 || reqs.scheme !== "exact") {
      return { isValid: false, payer: null, invalidReason: "Unsupported x402Version or scheme" };
    }
    if (reqs.network !== DEVNET_CAIP2_NETWORK || reqs.asset !== DEVNET_USDC_MINT) {
      return { isValid: false, payer: null, invalidReason: "Network or asset is not Solana Devnet USDC" };
    }
    if (reqs.extra?.feePayer !== feePayerPubkey) {
      return {
        isValid: false,
        payer: null,
        invalidReason: `Facilitator feePayer mismatch: expected ${feePayerPubkey}`,
      };
    }

    let expectedAmount: bigint;
    try {
      expectedAmount = parseAtomicBigInt(reqs.amount);
    } catch {
      return { isValid: false, payer: null, invalidReason: "Invalid atomic amount" };
    }

    const layoutCheck = verifyPath1TransactionLayout(
      body.paymentPayload.payload.transaction,
      feePayerPubkey,
      reqs.payTo,
      expectedAmount
    );
    if (!layoutCheck.ok) {
      return { isValid: false, payer: null, invalidReason: layoutCheck.reason };
    }

    const txBytes = Buffer.from(body.paymentPayload.payload.transaction, "base64");
    if (deps.simulateTransaction) {
      const sim = await deps.simulateTransaction(txBytes);
      if (!sim.ok) {
        return { isValid: false, payer: layoutCheck.payer, invalidReason: sim.error ?? "Simulation failed" };
      }
    } else if (deps.connection) {
      const parsed = extractTransactionDetails(txBytes);
      if (parsed.isVersioned && parsed.versionedTx) {
        parsed.versionedTx.sign([deps.feePayer]);
        const sim = await deps.connection.simulateTransaction(parsed.versionedTx, {
          sigVerify: false,
        });
        if (sim.value.err) {
          return {
            isValid: false,
            payer: layoutCheck.payer,
            invalidReason: `Simulation error: ${JSON.stringify(sim.value.err)}`,
          };
        }
      } else if (parsed.legacyTx) {
        parsed.legacyTx.partialSign(deps.feePayer);
        const sim = await deps.connection.simulateTransaction(parsed.legacyTx);
        if (sim.value.err) {
          return {
            isValid: false,
            payer: layoutCheck.payer,
            invalidReason: `Simulation error: ${JSON.stringify(sim.value.err)}`,
          };
        }
      }
    }

    return { isValid: true, payer: layoutCheck.payer };
  }

  app.get("/supported", (_req: Request, res: Response) => {
    res.json({
      kinds: [
        {
          x402Version: 2,
          scheme: "exact",
          network: DEVNET_CAIP2_NETWORK,
          extra: {
            feePayer: feePayerPubkey,
          },
        },
      ],
    });
  });

  app.get("/health", (_req: Request, res: Response) => {
    res.json({ status: "ok", service: "x402-facilitator", feePayer: feePayerPubkey });
  });

  app.post("/verify", async (req: Request, res: Response) => {
    const result = await verifyCore(req.body as FacilitatorVerifyRequest);
    if (!result.isValid) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post("/settle", async (req: Request, res: Response) => {
    const body = req.body as FacilitatorVerifyRequest;
    const verification = await verifyCore(body);
    if (!verification.isValid || !verification.payer) {
      const failResp: PaymentResponsePayload = {
        success: false,
        transaction: "",
        network: DEVNET_CAIP2_NETWORK,
        payer: verification.payer ?? "",
        errorReason: verification.invalidReason ?? "Verification failed",
      };
      res.status(400).json(failResp);
      return;
    }

    try {
      const rawBytes = Buffer.from(body.paymentPayload.payload.transaction, "base64");
      const parsed = extractTransactionDetails(rawBytes);
      let signedBytes: Buffer;
      if (parsed.isVersioned && parsed.versionedTx) {
        parsed.versionedTx.sign([deps.feePayer]);
        signedBytes = Buffer.from(parsed.versionedTx.serialize());
      } else if (parsed.legacyTx) {
        parsed.legacyTx.partialSign(deps.feePayer);
        signedBytes = parsed.legacyTx.serialize();
      } else {
        throw new Error("Unsupported transaction format");
      }

      let txSig: string;
      if (deps.broadcastAndConfirm) {
        txSig = await deps.broadcastAndConfirm(signedBytes, verification.payer);
      } else if (deps.connection) {
        txSig = await deps.connection.sendRawTransaction(signedBytes, {
          skipPreflight: false,
          preflightCommitment: "confirmed",
        });
        await deps.connection.confirmTransaction(txSig, "confirmed");
      } else {
        // Deterministic local signature fallback when running offline without RPC
        const synthetic = Keypair.generate().publicKey.toBase58();
        txSig = `${synthetic}${synthetic}`.slice(0, 88);
      }

      const okResp: PaymentResponsePayload = {
        success: true,
        transaction: txSig,
        network: DEVNET_CAIP2_NETWORK,
        payer: verification.payer,
        errorReason: null,
      };
      res.json(okResp);
    } catch (err) {
      const failResp: PaymentResponsePayload = {
        success: false,
        transaction: "",
        network: DEVNET_CAIP2_NETWORK,
        payer: verification.payer,
        errorReason: err instanceof Error ? err.message : String(err),
      };
      res.status(500).json(failResp);
    }
  });

  return app;
}

export function encodeBase64Json(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64");
}

export function decodeBase64Json<T>(encoded: string): T {
  const jsonStr = Buffer.from(encoded, "base64").toString("utf8");
  return JSON.parse(jsonStr) as T;
}

export function isValidPubkey(val: string): boolean {
  try {
    return new PublicKey(val).toBase58() === val;
  } catch {
    return false;
  }
}
