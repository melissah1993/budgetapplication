import type { AccountType } from "@/types/finance";

/** rules.md Debt #1. Stored as text, not a free label. */
export const DEBT_TYPES = [
  "revolving",
  "deferred_interest",
  "installment",
  "tax",
  "auto",
  "student",
  "mortgage",
  "pace",
  "other",
] as const;

export type DebtType = (typeof DEBT_TYPES)[number];

/** Accounts a debt may be linked to. Checking is not a debt. */
export const LINKABLE_DEBT_ACCOUNT_TYPES = [
  "credit_card",
  "loan",
  "mortgage",
] as const satisfies readonly AccountType[];

export function isLinkableDebtAccount(accountType: AccountType): boolean {
  return (LINKABLE_DEBT_ACCOUNT_TYPES as readonly AccountType[]).includes(
    accountType,
  );
}

export interface AprRate {
  effectiveOn: string;
  aprBasisPoints: number;
}

/**
 * The rate in force on `today`: the latest one on or before that date.
 * If every rate is still in the future, the earliest one stands in so a
 * debt is never without a rate.
 */
export function currentAprBasisPoints(
  rates: readonly AprRate[],
  today: string,
): number {
  const sorted = [...rates].sort((a, b) =>
    a.effectiveOn < b.effectiveOn ? -1 : a.effectiveOn > b.effectiveOn ? 1 : 0,
  );
  if (sorted.length === 0) {
    throw new Error("A debt needs an APR.");
  }
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const rate = sorted[i];
    if (rate && rate.effectiveOn <= today) return rate.aprBasisPoints;
  }
  return sorted[0]!.aprBasisPoints;
}

/**
 * The rate in force on `today`, read from the debt's history. The rate on
 * the debt row is only the one in force when the debt was last saved, so a
 * future-dated rate never reaches it on its own date. It stands in only for
 * a debt with no history.
 */
export function aprInForce(
  rates: readonly AprRate[],
  storedAprBasisPoints: number,
  today: string,
): number {
  return rates.length === 0
    ? storedAprBasisPoints
    : currentAprBasisPoints(rates, today);
}

/**
 * Paid only when the confirmed balance is zero and the user says so
 * (rules.md Debt #9). A balance above zero clears a previous paid date.
 * Marking it paid again keeps the original date.
 */
export function resolvePaidOn(input: {
  balanceCents: bigint;
  markPaid: boolean;
  existingPaidOn: string | null;
  today: string;
}): string | null {
  if (input.balanceCents !== 0n || !input.markPaid) return null;
  return input.existingPaidOn ?? input.today;
}
