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
