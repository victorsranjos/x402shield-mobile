import express, { type Express, type Request, type Response } from "express";
import cors from "cors";
import type {
  DemoSimulateRequest,
  ProxyEscalationDenyRequest,
  ProxyFetchRequest,
  ProxyVaultSyncRequest,
} from "@x402shield/shared";
import type { ProxyEngine } from "./proxyEngine.js";

export function createProxyApp(engine: ProxyEngine): Express {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  app.get("/proxy/health", async (_req: Request, res: Response) => {
    const health = await engine.getHealth();
    res.json(health);
  });

  app.post("/proxy/session/new", (_req: Request, res: Response) => {
    const created = engine.createNewSession();
    res.json(created);
  });

  app.post("/proxy/vault/sync", async (req: Request, res: Response) => {
    const body = req.body as Partial<ProxyVaultSyncRequest> | undefined;
    if (!body?.vaultPda || typeof body.vaultPda !== "string") {
      res.status(400).json({ ok: false, error: "vaultPda is required" });
      return;
    }
    try {
      const synced = await engine.syncVault(body.vaultPda);
      res.json(synced);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.post("/proxy/escalation/:id/deny", async (req: Request, res: Response) => {
    const idParam = req.params.id;
    const id = Array.isArray(idParam) ? idParam[0] : idParam;
    const body = req.body as Partial<ProxyEscalationDenyRequest> | undefined;
    if (!id || !body?.vaultPda || typeof body.vaultPda !== "string") {
      res.status(400).json({ ok: false, error: "escalation id and vaultPda are required" });
      return;
    }
    const result = await engine.denyEscalation(id, body.vaultPda);
    if (!result.ok) {
      res.status(404).json(result);
      return;
    }
    res.json(result);
  });

  app.post("/proxy/fetch", async (req: Request, res: Response) => {
    const body = req.body as ProxyFetchRequest | undefined;
    if (!body || typeof body.targetUrl !== "string") {
      res.status(403).json({
        ok: false,
        errorCode: "POLICY_DENIED",
        message: "targetUrl is required",
      });
      return;
    }

    const result = await engine.handleProxyFetch(body);
    res.status(result.httpStatus).json(result.body);
  });

  app.post("/demo/simulate", async (req: Request, res: Response) => {
    const body = req.body as DemoSimulateRequest | undefined;
    if (!body || typeof body.scenario !== "string") {
      res.status(400).json({
        ok: false,
        scenario: "",
        proxyStatus: 400,
        result: {
          ok: false,
          errorCode: "POLICY_DENIED",
          message: "scenario is required",
        },
      });
      return;
    }

    const simRes = await engine.simulateDemoScenario(body);
    res.status(simRes.proxyStatus).json(simRes);
  });

  return app;
}
