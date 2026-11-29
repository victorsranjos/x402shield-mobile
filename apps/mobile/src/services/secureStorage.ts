import * as SecureStore from "expo-secure-store";
import { APP_CONFIG } from "./config";

const KEYS = {
  authToken: "x402shield_mwa_auth_token",
  ownerPubkey: "x402shield_mwa_owner_pubkey",
  proxyUrl: "x402shield_proxy_url",
  tourDismissed: "x402shield_tour_dismissed",
} as const;

export interface PersistedMwaSession {
  authToken: string;
  ownerPubkey: string;
}

export async function loadPersistedMwaSession(): Promise<PersistedMwaSession | null> {
  try {
    const [authToken, ownerPubkey] = await Promise.all([
      SecureStore.getItemAsync(KEYS.authToken),
      SecureStore.getItemAsync(KEYS.ownerPubkey),
    ]);
    if (authToken && ownerPubkey) {
      return { authToken, ownerPubkey };
    }
    return null;
  } catch {
    return null;
  }
}

export async function savePersistedMwaSession(
  session: PersistedMwaSession
): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(KEYS.authToken, session.authToken),
    SecureStore.setItemAsync(KEYS.ownerPubkey, session.ownerPubkey),
  ]);
}

export async function clearPersistedMwaSession(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(KEYS.authToken),
    SecureStore.deleteItemAsync(KEYS.ownerPubkey),
  ]);
}

export async function loadSavedProxyUrl(): Promise<string> {
  try {
    const saved = await SecureStore.getItemAsync(KEYS.proxyUrl);
    return saved && saved.trim().length > 0 ? saved : APP_CONFIG.defaultProxyUrl;
  } catch {
    return APP_CONFIG.defaultProxyUrl;
  }
}

export async function saveProxyUrl(url: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(KEYS.proxyUrl, url);
  } catch {
    // Non-fatal local preference write failure
  }
}

export async function loadTourDismissed(): Promise<boolean> {
  try {
    const val = await SecureStore.getItemAsync(KEYS.tourDismissed);
    return val === "true";
  } catch {
    return false;
  }
}

export async function saveTourDismissed(dismissed: boolean): Promise<void> {
  try {
    await SecureStore.setItemAsync(KEYS.tourDismissed, dismissed ? "true" : "false");
  } catch {
    // Non-fatal
  }
}
