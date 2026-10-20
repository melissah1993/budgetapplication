import type { AccountBalance, SafeToSpendResult } from "@/types/finance";
import { isSpendableAccount } from "./safe-to-spend";

/** An input safe-to-spend cannot be honestly calculated without. */
export type SafeToSpendRequirement =
  "spendable_account" | "upcoming_paycheck" | "recurring_bills";

export interface SafeToSpendReadiness {
  ready: boolean;
  /** In a fixed order, so the same gap always reads the same way. */
  missing: SafeToSpendRequirement[];
}

/**
 * A calculated result, the inputs still missing, or — every input on file
 * but the amount not yet released — withheld.
 */
export type SafeToSpendAssessment =
  | { status: "unavailable"; missing: SafeToSpendRequirement[] }
  | { status: "withheld" }
  | { status: "available"; result: SafeToSpendResult };

/**
 * Decides whether safe-to-spend has enough real inputs to be shown as an
 * amount (rules.md Safe to spend #8).
 *
 * The formula still returns a number when its inputs are empty — $0.00 with no
 * accounts, or an overstated balance with no bills on file — and that number
 * looks exactly like a real answer. Uncertain money is never counted as
 * available, so until every input below exists the product shows what is
 * missing instead of an amount.
 */
export function assessSafeToSpendReadiness(input: {
  accounts: AccountBalance[];
  hasUpcomingPaycheck: boolean;
  activeRecurringBillCount: number;
}): SafeToSpendReadiness {
  const missing: SafeToSpendRequirement[] = [];

  if (!input.accounts.some(isSpendableAccount)) {
    missing.push("spendable_account");
  }
  if (!input.hasUpcomingPaycheck) {
    missing.push("upcoming_paycheck");
  }
  if (input.activeRecurringBillCount <= 0) {
    missing.push("recurring_bills");
  }

  return { ready: missing.length === 0, missing };
}
