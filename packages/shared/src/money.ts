import { USDC_DECIMALS } from "./constants.js";

export const ATOMIC_PER_USDC = 10n ** BigInt(USDC_DECIMALS);
export const U64_MAX = 18_446_744_073_709_551_615n;

const DECIMAL_INPUT_REGEX = /^\$?\s*(\d+(?:\.\d*)?|\.\d+)$/;
const INTEGER_STRING_REGEX = /^-?\d+$/;

export interface FormatAtomicUsdcOptions {
  /** Prepend "$" symbol (default: true). */
  includeSymbol?: boolean;
  /** Optional suffix such as " USDC" (default: ""). */
  suffix?: string;
  /** Minimum decimal places to display, 0..6 (default: 2). */
  minDecimals?: number;
  /** Maximum decimal places to display, 0..6 (default: 6). */
  maxDecimals?: number;
}

export interface FormatAtomicDeltaOptions extends FormatAtomicUsdcOptions {
  /** Force debit ("-"), credit ("+"), or infer from sign ("auto", default). */
  direction?: "auto" | "debit" | "credit";
  /** Sign prefix when value is 0n (default: "+"). */
  zeroSign?: "+" | "-" | "";
}

/**
 * Normalizes a bigint or decimal integer string into a bigint without using Number floats.
 */
export function parseAtomicBigInt(value: bigint | string): bigint {
  if (typeof value === "bigint") {
    return value;
  }
  if (typeof value !== "string") {
    throw new TypeError("Atomic USDC value must be a bigint or integer string");
  }
  const trimmed = value.trim();
  if (!INTEGER_STRING_REGEX.test(trimmed)) {
    throw new RangeError(`Invalid atomic integer string: "${value}"`);
  }
  return BigInt(trimmed);
}

/**
 * Parses a human-readable USDC decimal string (e.g. "0.01", "$0.85", "25") or bigint
 * into exact 6-decimal atomic bigint units. Zero Number floating-point math is used.
 */
export function parseUsdcToAtomic(input: string | bigint): bigint {
  if (typeof input === "bigint") {
    if (input < 0n || input > U64_MAX) {
      throw new RangeError(`Atomic USDC out of u64 range: ${input.toString()}`);
    }
    return input;
  }

  if (typeof input !== "string") {
    throw new TypeError("USDC input must be a string or bigint");
  }

  let normalized = input.trim();
  if (normalized.length === 0) {
    throw new RangeError("USDC amount cannot be empty");
  }

  if (/usdc$/i.test(normalized)) {
    normalized = normalized.slice(0, -4).trim();
  }

  const match = DECIMAL_INPUT_REGEX.exec(normalized);
  if (!match || !match[1]) {
    throw new RangeError(`Invalid USDC decimal amount: "${input}"`);
  }

  const numericPart = match[1];
  const dotIndex = numericPart.indexOf(".");

  let wholeStr: string;
  let fracStr: string;

  if (dotIndex === -1) {
    wholeStr = numericPart;
    fracStr = "";
  } else {
    wholeStr = numericPart.slice(0, dotIndex) || "0";
    fracStr = numericPart.slice(dotIndex + 1);
  }

  if (fracStr.length > USDC_DECIMALS) {
    throw new RangeError(
      `USDC supports at most ${USDC_DECIMALS} decimal places; received "${input}"`
    );
  }

  const paddedFrac = fracStr.padEnd(USDC_DECIMALS, "0");
  const atomic = BigInt(wholeStr) * ATOMIC_PER_USDC + BigInt(paddedFrac);

  if (atomic < 0n || atomic > U64_MAX) {
    throw new RangeError(`USDC amount exceeds u64 max: "${input}"`);
  }

  return atomic;
}

/**
 * Formats 6-decimal atomic USDC units into an exact USD/USDC display string
 * using pure bigint & string arithmetic (zero Number float rounding).
 */
export function formatAtomicUsdc(
  atomic: bigint | string,
  options: FormatAtomicUsdcOptions = {}
): string {
  const {
    includeSymbol = true,
    suffix = "",
    minDecimals = 2,
    maxDecimals = USDC_DECIMALS,
  } = options;

  if (minDecimals < 0 || minDecimals > USDC_DECIMALS) {
    throw new RangeError(`minDecimals must be between 0 and ${USDC_DECIMALS}`);
  }
  if (maxDecimals < minDecimals || maxDecimals > USDC_DECIMALS) {
    throw new RangeError(`maxDecimals must be between ${minDecimals} and ${USDC_DECIMALS}`);
  }

  const value = parseAtomicBigInt(atomic);
  const sign = value < 0n ? "-" : "";
  const absValue = value < 0n ? -value : value;

  const whole = absValue / ATOMIC_PER_USDC;
  const remainder = absValue % ATOMIC_PER_USDC;
  const fullFrac = remainder.toString().padStart(USDC_DECIMALS, "0");

  // Trim trailing zeros while preserving all non-zero digits up to maxDecimals
  // and keeping at least minDecimals digits.
  let end = fullFrac.length;
  while (end > minDecimals && fullFrac[end - 1] === "0") {
    end -= 1;
  }
  if (end > maxDecimals) {
    end = maxDecimals;
  }

  const frac = fullFrac.slice(0, end);
  const symbol = includeSymbol ? "$" : "";
  const body = frac.length > 0 ? `${whole.toString()}.${frac}` : whole.toString();

  return `${sign}${symbol}${body}${suffix}`;
}

/**
 * Formats an atomic USDC delta with explicit "+" or "-" sign (e.g. "-$0.01", "+0.01 USDC").
 * Uses pure bigint & string arithmetic with zero Number floating-point math.
 */
export function formatAtomicDelta(
  atomic: bigint | string,
  options: FormatAtomicDeltaOptions = {}
): string {
  const {
    direction = "auto",
    zeroSign = "+",
    includeSymbol = true,
    suffix = "",
    minDecimals = 2,
    maxDecimals = USDC_DECIMALS,
  } = options;

  const value = parseAtomicBigInt(atomic);
  const absValue = value < 0n ? -value : value;

  let sign: string;
  if (value === 0n && direction === "auto") {
    sign = zeroSign;
  } else if (direction === "debit") {
    sign = "-";
  } else if (direction === "credit") {
    sign = "+";
  } else {
    sign = value < 0n ? "-" : "+";
  }

  const formattedAbs = formatAtomicUsdc(absValue, {
    includeSymbol,
    suffix,
    minDecimals,
    maxDecimals,
  });

  return `${sign}${formattedAbs}`;
}
