import type { MoneyCents } from "@/types/finance";

// Plain digits or correctly grouped thousands, with at most two decimals.
const DOLLAR_AMOUNT = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/;

/**
 * Parses a typed dollar amount ("650", "1,250.5", "$80.00") into integer
 * cents, exactly — the text never passes through a floating-point number.
 *
 * Returns null for anything that is not a non-negative amount with at most
 * two decimal places. It does not round or guess: "12.345" is rejected.
 */
export function parseDollarsToCents(input: string): MoneyCents | null {
  const match = DOLLAR_AMOUNT.exec(input.trim().replace(/^\$\s*/, ""));
  if (!match) return null;

  const dollars = BigInt(match[1]!.replace(/,/g, ""));
  const cents = BigInt((match[2] ?? "").padEnd(2, "0"));
  return dollars * 100n + cents;
}

/**
 * Cents as the text a user would type into an amount field: "650" for a whole
 * amount, "650.50" otherwise. No currency symbol and no grouping, so the
 * result round-trips through `parseDollarsToCents`.
 */
export function centsToDollarInput(cents: MoneyCents): string {
  const dollars = cents / 100n;
  const remainder = cents % 100n;
  return remainder === 0n
    ? dollars.toString()
    : `${dollars}.${remainder.toString().padStart(2, "0")}`;
}

// Digits with optional correct thousands grouping, then up to two decimals.
// At least one digit somewhere: "5", "5.", ".5", "1,234.56".
const STATEMENT_NUMBER =
  /^(?:(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{0,2}))?|\.(\d{1,2}))$/;

/**
 * Parses an amount as bank statements write it into signed integer cents,
 * exactly — the text never passes through a floating-point number.
 *
 * Negative forms: "-45.00", "(45.00)", "45.00-", "-$45", "$-45", "($45)".
 * "+45" and "$45" are positive. Returns null for anything else, including
 * more than two decimals ("12.345"), bad grouping ("1,23"), or two signs.
 * Interpreting the sign (charge or credit) is the caller's job.
 */
export function parseStatementAmount(input: string): MoneyCents | null {
  let text = input.trim().replace(/\s+/g, "");
  if (text === "") return null;

  let negative = false;
  let signs = 0;

  const parenthesized = /^\((.*)\)$/.exec(text);
  if (parenthesized) {
    text = parenthesized[1]!;
    negative = true;
    signs += 1;
  }

  const take = (pattern: RegExp) => {
    const match = pattern.exec(text);
    if (!match) return;
    text =
      text.slice(0, match.index) + text.slice(match.index + match[0].length);
    signs += 1;
    if (match[0].includes("-")) negative = true;
  };

  take(/^[+-]/); // -$45
  text = text.replace(/^\$/, "");
  take(/^[+-]/); // $-45
  take(/-$/); // 45.00-

  if (signs > 1) return null;

  const match = STATEMENT_NUMBER.exec(text);
  if (!match) return null;

  const whole = match[1] ?? "0";
  const fraction = match[2] ?? match[3] ?? "";
  const cents =
    BigInt(whole.replace(/,/g, "")) * 100n + BigInt(fraction.padEnd(2, "0"));
  return negative ? -cents : cents;
}

/**
 * A typed amount that may be negative ("-1,234.56", "-$80"), for inputs
 * that allow a shortfall. Exact, like `parseDollarsToCents`; null for
 * anything else, including a minus sign when `allowNegative` is false.
 */
export function parseSignedDollarsToCents(
  input: string,
  allowNegative: boolean,
): MoneyCents | null {
  const text = input.trim();
  if (text.startsWith("-")) {
    if (!allowNegative) return null;
    const cents = parseDollarsToCents(text.slice(1));
    return cents === null ? null : -cents;
  }
  return parseDollarsToCents(text);
}

// A percentage with at most two decimals, optionally signed and with "%".
const PERCENT = /^(-)?(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d{1,2}))?\s*%?$/;

/**
 * Parses a typed percentage ("4.5", "4.50%", "-0.25") into basis points,
 * exactly: "4.5" is 450. Null for anything that isn't a percentage with at
 * most two decimal places — "4.555" is rejected, never rounded.
 */
export function parsePercentToBasisPoints(input: string): bigint | null {
  const match = PERCENT.exec(input.trim());
  if (!match || (match[2] === undefined && match[3] === undefined)) return null;
  const whole = BigInt((match[2] ?? "0").replace(/,/g, ""));
  const fraction = BigInt((match[3] ?? "").padEnd(2, "0"));
  const bp = whole * 100n + fraction;
  return match[1] ? -bp : bp;
}
