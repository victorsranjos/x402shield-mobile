import {
  MAX_ALLOWLIST_SLOTS,
  QUICK_ADD_MERCHANTS_BY_PUBKEY,
  formatAtomicUsdc,
  isValidSolanaBase58,
  parseUsdcToAtomic,
} from "@x402shield/shared";
import type { MerchantLabelRow, PolicyVaultAccount } from "@x402shield/shared";
import type {
  DraftAllowlistItem,
  DraftPolicyState,
  PolicyBaseline,
  PolicyPresetDefinition,
  PolicyPresetId,
} from "../types/app";

export const POLICY_PRESETS: readonly PolicyPresetDefinition[] = [
  {
    id: "strict",
    label: "Strict",
    perTxCapAtomic: 250_000n, // $0.25
    hourlyCapAtomic: 2_000_000n, // $2.00
    summary: "$0.25 / req · $2.00 / hr",
  },
  {
    id: "balanced",
    label: "Balanced",
    perTxCapAtomic: 500_000n, // $0.50
    hourlyCapAtomic: 5_000_000n, // $5.00
    summary: "$0.50 / req · $5.00 / hr",
  },
  {
    id: "power",
    label: "Power Agent",
    perTxCapAtomic: 2_000_000n, // $2.00
    hourlyCapAtomic: 25_000_000n, // $25.00
    summary: "$2.00 / req · $25.00 / hr",
  },
] as const;

export function detectMatchingPreset(
  perTxCapAtomic: bigint | null,
  hourlyCapAtomic: bigint | null
): PolicyPresetId {
  if (perTxCapAtomic === null || hourlyCapAtomic === null) {
    return "custom";
  }
  const match = POLICY_PRESETS.find(
    (p) => p.perTxCapAtomic === perTxCapAtomic && p.hourlyCapAtomic === hourlyCapAtomic
  );
  return match ? match.id : "custom";
}

export function tryParseUsdcInput(input: string): bigint | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }
  try {
    return parseUsdcToAtomic(trimmed);
  } catch {
    return null;
  }
}

export function buildPolicyBaseline(
  vault: PolicyVaultAccount,
  merchantLabels: MerchantLabelRow[]
): PolicyBaseline {
  const labelMap = new Map(merchantLabels.map((m) => [m.pay_to_pubkey, m.domain_label]));
  const activeCount = Math.min(vault.allowlistLen, vault.allowlist.length);
  const allowlist: PolicyBaseline["allowlist"] = [];

  for (let i = 0; i < activeCount; i += 1) {
    const entry = vault.allowlist[i];
    if (!entry) continue;
    const payTo = entry.payTo.toBase58();
    if (payTo === "11111111111111111111111111111111") continue;
    const quick = QUICK_ADD_MERCHANTS_BY_PUBKEY[payTo];
    allowlist.push({
      payToPubkey: payTo,
      domainLabel: labelMap.get(payTo) ?? quick?.domainLabel ?? "Custom Service",
      isEnabled: entry.isEnabled,
    });
  }

  return {
    perTxCapAtomic: vault.perTxCap,
    hourlyCapAtomic: vault.hourlyCap,
    allowlist,
  };
}

export function createDraftFromBaseline(baseline: PolicyBaseline): DraftPolicyState {
  return {
    perTxCapInput: formatAtomicUsdc(baseline.perTxCapAtomic, {
      includeSymbol: false,
      minDecimals: 2,
      maxDecimals: 6,
    }),
    hourlyCapInput: formatAtomicUsdc(baseline.hourlyCapAtomic, {
      includeSymbol: false,
      minDecimals: 2,
      maxDecimals: 6,
    }),
    perTxCapAtomic: baseline.perTxCapAtomic,
    hourlyCapAtomic: baseline.hourlyCapAtomic,
    allowlist: baseline.allowlist.map((entry) => ({
      payToPubkey: entry.payToPubkey,
      domainLabel: entry.domainLabel,
      isEnabled: entry.isEnabled,
      isQuickAdd: Boolean(QUICK_ADD_MERCHANTS_BY_PUBKEY[entry.payToPubkey]),
      status: "committed",
    })),
  };
}

export function getEffectiveAllowlist(draft: DraftPolicyState): DraftAllowlistItem[] {
  return draft.allowlist.filter((item) => item.status !== "pending_remove");
}

export function validateDraftPolicy(draft: DraftPolicyState): string[] {
  const errors: string[] = [];

  if (draft.perTxCapAtomic === null || draft.perTxCapAtomic <= 0n) {
    errors.push("Per-request cap must be greater than $0.00");
  }
  if (draft.hourlyCapAtomic === null || draft.hourlyCapAtomic <= 0n) {
    errors.push("Rolling 1-hour cap must be greater than $0.00");
  }
  if (
    draft.perTxCapAtomic !== null &&
    draft.hourlyCapAtomic !== null &&
    draft.perTxCapAtomic > 0n &&
    draft.hourlyCapAtomic < draft.perTxCapAtomic
  ) {
    errors.push("Rolling 1-hour cap must be >= per-request cap");
  }

  const effective = getEffectiveAllowlist(draft);
  if (effective.length > MAX_ALLOWLIST_SLOTS) {
    errors.push(`Allowlist supports at most ${MAX_ALLOWLIST_SLOTS} services on-chain`);
  }

  const seen = new Set<string>();
  for (const item of effective) {
    if (!isValidSolanaBase58(item.payToPubkey)) {
      errors.push("Must be a valid Solana Base58 address");
      break;
    }
    if (seen.has(item.payToPubkey)) {
      errors.push(`Duplicate allowlist pubkey: ${item.payToPubkey}`);
      break;
    }
    seen.add(item.payToPubkey);
  }

  return errors;
}

export function hasUnsavedPolicyChanges(
  draft: DraftPolicyState,
  baseline: PolicyBaseline | null
): boolean {
  if (!baseline) {
    return false;
  }
  if (draft.perTxCapAtomic !== baseline.perTxCapAtomic) {
    return true;
  }
  if (draft.hourlyCapAtomic !== baseline.hourlyCapAtomic) {
    return true;
  }

  const effective = getEffectiveAllowlist(draft);
  if (effective.length !== baseline.allowlist.length) {
    return true;
  }

  for (let i = 0; i < effective.length; i += 1) {
    const d = effective[i];
    const b = baseline.allowlist[i];
    if (!d || !b) return true;
    if (d.payToPubkey !== b.payToPubkey || d.isEnabled !== b.isEnabled) {
      return true;
    }
  }
  return false;
}

export function validateCustomMerchantInput(
  label: string,
  pubkey: string,
  existingEffective: DraftAllowlistItem[]
): string | null {
  const trimmedLabel = label.trim();
  const trimmedPubkey = pubkey.trim();

  if (trimmedLabel.length === 0) {
    return "Service label is required";
  }
  if (trimmedPubkey.length === 0) {
    return "Solana Base58 payTo address is required";
  }
  if (/^0x/i.test(trimmedPubkey) || !isValidSolanaBase58(trimmedPubkey)) {
    return "Must be a valid Solana Base58 address";
  }
  if (existingEffective.some((item) => item.payToPubkey === trimmedPubkey)) {
    return "This payTo pubkey is already in your allowlist";
  }
  if (existingEffective.length >= MAX_ALLOWLIST_SLOTS) {
    return `Maximum ${MAX_ALLOWLIST_SLOTS} allowlist slots reached`;
  }
  return null;
}
