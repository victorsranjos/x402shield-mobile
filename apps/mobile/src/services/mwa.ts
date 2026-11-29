import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { transact } from "@solana-mobile/mobile-wallet-adapter-protocol-web3js";
import { isValidSolanaBase58 } from "@x402shield/shared";
import { Buffer } from "buffer";
import { assembleFreshTransaction } from "./anchorBuilder";
import { getDevnetConnection, invalidatePolicyVaultSnapshotCache } from "./solanaRpc";

export const MWA_APP_IDENTITY = {
  name: "x402Shield",
  uri: "https://x402shield.app",
} as const;

export const MWA_DEVNET_CHAIN = "solana:devnet" as const;

export interface MwaAuthorizedSession {
  ownerPubkey: string;
  authToken: string;
}

export class MwaActionError extends Error {
  readonly code: "NO_WALLET_FOUND" | "USER_CANCELLED" | "RPC_ERROR" | "TX_FAILED";

  constructor(
    code: "NO_WALLET_FOUND" | "USER_CANCELLED" | "RPC_ERROR" | "TX_FAILED",
    message: string
  ) {
    super(message);
    this.name = "MwaActionError";
    this.code = code;
  }
}

export function decodeMwaAddressToBase58(address: string): string {
  if (isValidSolanaBase58(address)) {
    return address;
  }
  const bytes = Buffer.from(address, "base64");
  if (bytes.length !== 32) {
    throw new Error("Invalid MWA wallet public key length");
  }
  return new PublicKey(bytes).toBase58();
}

export function classifyMwaError(err: unknown): MwaActionError {
  if (err instanceof MwaActionError) {
    return err;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (
    lower.includes("no_wallet_found") ||
    lower.includes("no wallet") ||
    lower.includes("found no installed wallet") ||
    lower.includes("activitynotfoundexception")
  ) {
    return new MwaActionError(
      "NO_WALLET_FOUND",
      "No Solana MWA wallet found. Install Phantom, Solflare, or Seed Vault Simulator on Android and switch it to Devnet."
    );
  }
  if (
    lower.includes("cancel") ||
    lower.includes("declined") ||
    lower.includes("rejected") ||
    lower.includes("user aborted") ||
    lower.includes("closed")
  ) {
    return new MwaActionError(
      "USER_CANCELLED",
      "Wallet prompt was cancelled before authorization."
    );
  }
  if (lower.includes("escalationexpired") || lower.includes("0x177e")) {
    return new MwaActionError(
      "TX_FAILED",
      "Hold expired before confirmation — $0.00 spent"
    );
  }
  if (lower.includes("v12overrideforbidden") || lower.includes("0x177d")) {
    return new MwaActionError(
      "TX_FAILED",
      "Blocked by on-chain V12 policy protection — override forbidden."
    );
  }
  return new MwaActionError("TX_FAILED", msg || "MWA transaction failed");
}

async function authorizeSessionInTransact(
  wallet: {
    authorize: (params: {
      chain: typeof MWA_DEVNET_CHAIN;
      identity: typeof MWA_APP_IDENTITY;
      auth_token?: string;
    }) => Promise<{ accounts: ReadonlyArray<{ address: string }>; auth_token: string }>;
  },
  existingAuthToken?: string | null
) {
  if (existingAuthToken) {
    try {
      console.log("[MWA] Attempting authorize with existing auth_token...");
      return await wallet.authorize({
        chain: MWA_DEVNET_CHAIN,
        identity: MWA_APP_IDENTITY,
        auth_token: existingAuthToken,
      });
    } catch (err) {
      console.warn("[MWA] auth_token authorize failed, falling back to fresh authorize:", err);
    }
  }
  console.log("[MWA] Calling fresh wallet.authorize...");
  return await wallet.authorize({
    chain: MWA_DEVNET_CHAIN,
    identity: MWA_APP_IDENTITY,
  });
}

/**
 * Authorizes (or reauthorizes) MWA v2 session against Solana Devnet (`chain: 'solana:devnet'`).
 */
export async function authorizeMwaWallet(
  existingAuthToken?: string | null
): Promise<MwaAuthorizedSession> {
  try {
    return await transact(async (wallet) => {
      const authResult = await authorizeSessionInTransact(wallet, existingAuthToken);

      const primaryAccount = authResult.accounts[0];
      if (!primaryAccount) {
        throw new MwaActionError("NO_WALLET_FOUND", "Wallet returned zero accounts.");
      }

      const ownerPubkey = decodeMwaAddressToBase58(primaryAccount.address);
      return {
        ownerPubkey,
        authToken: authResult.auth_token,
      };
    });
  } catch (err) {
    throw classifyMwaError(err);
  }
}

/**
 * Signs and sends on-device constructed Anchor instructions via MWA v2 biometric confirmation,
 * then strictly awaits Solana Devnet finality confirmation (never optimistic).
 */
export async function signAndConfirmInstructionsViaMwa(params: {
  ownerPubkey: string;
  authToken: string | null;
  instructions: TransactionInstruction[];
}): Promise<{ signature: string; authToken: string; logs: string[] }> {
  const connection = getDevnetConnection();
  const ownerPk = new PublicKey(params.ownerPubkey);

  try {
    const {
      context: { slot: minContextSlot },
      value: latestBlockhash,
    } = await connection.getLatestBlockhashAndContext("confirmed");
    const tx = assembleFreshTransaction(
      ownerPk,
      latestBlockhash.blockhash,
      params.instructions
    );

    const { signature, nextAuthToken } = await transact(async (wallet) => {
      console.log("[MWA] tx session opened; authorizing...");
      const authResult = await authorizeSessionInTransact(wallet, params.authToken);
      console.log(
        "[MWA] authorize succeeded; calling signAndSendTransactions with minContextSlot:",
        minContextSlot
      );

      const signatures = await wallet.signAndSendTransactions({
        transactions: [tx],
        minContextSlot,
      });
      console.log("[MWA] signAndSendTransactions returned:", signatures);

      const sig = signatures[0];
      if (!sig) {
        throw new MwaActionError(
          "TX_FAILED",
          "MWA did not return a transaction signature."
        );
      }

      return {
        signature: sig,
        nextAuthToken: authResult.auth_token,
      };
    });

    const confirmation = await connection.confirmTransaction(
      {
        signature,
        blockhash: latestBlockhash.blockhash,
        lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
      },
      "confirmed"
    );

    if (confirmation.value.err) {
      throw new MwaActionError(
        "TX_FAILED",
        `Solana Devnet rejected transaction: ${JSON.stringify(confirmation.value.err)}`
      );
    }

    let logs: string[] = [];
    try {
      const txDetails = await connection.getTransaction(signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      });
      logs = txDetails?.meta?.logMessages ?? [];
    } catch {
      logs = [];
    }

    invalidatePolicyVaultSnapshotCache(params.ownerPubkey);

    return {
      signature,
      authToken: nextAuthToken,
      logs,
    };
  } catch (err) {
    throw classifyMwaError(err);
  }
}
