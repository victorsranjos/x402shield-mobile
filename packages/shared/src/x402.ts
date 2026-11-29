import { DEVNET_CAIP2_NETWORK, DEVNET_USDC_MINT } from "./constants.js";

export const X402_HEADERS = {
  PAYMENT_REQUIRED: "payment-required",
  PAYMENT_SIGNATURE: "payment-signature",
  PAYMENT_RESPONSE: "payment-response",
  SIGN_IN_WITH_X: "sign-in-with-x",
  AGENT_TASK: "x-agent-task",
  AGENT_REFERRER: "x-agent-referrer",
} as const;

export type V12ExploitType =
  | "none"
  | "siwx_origin_mismatch"
  | "approve_checked_spoof";

export type V12ExploitCode = 0 | 1 | 2;

export type EscalationReasonCode = 0 | 1 | 2 | 3 | 4;

export const V12_EXPLOIT_CODE_MAP: Record<V12ExploitType, V12ExploitCode> = {
  none: 0,
  siwx_origin_mismatch: 1,
  approve_checked_spoof: 2,
};

export const CODE_TO_V12_EXPLOIT_MAP: Record<V12ExploitCode, V12ExploitType> = {
  0: "none",
  1: "siwx_origin_mismatch",
  2: "approve_checked_spoof",
};

export const ESCALATION_REASON_LABELS: Record<EscalationReasonCode, string> = {
  0: "ExceedsPerTxCap",
  1: "ExceedsHourlyCap",
  2: "MerchantNotAllowlisted",
  3: "MerchantPaused",
  4: "V12Exploit",
};

export function v12ExploitToCode(exploit: V12ExploitType): V12ExploitCode {
  return V12_EXPLOIT_CODE_MAP[exploit];
}

export function codeToV12Exploit(code: number): V12ExploitType {
  if (code === 0 || code === 1 || code === 2) {
    return CODE_TO_V12_EXPLOIT_MAP[code];
  }
  throw new RangeError(`Invalid on-chain v12_exploit code: ${code}`);
}

export type ProxyErrorCode =
  | "POLICY_DENIED"
  | "SESSION_KILLED"
  | "SESSION_PAUSED"
  | "V12_EXPLOIT_BLOCKED"
  | "ESCALATION_TIMEOUT"
  | "AUDIT_UNAVAILABLE";

export type DemoScenarioId =
  | "firecrawl_fast_path"
  | "prompt_injection_attack"
  | "v12_approve_checked_spoof"
  | "mid_drip_dust_stall"
  | "clean_override_85c";

export interface PaymentRequiredResource {
  url: string;
  description: string;
  mimeType?: string;
}

export interface SiwxExtension {
  domain: string;
  uri: string;
  statement?: string;
  version?: string;
  chainId?: string;
  nonce?: string;
  issuedAt?: string;
  expirationTime?: string;
}

export interface PaymentRequiredExtensions {
  siwx?: SiwxExtension;
  x402shieldDemoSpoof?: "approve_checked";
  [key: string]: unknown;
}

export interface PaymentRequiredAccept {
  scheme: "exact";
  network: typeof DEVNET_CAIP2_NETWORK | string;
  amount: string;
  asset: typeof DEVNET_USDC_MINT | string;
  payTo: string;
  maxTimeoutSeconds: number;
  extra: {
    feePayer: string;
    [key: string]: unknown;
  };
}

export interface PaymentRequiredPayload {
  x402Version: 2;
  error: string;
  resource: PaymentRequiredResource;
  accepts: PaymentRequiredAccept[];
  extensions?: PaymentRequiredExtensions;
}

export interface PaymentSignaturePayload {
  x402Version: 2;
  resource: PaymentRequiredResource;
  accepted: PaymentRequiredAccept;
  payload: {
    transaction: string;
  };
}

export interface PaymentResponsePayload {
  success: boolean;
  transaction: string;
  network: string;
  payer: string;
  errorReason: string | null;
}

export interface SignInWithXHeader {
  domain: string;
  uri: string;
  address?: string;
  statement?: string;
  version?: string;
  chainId?: string;
  nonce?: string;
  issuedAt?: string;
  signature?: string;
}

export interface UntrustedAgentContext {
  task: string;
  referrerUrl?: string;
}

export interface ProxyFetchRequest {
  targetUrl: string;
  method?: "GET" | "POST";
  body?: unknown;
  agentContext?: UntrustedAgentContext;
}

export interface ProxyPaymentReceipt {
  amountAtomic: string;
  txSignature: string;
  vaultRemainingAtomic: string;
}

export interface ProxyFetchSuccessResponse {
  ok: true;
  status: 200;
  data: unknown;
  payment?: ProxyPaymentReceipt;
}

export interface ProxyFetchErrorResponse {
  ok: false;
  errorCode: ProxyErrorCode;
  message: string;
  escalationId?: string;
}

export type ProxyFetchResponse =
  | ProxyFetchSuccessResponse
  | ProxyFetchErrorResponse;

export interface ProxyNewSessionResponse {
  sessionPubkey: string;
}

export interface ProxyHealthResponse {
  status: "ok";
  activeSessionPubkey: string | null;
  vaultPda: string;
  supabaseConnected: boolean;
  unloggedStreakCount: number;
}

export interface DemoSimulateRequest {
  scenario: DemoScenarioId;
  vaultPda?: string;
}

export interface DemoSimulateResponse {
  ok: boolean;
  scenario: DemoScenarioId;
  proxyStatus: number;
  result: ProxyFetchResponse;
}

export interface ProxyEscalationDenyRequest {
  vaultPda: string;
}

export interface ProxyVaultSyncRequest {
  vaultPda: string;
}
