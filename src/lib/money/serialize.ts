import type { MoneyCents } from "@/types/finance";

/**
 * Converts domain `bigint` cents to the `number` the Supabase client sends for
 * a Postgres `bigint` column (see `planned_cents` in `src/types/database.ts`).
 *
 * Money stays `bigint` everywhere above this boundary per CLAUDE.md; this is
 * the serialization point. Postgres `bigint` outruns `Number.MAX_SAFE_INTEGER`,
 * so a value that cannot round-trip is rejected rather than silently rounded.
 */
export function toDbCents(cents: MoneyCents): number {
  if (
    cents > BigInt(Number.MAX_SAFE_INTEGER) ||
    cents < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    throw new RangeError("Money value exceeds the safe integer range.");
  }
  return Number(cents);
}

/** Whole dollars from user input to integer cents, clamped at zero. */
export function dollarsToCents(dollars: number): MoneyCents {
  const safe = Number.isFinite(dollars) ? dollars : 0;
  return BigInt(Math.max(0, Math.round(safe * 100)));
}
