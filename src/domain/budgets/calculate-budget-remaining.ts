import type {
  BudgetBucketTargetInput,
  BudgetRemainingResult,
  BudgetSpendEntry,
} from "@/types/finance";

const LIFESTYLE_SPEND_TYPES = new Set(["purchase", "fee", "cash_withdrawal"]);

const LIFESTYLE_BUCKET_TYPES = new Set(["essential", "discretionary"]);

function isLifestyleSpend(entry: BudgetSpendEntry): boolean {
  if (entry.isExcludedFromSpending) return false;
  if (entry.status === "void" || entry.status === "pending_categorization") {
    return false;
  }
  if (!LIFESTYLE_SPEND_TYPES.has(entry.transactionType)) return false;
  return true;
}

/**
 * Planned vs actual spending inside budget buckets for a period.
 * Debt payments, transfers, and credit-card payments do not inflate lifestyle spend.
 * Refunds reduce settled spend when posted against the same bucket.
 */
export function calculateBudgetRemaining(input: {
  periodId: string;
  targets: BudgetBucketTargetInput[];
  spendEntries: BudgetSpendEntry[];
}): BudgetRemainingResult {
  const buckets = input.targets.map((target) => {
    const rolloverAppliedCents = target.rolloverAppliedCents ?? 0n;
    let committedSpendCents = 0n;
    let settledSpendCents = 0n;

    for (const entry of input.spendEntries) {
      if (entry.bucketId !== target.bucketId) continue;
      if (!LIFESTYLE_BUCKET_TYPES.has(target.bucketType)) {
        // Debt/savings/goal buckets track activity but do not feed discretionary remaining.
        if (entry.transactionType === "refund") {
          if (entry.status === "settled")
            settledSpendCents -= entry.amountCents;
          continue;
        }
        if (!isLifestyleSpend(entry) && entry.transactionType !== "purchase") {
          continue;
        }
      }

      if (entry.transactionType === "refund") {
        if (entry.status === "settled" || entry.status === "pending") {
          settledSpendCents -= entry.amountCents;
          if (entry.status === "pending") {
            committedSpendCents -= entry.amountCents;
          }
        }
        continue;
      }

      if (!isLifestyleSpend(entry)) continue;

      if (
        entry.status === "pending" ||
        entry.status === "pending_categorization"
      ) {
        committedSpendCents += entry.amountCents;
      }
      if (entry.status === "settled") {
        settledSpendCents += entry.amountCents;
        committedSpendCents += entry.amountCents;
      }
    }

    const effectivePlanned = target.plannedCents + rolloverAppliedCents;
    const remainingCents = effectivePlanned - committedSpendCents;
    const overageCents = remainingCents < 0n ? -remainingCents : 0n;

    return {
      bucketId: target.bucketId,
      name: target.name,
      bucketType: target.bucketType,
      plannedCents: target.plannedCents,
      committedSpendCents,
      settledSpendCents,
      remainingCents,
      overageCents,
      rolloverAppliedCents,
    };
  });

  const discretionaryRemainingCents = buckets
    .filter((bucket) => bucket.bucketType === "discretionary")
    .reduce((sum, bucket) => sum + bucket.remainingCents, 0n);

  const totalPlannedCents = buckets.reduce(
    (sum, bucket) => sum + bucket.plannedCents,
    0n,
  );
  const hasSpendActivity = buckets.some(
    (bucket) =>
      bucket.committedSpendCents !== 0n || bucket.settledSpendCents !== 0n,
  );

  return {
    periodId: input.periodId,
    buckets,
    totalPlannedCents,
    discretionaryRemainingCents,
    hasSpendActivity,
    assumptions: [
      "Transfers, credit-card payments, and debt payments are excluded from lifestyle spending.",
      "Refunds reduce settled spend in the matched bucket when present.",
      "Cash withdrawals count only after categorization (pending_categorization excluded from lifestyle totals).",
      "Discretionary remaining is the sum of discretionary bucket remainings (may be negative).",
    ],
  };
}
