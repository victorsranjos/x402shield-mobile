import {
  AGENT_REFERRER_URL_MAX_LENGTH,
  AGENT_TASK_MAX_LENGTH,
  formatAtomicDelta,
  formatAtomicUsdc,
  parseAtomicBigInt,
  parseUsdcToAtomic,
} from "@x402shield/shared";
import type { V12ExploitType } from "@x402shield/shared";

const LAMPORTS_PER_SOL = 1_000_000_000n;
const MIN_SOL_ATOMIC_FOR_FEES = 10_000_000n; // 0.01 SOL

export { formatAtomicDelta, formatAtomicUsdc, parseAtomicBigInt, parseUsdcToAtomic };

/**
 * Converts lamports (9 decimals) to a SOL string with at least 2 decimal places
 * using pure bigint math (zero floating-point drift).
 */
export function formatLamportsToSol(lamports: bigint, decimals = 2): string {
  const neg = lamports < 0n ? "-" : "";
  const abs = lamports < 0n ? -lamports : lamports;
  const whole = abs / LAMPORTS_PER_SOL;
  const rem = abs % LAMPORTS_PER_SOL;
  const fracFull = rem.toString().padStart(9, "0");
  const frac = fracFull.slice(0, decimals);
  return decimals > 0 ? `${neg}${whole.toString()}.${frac}` : `${neg}${whole.toString()}`;
}

export function hasMinimumSolForFees(lamports: bigint): boolean {
  return lamports >= MIN_SOL_ATOMIC_FOR_FEES;
}

/**
 * Formats seconds remaining into zero-padded MM:SS for tabular-nums timers.
 */
export function formatCountdownMmSs(remainingSeconds: number): string {
  const clamped = Math.max(0, Math.floor(remainingSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

/**
 * Computes remaining whole seconds against an ISO timestamp deadline using wall-clock diff.
 */
export function computeRemainingSeconds(expiresAtIso: string, nowMs: number = Date.now()): number {
  const deadlineMs = Date.parse(expiresAtIso);
  if (Number.isNaN(deadlineMs)) {
    return 0;
  }
  const diffMs = deadlineMs - nowMs;
  if (diffMs <= 0) {
    return 0;
  }
  return Math.ceil(diffMs / 1000);
}

/**
 * Sanitizes untrusted agent runtime metadata strictly for display inside UntrustedContextBox.
 */
export function sanitizeUntrustedText(
  value: string | null | undefined,
  maxLength: number = AGENT_TASK_MAX_LENGTH
): string | null {
  if (!value) {
    return null;
  }
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, " ").trim();
  if (cleaned.length === 0) {
    return null;
  }
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1)}…` : cleaned;
}

export function sanitizeAgentContext(
  task: string | null | undefined,
  referrerUrl: string | null | undefined
): { task: string | null; referrerUrl: string | null } {
  return {
    task: sanitizeUntrustedText(task, AGENT_TASK_MAX_LENGTH),
    referrerUrl: sanitizeUntrustedText(referrerUrl, AGENT_REFERRER_URL_MAX_LENGTH),
  };
}

export function extractDomainFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.host || rawUrl;
  } catch {
    return rawUrl;
  }
}

export function formatRelativeTimestamp(isoString: string, nowMs: number = Date.now()): string {
  const ts = Date.parse(isoString);
  if (Number.isNaN(ts)) {
    return isoString;
  }
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) {
    return `${diffSec}s ago`;
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `${diffMin}m ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return `${diffHr}h ago`;
  }
  return new Date(ts).toISOString().slice(0, 10);
}

export function getProtocolThreatCode(
  v12Exploit: V12ExploitType,
  simErrorCode: string
): string {
  if (v12Exploit === "approve_checked_spoof") {
    return "V12::ApproveCheckedSpoof";
  }
  if (v12Exploit === "siwx_origin_mismatch") {
    return "V12::SiwxOriginMismatch";
  }
  if (simErrorCode.includes("::")) {
    return simErrorCode;
  }
  return `PolicyViolation::${simErrorCode}`;
}

export function buildPlainEnglishThreatSummary(params: {
  v12Exploit: V12ExploitType;
  amountAtomic: bigint | string;
  perTxCapAtomic?: bigint;
  originUrl: string;
  isAllowlisted: boolean;
  simErrorCode: string;
}): string {
  if (params.v12Exploit !== "none") {
    return "Protocol exploit detected (ApproveChecked spoof / SIWx origin mismatch). Override is locked for your safety.";
  }
  const requestedFormatted = formatAtomicUsdc(params.amountAtomic);
  const host = extractDomainFromUrl(params.originUrl);

  if (
    params.simErrorCode.includes("ExceedsPerTxCap") &&
    params.perTxCapAtomic !== undefined
  ) {
    const capFormatted = formatAtomicUsdc(params.perTxCapAtomic);
    return `Requested ${requestedFormatted} USDC — exceeds your ${capFormatted} per-request limit (${host}).`;
  }
  if (params.simErrorCode.includes("ExceedsHourlyCap")) {
    return `Requested ${requestedFormatted} USDC — exceeds your rolling 1-hour spending limit (${host}).`;
  }
  if (!params.isAllowlisted || params.simErrorCode.includes("MerchantNotAllowlisted")) {
    return `Requested ${requestedFormatted} USDC for unrecognized service ${host} (not in Trusted Services).`;
  }
  if (params.simErrorCode.includes("MerchantPaused")) {
    return `Requested ${requestedFormatted} USDC for paused service ${host}.`;
  }
  return `Requested ${requestedFormatted} USDC from ${host} — requires biometric review.`;
}
