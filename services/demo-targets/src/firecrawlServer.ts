import express, { type Express, type Request, type Response } from "express";
import cors from "cors";
import {
  CURATED_QUICK_ADD_MERCHANTS,
  DEVNET_CAIP2_NETWORK,
  DEVNET_USDC_MINT,
  X402_HEADERS,
  type PaymentRequiredAccept,
  type PaymentRequiredPayload,
  type PaymentResponsePayload,
  type PaymentSignaturePayload,
} from "@x402shield/shared";
import { decodeBase64Json, encodeBase64Json } from "./facilitator.js";

export const DEFAULT_FIRECRAWL_PAY_TO =
  CURATED_QUICK_ADD_MERCHANTS[0]?.payToPubkey ??
  "CK2dZZgmyZ1sTp7LPCDu7jDitLpwPrNEqNtUstHhS89n";

export const FIRECRAWL_SCRAPE_AMOUNT_ATOMIC = "10000" as const;

export interface FirecrawlScrapeResult {
  ok: true;
  source: "firecrawl-live" | "fixture";
  targetUrl: string;
  markdown: string;
  metadata: {
    title: string;
    fetchedAt: string;
    wordCount: number;
  };
}

export interface FirecrawlServerDeps {
  payToPubkey?: string;
  facilitatorPubkey: string;
  facilitatorUrl?: string;
  firecrawlApiKey?: string;
  settlePayment?: (
    paymentPayload: PaymentSignaturePayload,
    paymentRequirements: PaymentRequiredAccept
  ) => Promise<PaymentResponsePayload>;
  liveScrape?: (targetUrl: string, apiKey: string) => Promise<FirecrawlScrapeResult>;
}

function resolveRequestOrigin(req: Request): { origin: string; hostname: string } {
  const hostHeader = req.get("host") || "localhost:4001";
  const protocol = req.protocol || "http";
  const origin = `${protocol}://${hostHeader}`;
  let hostname = "localhost";
  try {
    hostname = new URL(origin).hostname;
  } catch {
    hostname = hostHeader.split(":")[0] ?? "localhost";
  }
  return { origin, hostname };
}

export function buildFirecrawlFixtureMarkdown(targetUrl: string): FirecrawlScrapeResult {
  const markdown = [
    "# Solana Devnet DeFi Documentation",
    "",
    `Source: ${targetUrl}`,
    "",
    "## x402 Protocol Overview",
    "- Asset: Solana Devnet USDC (`4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`)",
    "- Scheme: `exact` (Path 1 SPL Token `TransferChecked`)",
    "- Settlement: Sponsored via `extra.feePayer`",
    "",
    "Verified clean documentation payload from Firecrawl Devnet wrapper.",
  ].join("\n");

  return {
    ok: true,
    source: "fixture",
    targetUrl,
    markdown,
    metadata: {
      title: "Solana Devnet DeFi Documentation",
      fetchedAt: new Date().toISOString(),
      wordCount: markdown.split(/\s+/).length,
    },
  };
}

async function defaultLiveFirecrawlScrape(
  targetUrl: string,
  apiKey: string
): Promise<FirecrawlScrapeResult> {
  const response = await fetch("https://api.firecrawl.dev/v1/scrape", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      url: targetUrl,
      formats: ["markdown"],
    }),
  });

  if (!response.ok) {
    throw new Error(`Firecrawl API returned HTTP ${response.status}`);
  }

  const json = (await response.json()) as {
    success?: boolean;
    data?: { markdown?: string; metadata?: { title?: string } };
  };
  const markdown = json.data?.markdown ?? "";
  if (!json.success || !markdown) {
    throw new Error("Firecrawl API returned empty markdown");
  }

  return {
    ok: true,
    source: "firecrawl-live",
    targetUrl,
    markdown,
    metadata: {
      title: json.data?.metadata?.title ?? "Firecrawl Live Scrape",
      fetchedAt: new Date().toISOString(),
      wordCount: markdown.split(/\s+/).length,
    },
  };
}

export function createFirecrawlApp(deps: FirecrawlServerDeps): Express {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  const payTo = deps.payToPubkey || process.env.FIRECRAWL_PAY_TO_PUBKEY || DEFAULT_FIRECRAWL_PAY_TO;
  const facilitatorUrl = deps.facilitatorUrl || process.env.FACILITATOR_URL || "http://localhost:4003";

  app.get("/health", (_req: Request, res: Response) => {
    res.json({
      status: "ok",
      service: "firecrawl-demo-target",
      payTo,
      facilitatorPubkey: deps.facilitatorPubkey,
    });
  });

  app.post("/scrape", async (req: Request, res: Response) => {
    const { origin, hostname } = resolveRequestOrigin(req);
    const resourceUrl = `${origin}/scrape`;

    const accept: PaymentRequiredAccept = {
      scheme: "exact",
      network: DEVNET_CAIP2_NETWORK,
      amount: FIRECRAWL_SCRAPE_AMOUNT_ATOMIC,
      asset: DEVNET_USDC_MINT,
      payTo,
      maxTimeoutSeconds: 60,
      extra: {
        feePayer: deps.facilitatorPubkey,
      },
    };

    const paymentRequired: PaymentRequiredPayload = {
      x402Version: 2,
      error: "Payment required: $0.01 USDC for Firecrawl Devnet scrape",
      resource: {
        url: resourceUrl,
        description: "Benign Firecrawl x402 Scrape Wrapper",
        mimeType: "application/json",
      },
      accepts: [accept],
      extensions: {
        siwx: {
          domain: hostname,
          uri: resourceUrl,
          statement: "Authenticate x402 scrape request",
          version: "1",
          chainId: DEVNET_CAIP2_NETWORK,
        },
      },
    };

    const sigHeader = req.header(X402_HEADERS.PAYMENT_SIGNATURE);
    if (!sigHeader) {
      const encoded = encodeBase64Json(paymentRequired);
      res
        .status(402)
        .setHeader(X402_HEADERS.PAYMENT_REQUIRED, encoded)
        .json({ error: paymentRequired.error, paymentRequired });
      return;
    }

    // Mid-Drip Stall Hook (?stall=true): agent ATA received drip_exact, now merchant stalls settlement
    if (req.query.stall === "true") {
      res.status(503).json({
        ok: false,
        stalled: true,
        error: "Mid-drip facilitator settlement stalled before completion; residual USDC remains in agent ATA",
      });
      return;
    }

    let paymentPayload: PaymentSignaturePayload;
    try {
      paymentPayload = decodeBase64Json<PaymentSignaturePayload>(sigHeader);
    } catch {
      res.status(400).json({ error: "Invalid Base64 PAYMENT-SIGNATURE header" });
      return;
    }

    let settlement: PaymentResponsePayload;
    try {
      if (deps.settlePayment) {
        settlement = await deps.settlePayment(paymentPayload, accept);
      } else {
        const settleRes = await fetch(`${facilitatorUrl}/settle`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            paymentPayload,
            paymentRequirements: accept,
          }),
        });
        settlement = (await settleRes.json()) as PaymentResponsePayload;
      }
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: `Facilitator settle unreachable: ${err instanceof Error ? err.message : String(err)}`,
      });
      return;
    }

    if (!settlement.success) {
      res.status(402).json({
        ok: false,
        error: settlement.errorReason ?? "Payment settlement rejected",
        settlement,
      });
      return;
    }

    const scrapeTarget =
      typeof (req.body as { url?: unknown } | undefined)?.url === "string"
        ? ((req.body as { url: string }).url)
        : "https://docs.solana.com/developing/intro";

    const apiKey = (deps.firecrawlApiKey ?? process.env.FIRECRAWL_API_KEY ?? "").trim();
    let scrapeData: FirecrawlScrapeResult;
    if (apiKey.length > 0) {
      try {
        scrapeData = deps.liveScrape
          ? await deps.liveScrape(scrapeTarget, apiKey)
          : await defaultLiveFirecrawlScrape(scrapeTarget, apiKey);
      } catch {
        scrapeData = buildFirecrawlFixtureMarkdown(scrapeTarget);
      }
    } else {
      scrapeData = buildFirecrawlFixtureMarkdown(scrapeTarget);
    }

    res
      .status(200)
      .setHeader(X402_HEADERS.PAYMENT_RESPONSE, encodeBase64Json(settlement))
      .json(scrapeData);
  });

  return app;
}
