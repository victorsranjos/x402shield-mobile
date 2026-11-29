import type {
  EscalationRow,
  HoldWindowSec,
  MerchantLabelRow,
  PaymentEventRow,
  PolicyVaultAccount,
  SessionKeyAccount,
  SessionKillSource,
  VaultRow,
} from "@x402shield/shared";

export type PolicyPresetId = "strict" | "balanced" | "power" | "custom";

export interface PolicyPresetDefinition {
  id: Exclude<PolicyPresetId, "custom">;
  label: string;
  perTxCapAtomic: bigint;
  hourlyCapAtomic: bigint;
  summary: string;
}

export interface DraftAllowlistItem {
  payToPubkey: string;
  domainLabel: string;
  isEnabled: boolean;
  isQuickAdd: boolean;
  status: "committed" | "pending_add" | "pending_remove";
}

export interface DraftPolicyState {
  perTxCapInput: string;
  hourlyCapInput: string;
  perTxCapAtomic: bigint | null;
  hourlyCapAtomic: bigint | null;
  allowlist: DraftAllowlistItem[];
}

export interface PolicyBaseline {
  perTxCapAtomic: bigint;
  hourlyCapAtomic: bigint;
  allowlist: Array<{
    payToPubkey: string;
    domainLabel: string;
    isEnabled: boolean;
  }>;
}

export interface RevokedProofData {
  sessionPda: string;
  revokedSessionPubkey: string;
  killTxSignature: string;
  sweptDustAtomic: bigint;
  protectedTreasuryAtomic: bigint;
  killSource: SessionKillSource;
  killedAtIso: string;
  logs: string[];
}

export type DetailSheetItem =
  | { kind: "payment_event"; row: PaymentEventRow }
  | { kind: "past_escalation"; row: EscalationRow };

export type AuthStatus = "restoring" | "disconnected" | "connected";

export interface AuthState {
  status: AuthStatus;
  ownerPubkey: string | null;
  authToken: string | null;
  mwaError: string | null;
}

export interface OnChainVaultState {
  loading: boolean;
  error: string | null;
  exists: boolean | null;
  vaultPda: string | null;
  policyVault: PolicyVaultAccount | null;
  treasuryUsdcAtomic: bigint;
  walletUsdcAtomic: bigint;
  walletSolLamports: bigint;
  activeSession: SessionKeyAccount | null;
  activeSessionPda: string | null;
  agentUsdcAtomic: bigint;
  agentSolLamports: bigint;
  lastRevokedProof: RevokedProofData | null;
}

export type RealtimeStatus = "idle" | "connecting" | "subscribed" | "degraded";

export interface BridgeState {
  vaultConfig: VaultRow | null;
  merchantLabels: MerchantLabelRow[];
  paymentEvents: PaymentEventRow[];
  pendingEscalations: EscalationRow[];
  pastEscalations: EscalationRow[];
  realtimeStatus: RealtimeStatus;
  rpcHealthy: boolean;
  holdWindowSec: HoldWindowSec;
}

export interface UiPreferencesState {
  developerMode: boolean;
  redTeamMode: boolean;
  proxyUrl: string;
  tourDismissed: boolean;
}

export type MainTabParamList = {
  Vault: undefined;
  Alerts: undefined;
  Policy: undefined;
};
