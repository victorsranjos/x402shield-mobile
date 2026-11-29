import net from "node:net";

const ALLOWED_DEMO_PORTS = new Set([4001, 4002, 4003]);

const BLOCKED_HOSTNAMES = new Set([
  "metadata.google.internal",
  "metadata.goog",
  "169.254.169.254",
  "100.100.100.200",
]);

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts as [number, number, number, number];
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (normalized === "::" || normalized === "::1") return true;
  if (normalized.startsWith("fe80:")) return true; // link-local
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // ULA fc00::/7
  if (normalized.startsWith("::ffff:")) {
    const v4 = normalized.slice(7);
    if (net.isIPv4(v4)) {
      return isPrivateOrReservedIpv4(v4);
    }
  }
  return false;
}

export interface UrlValidationOptions {
  /** Extra localhost/127.0.0.1 ports permitted in integration test harnesses. */
  extraAllowedDemoPorts?: number[];
}

export type UrlValidationResult =
  | { ok: true; url: URL }
  | { ok: false; reason: string };

/**
 * SSRF & URL Safety Guard (sec-04, BUILD_HANDOFF_ADDENDUM 6.3):
 * - Permits `https://` public URLs (blocking private/metadata/loopback IPs).
 * - Permits `http://localhost` and `http://127.0.0.1` strictly on demo ports (4001, 4002, 4003).
 * - Rejects `file://`, metadata IPs, RFC1918, `::1`, `fc00::/7`, and non-demo private hosts.
 */
export function validateTargetUrl(
  rawUrl: string,
  options: UrlValidationOptions = {}
): UrlValidationResult {
  if (typeof rawUrl !== "string" || rawUrl.trim().length === 0) {
    return { ok: false, reason: "targetUrl must be a non-empty string" };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: "targetUrl is not a valid URL" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      reason: `Unsupported URL protocol "${parsed.protocol}"; only http and https are allowed`,
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  const bareHost = hostname.replace(/^\[|\]$/g, "");
  const effectivePort =
    parsed.port !== ""
      ? Number(parsed.port)
      : parsed.protocol === "https:"
        ? 443
        : 80;

  const allowedPorts = new Set(ALLOWED_DEMO_PORTS);
  for (const extra of options.extraAllowedDemoPorts ?? []) {
    allowedPorts.add(extra);
  }

  // Permit local demo target servers strictly on allowed demo ports over HTTP
  const isLocalDemoHost = bareHost === "localhost" || bareHost === "127.0.0.1";
  if (isLocalDemoHost) {
    if (parsed.protocol === "http:" && allowedPorts.has(effectivePort)) {
      return { ok: true, url: parsed };
    }
    return {
      ok: false,
      reason: `Localhost access is restricted to demo ports (4001, 4002, 4003); got ${parsed.protocol}//${bareHost}:${effectivePort}`,
    };
  }

  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      reason: "Plaintext HTTP is only permitted for local demo targets (:4001/:4002/:4003); external URLs must use https://",
    };
  }

  if (
    BLOCKED_HOSTNAMES.has(bareHost) ||
    bareHost.endsWith(".local") ||
    bareHost.endsWith(".internal") ||
    bareHost.endsWith(".localhost")
  ) {
    return { ok: false, reason: `Blocked internal/metadata hostname: ${bareHost}` };
  }

  const ipType = net.isIP(bareHost);
  if (ipType === 4 && isPrivateOrReservedIpv4(bareHost)) {
    return { ok: false, reason: `Blocked private/reserved IPv4 address: ${bareHost}` };
  }
  if (ipType === 6 && isPrivateOrReservedIpv6(bareHost)) {
    return { ok: false, reason: `Blocked private/reserved IPv6 address: ${bareHost}` };
  }

  return { ok: true, url: parsed };
}
