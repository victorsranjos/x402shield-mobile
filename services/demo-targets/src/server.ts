import "dotenv/config";
import type { Server } from "node:http";
import { Connection } from "@solana/web3.js";
import {
  createFacilitatorApp,
  getDefaultFacilitatorKeypair,
} from "./facilitator.js";
import { createFirecrawlApp } from "./firecrawlServer.js";
import { createRogueApp } from "./rogueServer.js";

export interface RunningDemoTargets {
  facilitatorServer: Server;
  firecrawlServer: Server;
  rogueServer: Server;
  facilitatorPort: number;
  firecrawlPort: number;
  roguePort: number;
  facilitatorPubkey: string;
  close: () => Promise<void>;
}

export async function startDemoTargets(options?: {
  facilitatorPort?: number;
  firecrawlPort?: number;
  roguePort?: number;
  useSolanaRpc?: boolean;
}): Promise<RunningDemoTargets> {
  const facilitatorPort =
    options?.facilitatorPort ?? Number(process.env.FACILITATOR_PORT ?? 4003);
  const firecrawlPort =
    options?.firecrawlPort ??
    Number(process.env.FIRECRAWL_TARGET_PORT ?? process.env.FIRECRAWL_SERVER_PORT ?? 4001);
  const roguePort =
    options?.roguePort ??
    Number(process.env.ROGUE_TARGET_PORT ?? process.env.ROGUE_SERVER_PORT ?? 4002);

  const feePayer = getDefaultFacilitatorKeypair();
  const facilitatorPubkey = feePayer.publicKey.toBase58();

  const useRpc = options?.useSolanaRpc ?? Boolean(process.env.SOLANA_RPC_URL);
  const connection =
    useRpc && process.env.SOLANA_RPC_URL
      ? new Connection(process.env.SOLANA_RPC_URL, "confirmed")
      : undefined;

  const facilitatorApp = createFacilitatorApp({
    feePayer,
    connection,
  });

  const facilitatorServer = await new Promise<Server>((resolve) => {
    const s = facilitatorApp.listen(facilitatorPort, () => resolve(s));
  });
  const actualFacilitatorPort =
    (facilitatorServer.address() as { port: number }).port;
  const facilitatorUrl = `http://127.0.0.1:${actualFacilitatorPort}`;

  const firecrawlApp = createFirecrawlApp({
    facilitatorPubkey,
    facilitatorUrl,
  });
  const firecrawlServer = await new Promise<Server>((resolve) => {
    const s = firecrawlApp.listen(firecrawlPort, () => resolve(s));
  });
  const actualFirecrawlPort =
    (firecrawlServer.address() as { port: number }).port;

  const rogueApp = createRogueApp({
    facilitatorPubkey,
    facilitatorUrl,
  });
  const rogueServer = await new Promise<Server>((resolve) => {
    const s = rogueApp.listen(roguePort, () => resolve(s));
  });
  const actualRoguePort = (rogueServer.address() as { port: number }).port;

  return {
    facilitatorServer,
    firecrawlServer,
    rogueServer,
    facilitatorPort: actualFacilitatorPort,
    firecrawlPort: actualFirecrawlPort,
    roguePort: actualRoguePort,
    facilitatorPubkey,
    close: async () => {
      await Promise.all([
        new Promise<void>((res) => facilitatorServer.close(() => res())),
        new Promise<void>((res) => firecrawlServer.close(() => res())),
        new Promise<void>((res) => rogueServer.close(() => res())),
      ]);
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startDemoTargets()
    .then((running) => {
      console.log(
        `[demo-targets] Facilitator :${running.facilitatorPort} (${running.facilitatorPubkey}, rpc=${Boolean(process.env.SOLANA_RPC_URL)}), Firecrawl :${running.firecrawlPort}, Rogue :${running.roguePort}`
      );
    })
    .catch((err) => {
      console.error("[demo-targets] Fatal startup error:", err);
      process.exit(1);
    });
}
