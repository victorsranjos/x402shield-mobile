import assert from "node:assert/strict";
import test from "node:test";
import {
  BLIND_MODE_MAX_UNLOGGED_STREAK,
  CURATED_QUICK_ADD_MERCHANTS,
  DEFAULT_SESSION_TTL_SEC,
  DEVNET_CAIP2_NETWORK,
  DEVNET_USDC_MINT,
  HOLD_WINDOW_OPTIONS,
  MAX_ALLOWLIST_SLOTS,
  MAX_PROXY_HOLD_SEC,
  ONCHAIN_ESCALATION_TTL_SEC,
  USDC_DECIMALS,
  codeToV12Exploit,
  getVaultOpsChannelName,
  v12ExploitToCode,
  ESCALATION_REQUEST_ACCOUNT_SIZE,
  POLICY_VAULT_ACCOUNT_SIZE,
  POLICY_VIOLATION_ERRORS,
  SESSION_KEY_ACCOUNT_SIZE,
  X402SHIELD_VAULT_EVENTS,
  X402SHIELD_VAULT_IDL,
  X402SHIELD_VAULT_INSTRUCTIONS,
} from "../src/index.js";

test("locked Devnet constants and curated Quick-Add directory match spec", () => {
  assert.equal(DEVNET_CAIP2_NETWORK, "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1");
  assert.equal(DEVNET_USDC_MINT, "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
  assert.equal(USDC_DECIMALS, 6);
  assert.deepEqual(HOLD_WINDOW_OPTIONS, [45, 90, 120]);
  assert.equal(MAX_PROXY_HOLD_SEC, 180);
  assert.equal(ONCHAIN_ESCALATION_TTL_SEC, 195);
  assert.equal(DEFAULT_SESSION_TTL_SEC, 86400);
  assert.equal(MAX_ALLOWLIST_SLOTS, 8);
  assert.equal(BLIND_MODE_MAX_UNLOGGED_STREAK, 3);

  assert.deepEqual(
    CURATED_QUICK_ADD_MERCHANTS.map((m) => m.name),
    [
      "Firecrawl Devnet",
      "Pyth Price Feeds",
      "Birdeye Analytics",
      "Switchboard Oracles",
    ]
  );
  const uniquePubkeys = new Set(CURATED_QUICK_ADD_MERCHANTS.map((m) => m.payToPubkey));
  assert.equal(uniquePubkeys.size, 4);
});

test("x402 V12 mappings, Supabase channel naming, and placeholder Anchor IDL match sec-07..sec-14", () => {
  assert.equal(v12ExploitToCode("none"), 0);
  assert.equal(v12ExploitToCode("siwx_origin_mismatch"), 1);
  assert.equal(v12ExploitToCode("approve_checked_spoof"), 2);
  assert.equal(codeToV12Exploit(0), "none");
  assert.equal(codeToV12Exploit(1), "siwx_origin_mismatch");
  assert.equal(codeToV12Exploit(2), "approve_checked_spoof");
  assert.throws(() => codeToV12Exploit(9), /Invalid on-chain v12_exploit/);

  assert.equal(getVaultOpsChannelName("Vault111"), "vault-ops-Vault111");

  assert.equal(POLICY_VAULT_ACCOUNT_SIZE, 442);
  assert.equal(SESSION_KEY_ACCOUNT_SIZE, 155);
  assert.equal(ESCALATION_REQUEST_ACCOUNT_SIZE, 140);
  assert.equal(
    X402SHIELD_VAULT_IDL.address,
    "8nfon4oqQ1EfKV8oGqTfyHRvQuuMQEBB6XdoDjoaoL1p"
  );
  assert.equal(X402SHIELD_VAULT_INSTRUCTIONS.length, 10);
  assert.equal(X402SHIELD_VAULT_EVENTS.length, 10);
  assert.equal(X402SHIELD_VAULT_IDL.instructions.length, 10);
  assert.equal(X402SHIELD_VAULT_IDL.events.length, 10);
  assert.equal(X402SHIELD_VAULT_IDL.accounts.length, 3);
  assert.equal(POLICY_VIOLATION_ERRORS.length, 21);
  assert.equal(POLICY_VIOLATION_ERRORS[0].code, 6000);
  assert.equal(POLICY_VIOLATION_ERRORS[20].code, 6020);
  for (const ix of X402SHIELD_VAULT_IDL.instructions) {
    assert.equal(ix.discriminator.length, 8);
  }
  for (const ev of X402SHIELD_VAULT_IDL.events) {
    assert.equal(ev.discriminator.length, 8);
  }
});
