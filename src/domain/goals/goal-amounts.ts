import type { GoalAmounts, GoalType, MoneyCents } from "@/types/finance";
import { isDebtPurposeGoalType } from "./bucket-goal-compatibility";

/** The two amount columns on a `goals` row, before they are given meaning. */
export interface StoredGoalAmounts {
  targetCents: MoneyCents;
  currentCents: MoneyCents;
}

/**
 * Gives a goal's two stored amounts their meaning.
 *
 * The same columns mean opposite things by purpose: for a savings goal they
 * are the amount to accumulate and the amount funded so far; for a debt goal
 * they are the balance to eliminate and the amount paid down so far. Reading
 * a debt goal's balance as a savings target is exactly the mistake this type
 * exists to prevent, so nothing above the repository sees the raw pair.
 *
 * The debt half is an interim convention (docs/data-model.md, Goal amounts):
 * once debts are tracked, the balance comes from the linked `debts` row.
 */
export function interpretStoredGoalAmounts(
  goalType: GoalType,
  stored: StoredGoalAmounts,
): GoalAmounts {
  if (isDebtPurposeGoalType(goalType)) {
    return {
      kind: "debt",
      startingBalanceCents: stored.targetCents,
      paidDownCents: stored.currentCents,
    };
  }

  return {
    kind: "savings",
    targetCents: stored.targetCents,
    fundedCents: stored.currentCents,
  };
}

/** The inverse of `interpretStoredGoalAmounts`, for writes. */
export function toStoredGoalAmounts(amounts: GoalAmounts): StoredGoalAmounts {
  if (amounts.kind === "debt") {
    return {
      targetCents: amounts.startingBalanceCents,
      currentCents: amounts.paidDownCents,
    };
  }

  return {
    targetCents: amounts.targetCents,
    currentCents: amounts.fundedCents,
  };
}
