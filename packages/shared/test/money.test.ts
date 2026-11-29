import assert from "node:assert/strict";
import test from "node:test";
import {
  ATOMIC_PER_USDC,
  U64_MAX,
  formatAtomicDelta,
  formatAtomicUsdc,
  parseAtomicBigInt,
  parseUsdcToAtomic,
} from "../src/money.js";

test("parseUsdcToAtomic converts exact decimals without float error", () => {
  assert.equal(ATOMIC_PER_USDC, 1_000_000n);
  assert.equal(parseUsdcToAtomic("0"), 0n);
  assert.equal(parseUsdcToAtomic("0.01"), 10_000n);
  assert.equal(parseUsdcToAtomic("$0.85"), 850_000n);
  assert.equal(parseUsdcToAtomic("25"), 25_000_000n);
  assert.equal(parseUsdcToAtomic("25.00"), 25_000_000n);
  assert.equal(parseUsdcToAtomic(".5"), 500_000n);
  assert.equal(parseUsdcToAtomic("0.000001"), 1n);
  assert.equal(parseUsdcToAtomic("0.123456"), 123_456n);
  assert.equal(parseUsdcToAtomic("19.99"), 19_990_000n);
  assert.equal(parseUsdcToAtomic("49.98 USDC"), 49_980_000n);
  assert.equal(parseUsdcToAtomic("1000000.000001"), 1_000_000_000_001n);
  assert.equal(parseUsdcToAtomic(500_000n), 500_000n);

  // Classic IEEE-754 float trap: 0.1 + 0.2 !== 0.3 in Number, exact in bigint
  assert.equal(
    parseUsdcToAtomic("0.1") + parseUsdcToAtomic("0.2"),
    parseUsdcToAtomic("0.3")
  );
});

test("parseUsdcToAtomic rejects invalid, negative, >6 decimal, or out-of-u64 inputs", () => {
  assert.throws(() => parseUsdcToAtomic(""), /empty/i);
  assert.throws(() => parseUsdcToAtomic("-0.01"), /Invalid USDC/);
  assert.throws(() => parseUsdcToAtomic("0.0000001"), /at most 6 decimal/i);
  assert.throws(() => parseUsdcToAtomic("0x10"), /Invalid USDC/);
  assert.throws(() => parseUsdcToAtomic("1e6"), /Invalid USDC/);
  assert.throws(() => parseUsdcToAtomic("1.2.3"), /Invalid USDC/);
  assert.throws(() => parseUsdcToAtomic("NaN"), /Invalid USDC/);
  assert.throws(() => parseUsdcToAtomic(-1n), /u64 range/i);
  assert.throws(() => parseUsdcToAtomic(U64_MAX + 1n), /u64 range/i);
});

test("formatAtomicUsdc formats bigint and string atomic values exactly", () => {
  assert.equal(formatAtomicUsdc(0n), "$0.00");
  assert.equal(formatAtomicUsdc(10_000n), "$0.01");
  assert.equal(formatAtomicUsdc("850000"), "$0.85");
  assert.equal(formatAtomicUsdc(25_000_000n), "$25.00");
  assert.equal(formatAtomicUsdc(1n), "$0.000001");
  assert.equal(formatAtomicUsdc(150_000n), "$0.15");
  assert.equal(formatAtomicUsdc(1_234_500n), "$1.2345");
  assert.equal(
    formatAtomicUsdc(49_980_000n, { includeSymbol: false, suffix: " USDC" }),
    "49.98 USDC"
  );
  assert.equal(formatAtomicUsdc(-10_000n), "-$0.01");
  assert.equal(formatAtomicUsdc(U64_MAX), "$18446744073709.551615");
});

test("formatAtomicDelta formats debit, credit, and zero deltas cleanly", () => {
  assert.equal(formatAtomicDelta(10_000n), "+$0.01");
  assert.equal(formatAtomicDelta(-10_000n), "-$0.01");
  assert.equal(formatAtomicDelta("10000", { direction: "debit" }), "-$0.01");
  assert.equal(formatAtomicDelta(10_000n, { direction: "credit" }), "+$0.01");
  assert.equal(
    formatAtomicDelta(0n, { includeSymbol: false, suffix: " USDC" }),
    "+0.00 USDC"
  );
  assert.equal(
    formatAtomicDelta(10_000n, {
      direction: "credit",
      includeSymbol: false,
      suffix: " USDC",
    }),
    "+0.01 USDC"
  );
  assert.equal(parseAtomicBigInt("5000000"), 5_000_000n);
});
