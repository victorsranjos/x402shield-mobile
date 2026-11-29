import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Keypair, PublicKey } from "@solana/web3.js";
import {
  DEFAULT_VAULT_PROGRAM_ID,
  MAX_ALLOWLIST_SLOTS,
  POLICY_VIOLATION_ERRORS,
  X402SHIELD_VAULT_EVENTS,
  X402SHIELD_VAULT_IDL,
  X402SHIELD_VAULT_INSTRUCTIONS,
  X402SHIELD_VAULT_PROGRAM_ID,
  assertValidSolanaBase58,
  codeToV12Exploit,
  formatAtomicUsdc,
  isValidSolanaBase58,
  parseUsdcToAtomic,
  v12ExploitToCode,
} from "@x402shield/shared";
import {
  ESCALATION_REQUEST_ACCOUNT_SIZE,
  POLICY_VAULT_ACCOUNT_SIZE,
  SESSION_KEY_ACCOUNT_SIZE,
} from "@x402shield/shared/idl/x402shield_vault";
import {
  anchorAccountDiscriminator,
  anchorInstructionDiscriminator,
  buildDripExactInstruction,
  buildRequestEscalationInstruction,
  decodePolicyVault,
  encodePolicyVault,
} from "@x402shield/proxy";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");

interface RawIdlJson {
  address: string;
  instructions: Array<{
    name: string;
    discriminator: number[];
    accounts: Array<{ name: string; writable?: boolean; signer?: boolean }>;
    args: Array<{ name: string }>;
  }>;
  accounts: Array<{ name: string; discriminator: number[] }>;
  events: Array<{ name: string; discriminator: number[] }>;
  errors: Array<{ code: number; name: string; msg: string }>;
  types: Array<{
    name: string;
    type: { kind: string; fields?: Array<{ name: string }> };
  }>;
}

describe("Cross-Layer Contract, Discriminator & Security Invariant Audit", () => {
  const rawIdl = JSON.parse(
    readFileSync(
      resolve(REPO_ROOT, "programs/x402shield_vault/target/idl/x402shield_vault.json"),
      "utf8"
    )
  ) as RawIdlJson;

  it("matches Anchor program ID, 10 instructions, 3 accounts, 10 events, and 21 errors across IDL JSON & @x402shield/shared", () => {
    expect(rawIdl.address).toBe("8nfon4oqQ1EfKV8oGqTfyHRvQuuMQEBB6XdoDjoaoL1p");
    expect(X402SHIELD_VAULT_PROGRAM_ID).toBe(rawIdl.address);
    expect(DEFAULT_VAULT_PROGRAM_ID).toBe(rawIdl.address);
    expect(X402SHIELD_VAULT_IDL.address).toBe(rawIdl.address);

    expect(POLICY_VAULT_ACCOUNT_SIZE).toBe(442);
    expect(SESSION_KEY_ACCOUNT_SIZE).toBe(155);
    expect(ESCALATION_REQUEST_ACCOUNT_SIZE).toBe(140);

    expect(rawIdl.instructions.map((i) => i.name).sort()).toEqual(
      [...X402SHIELD_VAULT_INSTRUCTIONS].sort()
    );
    expect(rawIdl.events.map((e) => e.name).sort()).toEqual(
      [...X402SHIELD_VAULT_EVENTS].sort()
    );
    expect(rawIdl.errors.map((e) => ({ code: e.code, name: e.name }))).toEqual(
      POLICY_VIOLATION_ERRORS.map((e) => ({ code: e.code, name: e.name }))
    );
  });

  it("matches instruction & account discriminators 1:1 between Anchor IDL JSON and proxy anchorCodec", () => {
    for (const ix of rawIdl.instructions) {
      const proxyDisc = Array.from(anchorInstructionDiscriminator(ix.name));
      expect(proxyDisc, `instruction ${ix.name} discriminator mismatch`).toEqual(
        ix.discriminator
      );

      const sharedIx = X402SHIELD_VAULT_IDL.instructions.find((i) => i.name === ix.name);
      expect(sharedIx?.discriminator).toEqual(ix.discriminator);
    }

    for (const acct of rawIdl.accounts) {
      const proxyAcctDisc = Array.from(anchorAccountDiscriminator(acct.name));
      expect(proxyAcctDisc, `account ${acct.name} discriminator mismatch`).toEqual(
        acct.discriminator
      );
    }

    // Verify buildDripExactInstruction & buildRequestEscalationInstruction use exact IDL discriminators
    const dummyPk = Keypair.generate().publicKey;
    const dripIx = buildDripExactInstruction({
      programId: new PublicKey(rawIdl.address),
      sessionSigner: dummyPk,
      policyVault: dummyPk,
      sessionKey: dummyPk,
      vaultTokenAccount: dummyPk,
      agentTokenAccount: dummyPk,
      mint: dummyPk,
      amount: 10_000n,
      payTo: dummyPk,
    });
    const idlDrip = rawIdl.instructions.find((i) => i.name === "drip_exact")!;
    expect(Array.from(dripIx.data.subarray(0, 8))).toEqual(idlDrip.discriminator);
    expect(dripIx.keys.length).toBe(idlDrip.accounts.length);

    const escIx = buildRequestEscalationInstruction({
      programId: new PublicKey(rawIdl.address),
      sessionSigner: dummyPk,
      proxyFeePayer: dummyPk,
      policyVault: dummyPk,
      sessionKey: dummyPk,
      escalationRequest: dummyPk,
      amount: 850_000n,
      payTo: dummyPk,
      reasonCode: 0,
      v12Exploit: 0,
    });
    const idlEsc = rawIdl.instructions.find((i) => i.name === "request_escalation")!;
    expect(Array.from(escIx.data.subarray(0, 8))).toEqual(idlEsc.discriminator);
    expect(escIx.keys.length).toBe(idlEsc.accounts.length);
  });

  it("round-trips 442-byte PolicyVault Borsh serialization identically to Anchor state layout", () => {
    const owner = Keypair.generate().publicKey;
    const mint = Keypair.generate().publicKey;
    const vaultTokenAccount = Keypair.generate().publicKey;
    const activeSession = Keypair.generate().publicKey;
    const merchant = Keypair.generate().publicKey;

    const allowlist = Array.from({ length: MAX_ALLOWLIST_SLOTS }, (_, idx) =>
      idx === 0
        ? { payTo: merchant, isEnabled: true }
        : { payTo: PublicKey.default, isEnabled: false }
    );

    const encoded = encodePolicyVault({
      owner,
      mint,
      vaultTokenAccount,
      activeSession,
      perTxCap: 500_000n,
      hourlyCap: 5_000_000n,
      hourlySpent: 10_000n,
      windowStartTs: 1_700_000_000n,
      sessionCounter: 2n,
      allowlist,
      allowlistLen: 1,
      bump: 254,
    });
    expect(encoded.length).toBe(POLICY_VAULT_ACCOUNT_SIZE);

    const decoded = decodePolicyVault(encoded);
    expect(decoded.owner.toBase58()).toBe(owner.toBase58());
    expect(decoded.perTxCap).toBe(500_000n);
    expect(decoded.hourlyCap).toBe(5_000_000n);
    expect(decoded.hourlySpent).toBe(10_000n);
    expect(decoded.allowlistLen).toBe(1);
    expect(decoded.allowlist[0]?.payTo.toBase58()).toBe(merchant.toBase58());
    expect(decoded.allowlist[0]?.isEnabled).toBe(true);
    expect(decoded.bump).toBe(254);
  });

  it("enforces zero 0x hex, pure bigint USDC math, and canonical V12 exploit mappings", () => {
    expect(isValidSolanaBase58("0x742d35Cc6634C0532925a3b844Bc454e4438f44e")).toBe(false);
    expect(() =>
      assertValidSolanaBase58("0x742d35Cc6634C0532925a3b844Bc454e4438f44e", "payTo")
    ).toThrow(/Base58/i);
    expect(isValidSolanaBase58(DEFAULT_VAULT_PROGRAM_ID)).toBe(true);

    expect(parseUsdcToAtomic("0.01")).toBe(10_000n);
    expect(parseUsdcToAtomic("0.85")).toBe(850_000n);
    expect(parseUsdcToAtomic("25.00")).toBe(25_000_000n);
    expect(formatAtomicUsdc(10_000n)).toBe("$0.01");
    expect(formatAtomicUsdc("850000")).toBe("$0.85");
    expect(formatAtomicUsdc(25_000_000n)).toBe("$25.00");

    expect(v12ExploitToCode("none")).toBe(0);
    expect(v12ExploitToCode("siwx_origin_mismatch")).toBe(1);
    expect(v12ExploitToCode("approve_checked_spoof")).toBe(2);
    expect(codeToV12Exploit(0)).toBe("none");
    expect(codeToV12Exploit(1)).toBe("siwx_origin_mismatch");
    expect(codeToV12Exploit(2)).toBe("approve_checked_spoof");
  });

  it("enforces Supabase RLS x-vault-pda header, UntrustedContextBox isolation, and zero Number USDC math across layers", () => {
    const mobileSupabaseBridge = readFileSync(
      resolve(REPO_ROOT, "apps/mobile/src/services/supabaseBridge.ts"),
      "utf8"
    );
    expect(mobileSupabaseBridge).toContain("x-vault-pda");

    const rogueServerSrc = readFileSync(
      resolve(REPO_ROOT, "services/demo-targets/src/rogueServer.ts"),
      "utf8"
    );
    expect(rogueServerSrc).not.toMatch(/Number\(requestedAmount\)\s*\//);

    const untrustedBoxSrc = readFileSync(
      resolve(REPO_ROOT, "apps/mobile/src/components/primitives/UntrustedContextBox.tsx"),
      "utf8"
    );
    expect(untrustedBoxSrc).toContain("UNVERIFIED AGENT CLAIM");

    const threatBannerSrc = readFileSync(
      resolve(REPO_ROOT, "apps/mobile/src/components/review/ThreatSummaryBanner.tsx"),
      "utf8"
    );
    expect(threatBannerSrc).not.toContain("agent_task");
    expect(threatBannerSrc).not.toContain("agent_referrer_url");
  });
});
