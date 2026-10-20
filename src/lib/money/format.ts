/**
 * Money and rate display — presentation only, never calculations
 * (CLAUDE.md, Architecture conventions). The one home for these formats:
 * screens and view models call these rather than formatting their own.
 *
 * Cents and basis points stay integers until the string is built; no
 * floating-point value ever stands in for an amount here.
 */

export function maskAccountIdentifier(identifier: string): string {
  if (identifier.length <= 4) {
    return "****";
  }
  return `****${identifier.slice(-4)}`;
}

/** "1,234" — digits grouped by thousands, from a non-negative bigint. */
function groupDigits(value: bigint): string {
  return value.toLocaleString("en-US");
}

export interface FormatCentsOptions {
  /** "$1,234" instead of "$1,234.00" when there are no cents. */
  trimWholeDollars?: boolean;
}

/** "$1,234.56"; "-$1,234.56" below zero. */
export function formatCents(
  cents: bigint,
  options: FormatCentsOptions = {},
): string {
  const absCents = cents < 0n ? -cents : cents;
  const dollars = groupDigits(absCents / 100n);
  const remainder = absCents % 100n;
  const sign = cents < 0n ? "-" : "";
  if (options.trimWholeDollars && remainder === 0n) return `${sign}$${dollars}`;
  return `${sign}$${dollars}.${remainder.toString().padStart(2, "0")}`;
}

/** Which way money moved, for a signed display. */
export type MoneyDirection = "in" | "out";

/**
 * "+$1,234.56" for money in, "−$1,234.56" (a true minus sign) for money
 * out, unsigned with no direction. The cents are a magnitude.
 */
export function formatSignedCents(
  cents: bigint,
  direction: MoneyDirection | null,
  options: FormatCentsOptions = {},
): string {
  const text = formatCents(cents, options);
  if (direction === "in") return `+${text}`;
  if (direction === "out") return `−${text}`;
  return text;
}

/**
 * A whole-dollar prototype amount (the setup wizard keeps dollars as
 * numbers): "$1,234", or "$1,234.50" with `cents`. Converted to cents
 * first, so it formats exactly like `formatCents`.
 */
export function formatDollars(
  amount: number,
  options: { cents?: boolean } = {},
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const cents = BigInt(Math.round(safe * 100));
  if (options.cents) return formatCents(cents);
  // Whole dollars, rounded half away from zero like Intl's default.
  const whole = cents < 0n ? -((-cents + 50n) / 100n) : (cents + 50n) / 100n;
  return formatCents(whole * 100n, { trimWholeDollars: true });
}

/** The number part of an amount, as an input shows it: "1,234.56" or "1,234". */
export function formatCentsForInput(
  cents: bigint,
  options: FormatCentsOptions = {},
): string {
  return formatCents(cents, options).replace("$", "");
}

/** "4.50%" for 450 basis points; "-0.25%" below zero. */
export function formatBasisPoints(basisPoints: bigint | number): string {
  return `${formatBasisPointsForInput(basisPoints)}%`;
}

/** "4.50" for 450 basis points: the number part, as an input shows it. */
export function formatBasisPointsForInput(
  basisPoints: bigint | number,
): string {
  const bp = BigInt(basisPoints);
  const abs = bp < 0n ? -bp : bp;
  const sign = bp < 0n ? "-" : "";
  return `${sign}${groupDigits(abs / 100n)}.${(abs % 100n).toString().padStart(2, "0")}`;
}
