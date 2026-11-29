import { DEFAULT_VAULT_PROGRAM_ID } from "@x402shield/shared";

export const APP_CONFIG = {
  solanaRpcUrl:
    process.env.EXPO_PUBLIC_SOLANA_RPC_URL || "https://api.devnet.solana.com",
  solanaWsUrl:
    process.env.EXPO_PUBLIC_SOLANA_WS_URL || "wss://api.devnet.solana.com",
  vaultProgramId:
    process.env.EXPO_PUBLIC_VAULT_PROGRAM_ID || DEFAULT_VAULT_PROGRAM_ID,
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL || "",
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "",
  defaultProxyUrl: process.env.EXPO_PUBLIC_PROXY_URL || "http://10.0.2.2:8787",
} as const;
