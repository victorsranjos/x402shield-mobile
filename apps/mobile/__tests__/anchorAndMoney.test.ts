import crypto from "crypto";
import { Keypair, PublicKey } from "@solana/web3.js";
import {
  DEVNET_USDC_MINT,
  ESCALATION_REQUEST_ACCOUNT_SIZE,
  POLICY_VAULT_ACCOUNT_SIZE,
  SESSION_KEY_ACCOUNT_SIZE,
  isValidSolanaBase58,
} from "@x402shield/shared";
import {
  anchorInstructionDiscriminator,
  buildApproveOverrideInstruction,
  buildInitVaultInstruction,
  buildKillSessionInstruction,
  buildRegisterSessionInstruction,
  buildUpdatePolicyInstruction,
  buildWithdrawUsdcInstructions,
  sha256Bytes,
} from "../src/services/anchorBuilder";
import {
  decodeEscalationRequestAccount,
  decodePolicyVaultAccount,
  decodeSessionKeyAccount,
} from "../src/services/solanaRpc";
import {
  formatCountdownMmSs,
  formatLamportsToSol,
} from "../src/utils/formatting";

describe("Anchor instruction builder, binary PDA decoders & pure bigint formatters", () => {
  it("computes exact SHA-256 Anchor discriminators matching Node crypto", () => {
    const names = [
      "init_vault",
      "deposit_usdc",
      "withdraw_usdc",
      "update_policy",
      "register_session",
      "approve_override",
      "kill_session",
    ];
    for (const name of names) {
      const expected = Uint8Array.from(
        crypto.createHash("sha256").update(`global:${name}`).digest().subarray(0, 8)
      );
      expect(anchorInstructionDiscriminator(name)).toEqual(expected);
      expect(sha256Bytes(`global:${name}`).slice(0, 8)).toEqual(expected);
    }
  });

  it("constructs withdraw_usdc with idempotent user ATA creation pre-instruction", () => {
    const owner = Keypair.generate().publicKey;
    const ixs = buildWithdrawUsdcInstructions({
      owner,
      amountAtomic: 1_000_000n,
    });
    expect(ixs).toHaveLength(2);
    expect(ixs[0]!.data).toEqual(Buffer.from([1])); // CreateIdempotent
    expect(ixs[1]!.keys).toHaveLength(6);
    expect(ixs[1]!.keys[0]!.pubkey.equals(owner)).toBe(true);
  });

  it("constructs init_vault, update_policy, register_session, approve_override, and kill_session instructions", () => {
    const owner = Keypair.generate().publicKey;
    const session = Keypair.generate().publicKey;
    const merchant = Keypair.generate().publicKey;

    const initIx = buildInitVaultInstruction({
      owner,
      perTxCapAtomic: 500_000n,
      hourlyCapAtomic: 5_000_000n,
    });
    expect(initIx.keys).toHaveLength(7);

    const updateIx = buildUpdatePolicyInstruction({
      owner,
      perTxCapAtomic: 250_000n,
      hourlyCapAtomic: 2_000_000n,
      allowlist: [{ payTo: merchant, isEnabled: true }],
    });
    expect(updateIx.keys).toHaveLength(2);

    const regIx = buildRegisterSessionInstruction({
      owner,
      sessionPubkey: session,
    });
    expect(regIx.keys).toHaveLength(5);

    const overrideIx = buildApproveOverrideInstruction({
      owner,
      sessionPubkey: session,
      escalationNonce: 3n,
    });
    expect(overrideIx.keys).toHaveLength(8);

    const killIx = buildKillSessionInstruction({
      owner,
      sessionPubkey: session,
    });
    expect(killIx.keys).toHaveLength(7);
  });

  it("decodes exact 442B PolicyVault, 155B SessionKey, and 140B EscalationRequest binary layouts", () => {
    const owner = Keypair.generate().publicKey;
    const mint = new PublicKey(DEVNET_USDC_MINT);
    const vaultAta = Keypair.generate().publicKey;
    const activeSession = Keypair.generate().publicKey;
    const merchant = Keypair.generate().publicKey;

    // 442-byte PolicyVault
    const pvBuf = new Uint8Array(POLICY_VAULT_ACCOUNT_SIZE);
    const pvView = new DataView(pvBuf.buffer);
    pvBuf.set(owner.toBytes(), 8);
    pvBuf.set(mint.toBytes(), 40);
    pvBuf.set(vaultAta.toBytes(), 72);
    pvBuf.set(activeSession.toBytes(), 104);
    pvView.setBigUint64(136, 500_000n, true);
    pvView.setBigUint64(144, 5_000_000n, true);
    pvView.setBigUint64(152, 10_000n, true);
    pvView.setBigInt64(160, 1_700_000_000n, true);
    pvView.setBigUint64(168, 2n, true);
    pvBuf.set(merchant.toBytes(), 176);
    pvBuf[208] = 1;
    pvBuf[440] = 1;
    pvBuf[441] = 252;

    const pv = decodePolicyVaultAccount(pvBuf);
    expect(pv.owner.equals(owner)).toBe(true);
    expect(pv.perTxCap).toBe(500_000n);
    expect(pv.hourlyCap).toBe(5_000_000n);
    expect(pv.hourlySpent).toBe(10_000n);
    expect(pv.allowlistLen).toBe(1);
    expect(pv.allowlist[0]!.payTo.equals(merchant)).toBe(true);
    expect(pv.allowlist[0]!.isEnabled).toBe(true);
    expect(pv.bump).toBe(252);

    // 155-byte SessionKey
    const skBuf = new Uint8Array(SESSION_KEY_ACCOUNT_SIZE);
    const skView = new DataView(skBuf.buffer);
    skBuf.set(vaultAta.toBytes(), 8);
    skBuf.set(activeSession.toBytes(), 40);
    skBuf.set(merchant.toBytes(), 72);
    skBuf[104] = 1; // isActive
    skBuf[105] = 0; // isPaused
    skView.setBigInt64(106, 1_700_000_000n, true);
    skView.setBigInt64(114, 1_700_086_400n, true);
    skView.setBigInt64(122, 0n, true);
    skView.setBigUint64(130, 10_000n, true);
    skView.setBigUint64(138, 20_000n, true);
    skView.setBigUint64(146, 5n, true);
    skBuf[154] = 251;

    const sk = decodeSessionKeyAccount(skBuf);
    expect(sk.isActive).toBe(true);
    expect(sk.isPaused).toBe(false);
    expect(sk.sweptOnKill).toBe(10_000n);
    expect(sk.nonce).toBe(5n);
    expect(sk.bump).toBe(251);

    // 140-byte EscalationRequest
    const escBuf = new Uint8Array(ESCALATION_REQUEST_ACCOUNT_SIZE);
    const escView = new DataView(escBuf.buffer);
    escBuf.set(vaultAta.toBytes(), 8);
    escBuf.set(activeSession.toBytes(), 40);
    escView.setBigUint64(72, 5n, true);
    escView.setBigUint64(80, 850_000n, true);
    escBuf.set(merchant.toBytes(), 88);
    escBuf[120] = 0; // ExceedsPerTxCap
    escBuf[121] = 0; // none
    escBuf[122] = 0; // Pending
    escView.setBigInt64(123, 1_700_000_000n, true);
    escView.setBigInt64(131, 1_700_000_195n, true);
    escBuf[139] = 250;

    const esc = decodeEscalationRequestAccount(escBuf);
    expect(esc.amount).toBe(850_000n);
    expect(esc.reasonCode).toBe(0);
    expect(esc.v12Exploit).toBe(0);
    expect(esc.status).toBe(0);
    expect(esc.bump).toBe(250);
  });

  it("formats lamports and MM:SS countdowns cleanly and rejects 0x addresses", () => {
    expect(formatLamportsToSol(0n)).toBe("0.00");
    expect(formatLamportsToSol(10_000_000n)).toBe("0.01");
    expect(formatLamportsToSol(1_500_000_000n)).toBe("1.50");
    expect(formatCountdownMmSs(90)).toBe("01:30");
    expect(formatCountdownMmSs(0)).toBe("00:00");
    expect(isValidSolanaBase58("0x742d35Cc6634C0532925a3b844Bc454e4438f44e")).toBe(
      false
    );
  });
});
