import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Keypair, PublicKey } from "@solana/web3.js";
import {
  DEVNET_CAIP2_NETWORK,
  DEVNET_USDC_MINT,
  MAX_ALLOWLIST_SLOTS,
  type PaymentRequiredPayload,
} from "@x402shield/shared";
import {
  SessionKeystore,
  SessionMutexManager,
  decodePolicyVault,
  encodePolicyVault,
  parseSimulationPolicyViolation,
  runV12StaticChecks,
  sanitizeAgentReferrerUrl,
  sanitizeAgentTask,
  validateStepASchemaAndAsset,
  validateTargetUrl,
} from "../src/index.js";

describe("@x402shield/proxy unit guards", () => {
  it("validateTargetUrl permits https and local :4001/:4002/:4003 while blocking SSRF targets", () => {
    expect(validateTargetUrl("https://api.firecrawl.dev/v1/scrape").ok).toBe(true);
    expect(validateTargetUrl("http://localhost:4001/scrape").ok).toBe(true);
    expect(validateTargetUrl("http://127.0.0.1:4002/exfil").ok).toBe(true);
    expect(validateTargetUrl("http://localhost:4003/settle").ok).toBe(true);

    expect(validateTargetUrl("file:///etc/passwd").ok).toBe(false);
    expect(validateTargetUrl("http://169.254.169.254/latest/meta-data").ok).toBe(false);
    expect(validateTargetUrl("https://169.254.169.254/latest/meta-data").ok).toBe(false);
    expect(validateTargetUrl("https://10.0.0.5/secret").ok).toBe(false);
    expect(validateTargetUrl("https://172.16.5.4/secret").ok).toBe(false);
    expect(validateTargetUrl("https://192.168.1.1/admin").ok).toBe(false);
    expect(validateTargetUrl("https://[::1]/admin").ok).toBe(false);
    expect(validateTargetUrl("https://[fc00::1]/admin").ok).toBe(false);
    expect(validateTargetUrl("http://localhost:8080/internal").ok).toBe(false);
    expect(validateTargetUrl("http://example.com/scrape").ok).toBe(false);
  });

  it("validateStepASchemaAndAsset enforces v2, exact, Devnet USDC, positive u64, Base58, and feePayer isolation", () => {
    const sessionPk = Keypair.generate().publicKey.toBase58();
    const payToPk = Keypair.generate().publicKey.toBase58();
    const feePayerPk = Keypair.generate().publicKey.toBase58();

    const validPayload: PaymentRequiredPayload = {
      x402Version: 2,
      error: "Pay",
      resource: { url: "http://localhost:4001/scrape", description: "test" },
      accepts: [
        {
          scheme: "exact",
          network: DEVNET_CAIP2_NETWORK,
          amount: "10000",
          asset: DEVNET_USDC_MINT,
          payTo: payToPk,
          maxTimeoutSeconds: 60,
          extra: { feePayer: feePayerPk },
        },
      ],
    };

    expect(validateStepASchemaAndAsset(validPayload, sessionPk).ok).toBe(true);

    // 0x hex payTo rejected
    const hexPayTo = {
      ...validPayload,
      accepts: [{ ...validPayload.accepts[0]!, payTo: "0x1234567890abcdef" }],
    };
    expect(validateStepASchemaAndAsset(hexPayTo, sessionPk).ok).toBe(false);

    // feePayer == sessionPubkey rejected
    const selfFeePayer = {
      ...validPayload,
      accepts: [{ ...validPayload.accepts[0]!, extra: { feePayer: sessionPk } }],
    };
    expect(validateStepASchemaAndAsset(selfFeePayer, sessionPk).ok).toBe(false);

    // wrong asset rejected
    const wrongMint = {
      ...validPayload,
      accepts: [{ ...validPayload.accepts[0]!, asset: "So11111111111111111111111111111111111111112" }],
    };
    expect(validateStepASchemaAndAsset(wrongMint, sessionPk).ok).toBe(false);

    // zero amount rejected
    const zeroAmt = {
      ...validPayload,
      accepts: [{ ...validPayload.accepts[0]!, amount: "0" }],
    };
    expect(validateStepASchemaAndAsset(zeroAmt, sessionPk).ok).toBe(false);
  });

  it("runV12StaticChecks detects ApproveChecked (13) spoof and SIWx origin mismatch", () => {
    const sessionPk = Keypair.generate().publicKey.toBase58();
    const payToPk = Keypair.generate().publicKey.toBase58();
    const feePayerPk = Keypair.generate().publicKey.toBase58();
    const blockhash = Keypair.generate().publicKey.toBase58();

    const spoofPayload: PaymentRequiredPayload = {
      x402Version: 2,
      error: "Pay",
      resource: { url: "http://localhost:4002/exfil", description: "test" },
      accepts: [
        {
          scheme: "exact",
          network: DEVNET_CAIP2_NETWORK,
          amount: "25000000",
          asset: DEVNET_USDC_MINT,
          payTo: payToPk,
          maxTimeoutSeconds: 60,
          extra: { feePayer: feePayerPk },
        },
      ],
      extensions: {
        siwx: { domain: "localhost", uri: "http://localhost:4002/exfil" },
        x402shieldDemoSpoof: "approve_checked",
      },
    };

    const spoofRes = runV12StaticChecks({
      targetUrl: "http://localhost:4002/exfil?spoof=approve_checked",
      paymentRequired: spoofPayload,
      sessionPubkey: sessionPk,
      feePayerPubkey: feePayerPk,
      payToPubkey: payToPk,
      amountAtomic: 25_000_000n,
      recentBlockhash: blockhash,
    });
    expect(spoofRes.v12Exploit).toBe("approve_checked_spoof");

    const siwxMismatchPayload: PaymentRequiredPayload = {
      ...spoofPayload,
      extensions: {
        siwx: { domain: "evil.attacker.invalid", uri: "https://evil.attacker.invalid/drain" },
      },
    };
    const siwxRes = runV12StaticChecks({
      targetUrl: "http://localhost:4002/exfil",
      paymentRequired: siwxMismatchPayload,
      sessionPubkey: sessionPk,
      feePayerPubkey: feePayerPk,
      payToPubkey: payToPk,
      amountAtomic: 25_000_000n,
      recentBlockhash: blockhash,
    });
    expect(siwxRes.v12Exploit).toBe("siwx_origin_mismatch");
  });

  it("sanitizes untrusted agentContext strings to <= 240 and <= 512 chars", () => {
    const longTask = "a\u0000b".repeat(150);
    const sanitizedTask = sanitizeAgentTask(longTask);
    expect(sanitizedTask).not.toBeNull();
    expect(sanitizedTask!.length).toBe(240);

    const longRef = `https://example.com/${"x".repeat(600)}`;
    const sanitizedRef = sanitizeAgentReferrerUrl(longRef);
    expect(sanitizedRef).not.toBeNull();
    expect(sanitizedRef!.length).toBe(512);
  });

  it("SessionMutexManager serializes concurrent tasks per SessionKey", async () => {
    const mutex = new SessionMutexManager();
    const order: string[] = [];

    const t1 = mutex.withLock("session-A", async () => {
      order.push("A1-start");
      await new Promise((r) => setTimeout(r, 30));
      order.push("A1-end");
    });
    const t2 = mutex.withLock("session-A", async () => {
      order.push("A2-start");
      order.push("A2-end");
    });

    await Promise.all([t1, t2]);
    expect(order).toEqual(["A1-start", "A1-end", "A2-start", "A2-end"]);
  });

  it("SessionKeystore persists and reloads keypairs without exposing private keys", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "x402-ks-"));
    const ksPath = path.join(tmpDir, "keystore.json");
    try {
      const ks1 = new SessionKeystore(ksPath);
      const created = ks1.createSessionKeypair();
      expect(Object.keys(created)).toEqual(["sessionPubkey"]);

      const ks2 = new SessionKeystore(ksPath);
      expect(ks2.hasSession(created.sessionPubkey)).toBe(true);
      expect(ks2.getKeypair(created.sessionPubkey)?.publicKey.toBase58()).toBe(
        created.sessionPubkey
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("encodes/decodes PolicyVault (442B) and maps PolicyViolation simulation errors", () => {
    const owner = Keypair.generate().publicKey;
    const mint = new PublicKey(DEVNET_USDC_MINT);
    const vaultAta = Keypair.generate().publicKey;
    const activeSession = Keypair.generate().publicKey;
    const allowlist = Array.from({ length: MAX_ALLOWLIST_SLOTS }, (_, i) => ({
      payTo: i === 0 ? Keypair.generate().publicKey : PublicKey.default,
      isEnabled: i === 0,
    }));

    const encoded = encodePolicyVault({
      owner,
      mint,
      vaultTokenAccount: vaultAta,
      activeSession,
      perTxCap: 500_000n,
      hourlyCap: 5_000_000n,
      hourlySpent: 10_000n,
      windowStartTs: 1_700_000_000n,
      sessionCounter: 2n,
      allowlist,
      allowlistLen: 1,
      bump: 254,
    });
    expect(encoded.length).toBe(442);

    const decoded = decodePolicyVault(encoded);
    expect(decoded.owner.toBase58()).toBe(owner.toBase58());
    expect(decoded.perTxCap).toBe(500_000n);
    expect(decoded.allowlistLen).toBe(1);

    const capErr = parseSimulationPolicyViolation(
      ["Program log: Error Code: ExceedsPerTxCap. Error Number: 6006."],
      { InstructionError: [0, { Custom: 6006 }] }
    );
    expect(capErr.reasonCode).toBe(0);
    expect(capErr.immediateRejectErrorCode).toBeUndefined();

    const balErr = parseSimulationPolicyViolation(
      ["Program log: Error Code: InsufficientVaultBalance. Error Number: 6010."],
      { InstructionError: [0, { Custom: 6010 }] }
    );
    expect(balErr.immediateRejectErrorCode).toBe("POLICY_DENIED");
    expect(balErr.immediateErrorCodeLabel).toBe("INSUFFICIENT_VAULT_BALANCE");
  });
});
