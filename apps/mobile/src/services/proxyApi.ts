import { assertValidSolanaBase58 } from "@x402shield/shared";
import type {
  DemoScenarioId,
  DemoSimulateResponse,
  ProxyHealthResponse,
  ProxyNewSessionResponse,
} from "@x402shield/shared";

function normalizeProxyBaseUrl(proxyUrl: string): string {
  const trimmed = proxyUrl.trim().replace(/\/+$/, "");
  if (!trimmed) {
    throw new Error("Proxy URL is required");
  }
  return trimmed;
}

export async function requestNewProxySession(
  proxyUrl: string
): Promise<ProxyNewSessionResponse> {
  const baseUrl = normalizeProxyBaseUrl(proxyUrl);
  const res = await fetch(`${baseUrl}/proxy/session/new`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });

  if (!res.ok) {
    throw new Error(`Proxy returned HTTP ${res.status}`);
  }

  const data = (await res.json()) as Partial<ProxyNewSessionResponse>;
  if (!data.sessionPubkey) {
    throw new Error("Proxy response missing sessionPubkey");
  }
  assertValidSolanaBase58(data.sessionPubkey, "sessionPubkey");
  return { sessionPubkey: data.sessionPubkey };
}

export async function triggerDemoSimulation(
  proxyUrl: string,
  scenario: DemoScenarioId,
  vaultPda?: string
): Promise<DemoSimulateResponse> {
  const baseUrl = normalizeProxyBaseUrl(proxyUrl);
  const res = await fetch(`${baseUrl}/demo/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenario, vaultPda }),
  });

  const data = (await res.json().catch(() => null)) as DemoSimulateResponse | null;
  if (!res.ok && !data) {
    throw new Error(`Proxy returned HTTP ${res.status}`);
  }
  if (!data) {
    throw new Error("Invalid response from proxy simulator");
  }
  return data;
}

export async function fetchProxyHealth(proxyUrl: string): Promise<ProxyHealthResponse> {
  const baseUrl = normalizeProxyBaseUrl(proxyUrl);
  const res = await fetch(`${baseUrl}/proxy/health`, { method: "GET" });
  if (!res.ok) {
    throw new Error(`Proxy health check failed (${res.status})`);
  }
  return (await res.json()) as ProxyHealthResponse;
}

export async function syncVaultWithProxy(
  proxyUrl: string,
  vaultPda: string
): Promise<void> {
  const baseUrl = normalizeProxyBaseUrl(proxyUrl);
  await fetch(`${baseUrl}/proxy/vault/sync`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ vaultPda }),
  });
}
