import assert from "node:assert/strict";
import test from "node:test";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import {
  CURATED_QUICK_ADD_MERCHANTS,
  DEFAULT_VAULT_PROGRAM_ID,
  DEVNET_USDC_MINT,
} from "../src/constants.js";
import {
  assertValidSolanaBase58,
  buildSolscanAccountUrl,
  buildSolscanTokenUrl,
  buildSolscanTxUrl,
  deriveAssociatedTokenAddressSync,
  deriveEscalationRequestPda,
  derivePolicyVaultPda,
  deriveSessionKeyPda,
  isValidSolanaBase58,
  truncateBase58,
} from "../src/solana.js";
import { U64_MAX } from "../src/money.js";

test("isValidSolanaBase58 accepts valid Solana pubkeys and rejects 0x hex & malformed strings", () => {
  assert.equal(isValidSolanaBase58(DEVNET_USDC_MINT), true);
  assert.equal(isValidSolanaBase58(SystemProgram.programId.toBase58()), true);
  assert.equal(isValidSolanaBase58(DEFAULT_VAULT_PROGRAM_ID), true);
  assert.equal(isValidSolanaBase58(Keypair.generate().publicKey.toBase58()), true);

  for (const merchant of CURATED_QUICK_ADD_MERCHANTS) {
    assert.equal(isValidSolanaBase58(merchant.payToPubkey), true);
  }

  // Explicit 0x hex rejection (including EVM 20-byte and 32-byte 0x hex)
  assert.equal(
    isValidSolanaBase58("0x742d35Cc6634C0532925a3b844Bc454e4438f44e"),
    false
  );
  assert.equal(
    isValidSolanaBase58("0X0000000000000000000000000000000000000000"),
    false
  );
  assert.equal(
    isValidSolanaBase58("0x1111111111111111111111111111111111111111"),
    false
  );

  // Invalid Base58 characters (0, O, I, l) & malformed inputs
  assert.equal(isValidSolanaBase58(""), false);
  assert.equal(isValidSolanaBase58("not-a-pubkey"), false);
  assert.equal(isValidSolanaBase58("0OIl11111111111111111111111111111111"), false);
  assert.equal(isValidSolanaBase58(` ${DEVNET_USDC_MINT}`), false);
  assert.equal(isValidSolanaBase58(null), false);
  assert.equal(isValidSolanaBase58(undefined), false);

  assert.throws(
    () => assertValidSolanaBase58("0x742d35Cc6634C0532925a3b844Bc454e4438f44e"),
    /0x hex is rejected/i
  );
});

test("PDA derivations match canonical Solana seeds", () => {
  const owner = Keypair.generate().publicKey;
  const sessionPubkey = Keypair.generate().publicKey;
  const programId = new PublicKey(DEFAULT_VAULT_PROGRAM_ID);

  const [vaultPda, vaultBump] = derivePolicyVaultPda(owner, programId);
  const [expectedVaultPda, expectedVaultBump] = PublicKey.findProgramAddressSync(
    [Buffer.from("policy_vault"), owner.toBuffer()],
    programId
  );
  assert.equal(vaultPda.toBase58(), expectedVaultPda.toBase58());
  assert.equal(vaultBump, expectedVaultBump);

  const [sessionKeyPda, sessionBump] = deriveSessionKeyPda(
    vaultPda.toBase58(),
    sessionPubkey.toBase58(),
    programId
  );
  const [expectedSessionPda, expectedSessionBump] = PublicKey.findProgramAddressSync(
    [Buffer.from("session_key"), vaultPda.toBuffer(), sessionPubkey.toBuffer()],
    programId
  );
  assert.equal(sessionKeyPda.toBase58(), expectedSessionPda.toBase58());
  assert.equal(sessionBump, expectedSessionBump);

  for (const nonce of [0n, 1n, 258n, U64_MAX]) {
    const [escalationPda, escalationBump] = deriveEscalationRequestPda(
      sessionKeyPda,
      nonce,
      programId
    );
    const nonceBuf = Buffer.alloc(8);
    nonceBuf.writeBigUInt64LE(nonce, 0);
    const [expectedEscalationPda, expectedEscalationBump] =
      PublicKey.findProgramAddressSync(
        [Buffer.from("escalation"), sessionKeyPda.toBuffer(), nonceBuf],
        programId
      );
    assert.equal(escalationPda.toBase58(), expectedEscalationPda.toBase58());
    assert.equal(escalationBump, expectedEscalationBump);
  }

  assert.throws(() => deriveEscalationRequestPda(sessionKeyPda, -1), /non-negative/);
  assert.throws(() => deriveEscalationRequestPda(sessionKeyPda, U64_MAX + 1n), /u64 range/);
});

test("ATA derivation, truncation, and Solscan Devnet URL builders", () => {
  const owner = Keypair.generate().publicKey;
  const ata = deriveAssociatedTokenAddressSync(owner);
  assert.equal(isValidSolanaBase58(ata.toBase58()), true);

  assert.equal(
    truncateBase58("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"),
    "4zMM...ncDU"
  );

  assert.equal(
    buildSolscanTxUrl("5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW"),
    "https://solscan.io/tx/5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW?cluster=devnet"
  );
  assert.equal(
    buildSolscanAccountUrl(DEVNET_USDC_MINT),
    `https://solscan.io/account/${DEVNET_USDC_MINT}?cluster=devnet`
  );
  assert.equal(
    buildSolscanTokenUrl(),
    `https://solscan.io/token/${DEVNET_USDC_MINT}?cluster=devnet`
  );
  assert.throws(() => buildSolscanTxUrl("0xdeadbeef"), /Base58/);
});
