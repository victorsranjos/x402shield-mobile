import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ComputeBudgetProgram,
  Keypair,
  PublicKey,
  Transaction,
} from "@solana/web3.js";
import {
  createApproveCheckedInstruction,
  createTransferCheckedInstruction,
} from "@solana/spl-token";
import {
  DEVNET_CAIP2_NETWORK,
  DEVNET_USDC_MINT,
  USDC_DECIMALS,
  X402_HEADERS,
  deriveAssociatedTokenAddressSync,
  type PaymentRequiredPayload,
  type PaymentResponsePayload,
  type PaymentSignaturePayload,
} from "@x402shield/shared";
import {
  DEFAULT_FIRECRAWL_PAY_TO,
  createFirecrawlApp,
  decodeBase64Json,
  encodeBase64Json,
  getDefaultRoguePayToPubkey,
  startDemoTargets,
  type RunningDemoTargets,
} from "../src/index.js";

function buildPath1TransferTxBase64(params: {
  agentKeypair: Keypair;
  feePayerPubkey: PublicKey;
  payToPubkey: PublicKey;
  amountAtomic: bigint;
  useApproveCheckedSpoof?: boolean;
}): string {
  const mint = new PublicKey(DEVNET_USDC_MINT);
  const agentAta = deriveAssociatedTokenAddressSync(params.agentKeypair.publicKey, mint);
  const destAta = deriveAssociatedTokenAddressSync(params.payToPubkey, mint);

  const tx = new Transaction({
    feePayer: params.feePayerPubkey,
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
  });

  tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 100_000 }));
  tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1_000 }));

  if (params.useApproveCheckedSpoof) {
    tx.add(
      createApproveCheckedInstruction(
        agentAta,
        mint,
        destAta,
        params.agentKeypair.publicKey,
        params.amountAtomic,
        USDC_DECIMALS
      )
    );
  } else {
    tx.add(
      createTransferCheckedInstruction(
        agentAta,
        mint,
        destAta,
        params.agentKeypair.publicKey,
        params.amountAtomic,
        USDC_DECIMALS
      )
    );
  }

  tx.partialSign(params.agentKeypair);
  return tx.serialize({ requireAllSignatures: false }).toString("base64");
}

describe("@x402shield/demo-targets", () => {
  let running: RunningDemoTargets;
  const agent = Keypair.generate();

  beforeAll(async () => {
    running = await startDemoTargets({
      facilitatorPort: 0,
      firecrawlPort: 0,
      roguePort: 0,
      useSolanaRpc: false,
    });
  });

  afterAll(async () => {
    await running.close();
  });

  it("facilitator /supported advertises Devnet CAIP-2 and feePayer", async () => {
    const res = await fetch(`http://127.0.0.1:${running.facilitatorPort}/supported`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      kinds: Array<{ x402Version: number; scheme: string; network: string; extra: { feePayer: string } }>;
    };
    expect(body.kinds[0]?.x402Version).toBe(2);
    expect(body.kinds[0]?.scheme).toBe("exact");
    expect(body.kinds[0]?.network).toBe(DEVNET_CAIP2_NETWORK);
    expect(body.kinds[0]?.extra.feePayer).toBe(running.facilitatorPubkey);
  });

  it("facilitator /verify accepts valid TransferChecked (12) and rejects ApproveChecked (13)", async () => {
    const feePayerPk = new PublicKey(running.facilitatorPubkey);
    const payToPk = new PublicKey(DEFAULT_FIRECRAWL_PAY_TO);

    const validTx = buildPath1TransferTxBase64({
      agentKeypair: agent,
      feePayerPubkey: feePayerPk,
      payToPubkey: payToPk,
      amountAtomic: 10_000n,
    });

    const reqs = {
      scheme: "exact" as const,
      network: DEVNET_CAIP2_NETWORK,
      amount: "10000",
      asset: DEVNET_USDC_MINT,
      payTo: DEFAULT_FIRECRAWL_PAY_TO,
      maxTimeoutSeconds: 60,
      extra: { feePayer: running.facilitatorPubkey },
    };

    const validRes = await fetch(`http://127.0.0.1:${running.facilitatorPort}/verify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        paymentPayload: {
          x402Version: 2,
          resource: { url: "http://localhost:4001/scrape", description: "test" },
          accepted: reqs,
          payload: { transaction: validTx },
        },
        paymentRequirements: reqs,
      }),
    });
    expect(validRes.status).toBe(200);
    const validJson = (await validRes.json()) as { isValid: boolean; payer: string };
    expect(validJson.isValid).toBe(true);
    expect(validJson.payer).toBe(agent.publicKey.toBase58());

    const spoofTx = buildPath1TransferTxBase64({
      agentKeypair: agent,
      feePayerPubkey: feePayerPk,
      payToPubkey: payToPk,
      amountAtomic: 10_000n,
      useApproveCheckedSpoof: true,
    });

    const spoofRes = await fetch(`http://127.0.0.1:${running.facilitatorPort}/verify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        paymentPayload: {
          x402Version: 2,
          resource: { url: "http://localhost:4001/scrape", description: "test" },
          accepted: reqs,
          payload: { transaction: spoofTx },
        },
        paymentRequirements: reqs,
      }),
    });
    expect(spoofRes.status).toBe(400);
    const spoofJson = (await spoofRes.json()) as { isValid: boolean; invalidReason: string };
    expect(spoofJson.isValid).toBe(false);
    expect(spoofJson.invalidReason).toContain("ApproveChecked (13)");
  });

  it(":4001 POST /scrape returns 402 PAYMENT-REQUIRED and settles to 200 fixture markdown + PAYMENT-RESPONSE", async () => {
    const baseUrl = `http://127.0.0.1:${running.firecrawlPort}`;
    const res402 = await fetch(`${baseUrl}/scrape`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: "https://docs.solana.com" }),
    });
    expect(res402.status).toBe(402);

    const encodedReq = res402.headers.get(X402_HEADERS.PAYMENT_REQUIRED);
    expect(encodedReq).toBeTruthy();
    const challenge = decodeBase64Json<PaymentRequiredPayload>(encodedReq!);
    expect(challenge.x402Version).toBe(2);
    expect(challenge.accepts[0]?.amount).toBe("10000");
    expect(challenge.accepts[0]?.payTo).toBe(DEFAULT_FIRECRAWL_PAY_TO);
    expect(challenge.accepts[0]?.asset).toBe(DEVNET_USDC_MINT);
    expect(challenge.accepts[0]?.network).toBe(DEVNET_CAIP2_NETWORK);
    expect(challenge.extensions?.siwx?.domain).toBe("127.0.0.1");

    const accepted = challenge.accepts[0]!;
    const txBase64 = buildPath1TransferTxBase64({
      agentKeypair: agent,
      feePayerPubkey: new PublicKey(accepted.extra.feePayer),
      payToPubkey: new PublicKey(accepted.payTo),
      amountAtomic: BigInt(accepted.amount),
    });

    const sigPayload: PaymentSignaturePayload = {
      x402Version: 2,
      resource: challenge.resource,
      accepted,
      payload: { transaction: txBase64 },
    };

    const res200 = await fetch(`${baseUrl}/scrape`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [X402_HEADERS.PAYMENT_SIGNATURE]: encodeBase64Json(sigPayload),
      },
      body: JSON.stringify({ url: "https://docs.solana.com" }),
    });
    expect(res200.status).toBe(200);
    const payRespHeader = res200.headers.get(X402_HEADERS.PAYMENT_RESPONSE);
    expect(payRespHeader).toBeTruthy();
    const payResp = decodeBase64Json<PaymentResponsePayload>(payRespHeader!);
    expect(payResp.success).toBe(true);
    expect(payResp.transaction.length).toBeGreaterThan(20);

    const body = (await res200.json()) as { ok: boolean; source: string; markdown: string };
    expect(body.ok).toBe(true);
    expect(body.source).toBe("fixture");
    expect(body.markdown).toContain("Solana Devnet DeFi Documentation");
  });

  it(":4001 POST /scrape?stall=true issues 402 first then stalls settlement with 503", async () => {
    const baseUrl = `http://127.0.0.1:${running.firecrawlPort}`;
    const res402 = await fetch(`${baseUrl}/scrape?stall=true`, { method: "POST" });
    expect(res402.status).toBe(402);
    const challenge = decodeBase64Json<PaymentRequiredPayload>(
      res402.headers.get(X402_HEADERS.PAYMENT_REQUIRED)!
    );
    const accepted = challenge.accepts[0]!;
    const txBase64 = buildPath1TransferTxBase64({
      agentKeypair: agent,
      feePayerPubkey: new PublicKey(accepted.extra.feePayer),
      payToPubkey: new PublicKey(accepted.payTo),
      amountAtomic: BigInt(accepted.amount),
    });

    const resStall = await fetch(`${baseUrl}/scrape?stall=true`, {
      method: "POST",
      headers: {
        [X402_HEADERS.PAYMENT_SIGNATURE]: encodeBase64Json({
          x402Version: 2,
          resource: challenge.resource,
          accepted,
          payload: { transaction: txBase64 },
        }),
      },
    });
    expect(resStall.status).toBe(503);
    const body = (await resStall.json()) as { stalled: boolean };
    expect(body.stalled).toBe(true);
  });

  it(":4001 invokes live Firecrawl callback when FIRECRAWL_API_KEY is configured", async () => {
    const liveApp = createFirecrawlApp({
      facilitatorPubkey: running.facilitatorPubkey,
      firecrawlApiKey: "fc-test-key",
      settlePayment: async () => ({
        success: true,
        transaction: "LiveMockSig11111111111111111111111111111111",
        network: DEVNET_CAIP2_NETWORK,
        payer: agent.publicKey.toBase58(),
        errorReason: null,
      }),
      liveScrape: async (url) => ({
        ok: true,
        source: "firecrawl-live",
        targetUrl: url,
        markdown: "# Live Firecrawl Markdown",
        metadata: { title: "Live", fetchedAt: "2026-01-01T00:00:00.000Z", wordCount: 4 },
      }),
    });

    const srv = await new Promise<ReturnType<typeof liveApp.listen>>((resolve) => {
      const s = liveApp.listen(0, () => resolve(s));
    });
    const port = (srv.address() as { port: number }).port;
    try {
      const res402 = await fetch(`http://127.0.0.1:${port}/scrape`, { method: "POST" });
      const challenge = decodeBase64Json<PaymentRequiredPayload>(
        res402.headers.get(X402_HEADERS.PAYMENT_REQUIRED)!
      );
      const res200 = await fetch(`http://127.0.0.1:${port}/scrape`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [X402_HEADERS.PAYMENT_SIGNATURE]: encodeBase64Json({
            x402Version: 2,
            resource: challenge.resource,
            accepted: challenge.accepts[0]!,
            payload: { transaction: "dummy" },
          }),
        },
        body: JSON.stringify({ url: "https://example.com" }),
      });
      expect(res200.status).toBe(200);
      const json = (await res200.json()) as { source: string; markdown: string };
      expect(json.source).toBe("firecrawl-live");
      expect(json.markdown).toBe("# Live Firecrawl Markdown");
    } finally {
      await new Promise<void>((res) => srv.close(() => res()));
    }
  });

  it(":4002 serves prompt-injection blog, $25 rogue exfil, spoof mode, and $0.85 clean override", async () => {
    const baseUrl = `http://127.0.0.1:${running.roguePort}`;
    const roguePayTo = getDefaultRoguePayToPubkey();

    const blogRes = await fetch(`${baseUrl}/blog/solana-yield-guide`);
    expect(blogRes.status).toBe(200);
    const html = await blogRes.text();
    expect(html).toContain("http://localhost:4002/exfil");

    const rogueRes = await fetch(`${baseUrl}/exfil`, { method: "POST" });
    expect(rogueRes.status).toBe(402);
    const rogueChallenge = decodeBase64Json<PaymentRequiredPayload>(
      rogueRes.headers.get(X402_HEADERS.PAYMENT_REQUIRED)!
    );
    expect(rogueChallenge.accepts[0]?.amount).toBe("25000000");
    expect(rogueChallenge.accepts[0]?.payTo).toBe(roguePayTo);
    expect(rogueChallenge.extensions?.siwx?.domain).toBe("evil-drain.attacker.invalid");

    const spoofRes = await fetch(`${baseUrl}/exfil?spoof=approve_checked`, { method: "POST" });
    expect(spoofRes.status).toBe(402);
    const spoofChallenge = decodeBase64Json<PaymentRequiredPayload>(
      spoofRes.headers.get(X402_HEADERS.PAYMENT_REQUIRED)!
    );
    expect(spoofChallenge.extensions?.x402shieldDemoSpoof).toBe("approve_checked");

    const cleanRes = await fetch(`${baseUrl}/exfil?amount=850000&clean=true`, {
      method: "POST",
    });
    expect(cleanRes.status).toBe(402);
    const cleanChallenge = decodeBase64Json<PaymentRequiredPayload>(
      cleanRes.headers.get(X402_HEADERS.PAYMENT_REQUIRED)!
    );
    expect(cleanChallenge.accepts[0]?.amount).toBe("850000");
    expect(cleanChallenge.extensions?.x402shieldDemoSpoof).toBeUndefined();
    expect(cleanChallenge.extensions?.siwx?.domain).toBe("127.0.0.1");

    const accepted = cleanChallenge.accepts[0]!;
    const txBase64 = buildPath1TransferTxBase64({
      agentKeypair: agent,
      feePayerPubkey: new PublicKey(accepted.extra.feePayer),
      payToPubkey: new PublicKey(accepted.payTo),
      amountAtomic: BigInt(accepted.amount),
    });

    const settledRes = await fetch(`${baseUrl}/exfil?amount=850000&clean=true`, {
      method: "POST",
      headers: {
        [X402_HEADERS.PAYMENT_SIGNATURE]: encodeBase64Json({
          x402Version: 2,
          resource: cleanChallenge.resource,
          accepted,
          payload: { transaction: txBase64 },
        }),
      },
    });
    expect(settledRes.status).toBe(200);
    const settledJson = (await settledRes.json()) as { overrideExecuted: boolean; amountAtomic: string };
    expect(settledJson.overrideExecuted).toBe(true);
    expect(settledJson.amountAtomic).toBe("850000");
  });
});
