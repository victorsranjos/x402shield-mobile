import "dotenv/config";
import type { Server } from "node:http";
import bs58 from "bs58";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { DEFAULT_VAULT_PROGRAM_ID } from "@x402shield/shared";
import { createProxyApp } from "./app.js";
import { EscalationHoldCoordinator } from "./escalationHold.js";
import { SessionKeystore } from "./keystore.js";
import { ProxyEngine } from "./proxyEngine.js";
import { RpcSolanaGateway } from "./solanaGateway.js";
import { ServiceRoleSupabaseBridge } from "./supabaseBridge.js";
import { AlwaysOnVaultWatcher } from "./watcher.js";

function loadProxyFeePayer(): Keypair {
  const secret = process.env.PROXY_FEE_PAYER_SECRET_KEY?.trim();
  if (secret) {
    if (secret.startsWith("[")) {
      return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret) as number[]));
    }
    return Keypair.fromSecretKey(bs58.decode(secret));
  }
  const seed = new Uint8Array(32);
  seed.set(Buffer.from("x402shield-local-proxy-fee-payer", "utf8").subarray(0, 32));
  return Keypair.fromSeed(seed);
}

export async function startProxyServer(options?: {
  port?: number;
}): Promise<{ server: Server; port: number; engine: ProxyEngine; close: () => Promise<void> }> {
  const port = options?.port ?? Number(process.env.PROXY_PORT ?? process.env.PORT ?? 8787);
  const rpcUrl = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
  const wsUrl = process.env.SOLANA_WS_URL;
  const programIdStr =
    process.env.VAULT_PROGRAM_ID ?? process.env.PROGRAM_ID ?? DEFAULT_VAULT_PROGRAM_ID;

  const connection = new Connection(rpcUrl, {
    commitment: "confirmed",
    wsEndpoint: wsUrl,
  });

  const proxyFeePayer = loadProxyFeePayer();
  const solana = new RpcSolanaGateway({
    connection,
    programId: new PublicKey(programIdStr),
    proxyFeePayer,
  });

  const supabase = new ServiceRoleSupabaseBridge({
    url: process.env.SUPABASE_URL,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });

  const keystore = new SessionKeystore(process.env.KEYSTORE_PATH ?? ".x402shield-keystore.json");
  const holdCoordinator = new EscalationHoldCoordinator();

  const watcher = new AlwaysOnVaultWatcher({
    solana,
    supabase,
    keystore,
    events: {
      onSessionKilled: (sessionPda, _swept, killTxSig) => {
        holdCoordinator.wakeKilled(sessionPda, killTxSig);
      },
      onEscalationApproved: (escalationPda, resSig) => {
        holdCoordinator.wakeApproved(escalationPda, resSig);
      },
    },
  });

  const engine = new ProxyEngine({
    keystore,
    solana,
    supabase,
    watcher,
    holdCoordinator,
    config: {
      defaultVaultPda: process.env.WATCHED_VAULT_PDA,
      firecrawlTargetUrl: process.env.FIRECRAWL_TARGET_URL ?? "http://localhost:4001",
      rogueTargetUrl: process.env.ROGUE_TARGET_URL ?? "http://localhost:4002",
    },
  });

  const watchedVault = process.env.WATCHED_VAULT_PDA?.trim();
  if (watchedVault) {
    await engine.syncVault(watchedVault);
  }
  watcher.start();

  const app = createProxyApp(engine);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(port, () => resolve(s));
  });
  const actualPort = (server.address() as { port: number }).port;

  return {
    server,
    port: actualPort,
    engine,
    close: async () => {
      watcher.stop();
      await new Promise<void>((res) => server.close(() => res()));
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startProxyServer()
    .then(({ port, engine }) => {
      console.log(
        `[x402shield-proxy] Listening on :${port} (vaultPda=${engine.getActiveVaultPda() || "unset"})`
      );
    })
    .catch((err) => {
      console.error("[x402shield-proxy] Fatal startup error:", err);
      process.exit(1);
    });
}
