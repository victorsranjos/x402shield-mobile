export const DEVNET_CAIP2_NETWORK = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1" as const;
export const DEVNET_USDC_MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU" as const;
export const USDC_DECIMALS = 6 as const;

export const HOLD_WINDOW_OPTIONS = [45, 90, 120] as const;
export type HoldWindowSec = (typeof HOLD_WINDOW_OPTIONS)[number];
export const DEFAULT_HOLD_WINDOW_SEC: HoldWindowSec = 90;

export const MAX_PROXY_HOLD_SEC = 180 as const;
export const ONCHAIN_ESCALATION_TTL_SEC = 195 as const;
export const DEFAULT_SESSION_TTL_SEC = 86400 as const;
export const MAX_ALLOWLIST_SLOTS = 8 as const;
export const BLIND_MODE_MAX_UNLOGGED_STREAK = 3 as const;

export const DEFAULT_PER_TX_CAP_ATOMIC = 500_000n;
export const DEFAULT_HOURLY_CAP_ATOMIC = 5_000_000n;
export const ROLLING_WINDOW_SECONDS = 3600 as const;

export const AGENT_TASK_MAX_LENGTH = 240 as const;
export const AGENT_REFERRER_URL_MAX_LENGTH = 512 as const;

export const DEFAULT_FACILITATOR_LABEL = "@x402/svm · Devnet" as const;

export const SPL_TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as const;
export const ASSOCIATED_TOKEN_PROGRAM_ID = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL" as const;
export const SPL_TOKEN_TRANSFER_CHECKED_DISCRIMINATOR = 12 as const;
export const SPL_TOKEN_APPROVE_CHECKED_DISCRIMINATOR = 13 as const;

/**
 * Anchor Policy Engine program ID on Solana Devnet (synced from programs/x402shield_vault).
 * Overridable via VAULT_PROGRAM_ID env.
 */
export const DEFAULT_VAULT_PROGRAM_ID = "8nfon4oqQ1EfKV8oGqTfyHRvQuuMQEBB6XdoDjoaoL1p" as const;

export const SOLSCAN_BASE_URL = "https://solscan.io" as const;
export const SOLSCAN_DEVNET_CLUSTER_QUERY = "?cluster=devnet" as const;

export interface QuickAddMerchantEntry {
  readonly id: string;
  readonly name: string;
  readonly domainLabel: string;
  readonly payToPubkey: string;
  readonly description: string;
  readonly isQuickAdd: true;
}

export const CURATED_QUICK_ADD_MERCHANTS: readonly QuickAddMerchantEntry[] = [
  {
    id: "firecrawl-devnet",
    name: "Firecrawl Devnet",
    domainLabel: "firecrawl-devnet.x402",
    payToPubkey: "CK2dZZgmyZ1sTp7LPCDu7jDitLpwPrNEqNtUstHhS89n",
    description: "x402 web scraping & markdown extraction endpoint",
    isQuickAdd: true,
  },
  {
    id: "pyth-price-feeds",
    name: "Pyth Price Feeds",
    domainLabel: "pyth-feeds.x402",
    payToPubkey: "8ZbuPckNETB9qVxE9UARgqZHHcvQdgc2AXDoGioELYE2",
    description: "Real-time Solana Devnet oracle price feed API",
    isQuickAdd: true,
  },
  {
    id: "birdeye-analytics",
    name: "Birdeye Analytics",
    domainLabel: "birdeye-analytics.x402",
    payToPubkey: "6NZk6W4cunJbNwiHd5fmWpjfNgUy5ZreQbtF37tXKt1X",
    description: "Solana token liquidity & market analytics API",
    isQuickAdd: true,
  },
  {
    id: "switchboard-oracles",
    name: "Switchboard Oracles",
    domainLabel: "switchboard-oracles.x402",
    payToPubkey: "8kSCnoaoUucGbSaSUkoRYJukUyFUMnubSAsQjck9BkyB",
    description: "Verifiable oracle & randomness feed API",
    isQuickAdd: true,
  },
] as const;

export const QUICK_ADD_MERCHANTS_BY_PUBKEY: Readonly<Record<string, QuickAddMerchantEntry>> =
  Object.freeze(
    Object.fromEntries(
      CURATED_QUICK_ADD_MERCHANTS.map((entry) => [entry.payToPubkey, entry])
    )
  );
