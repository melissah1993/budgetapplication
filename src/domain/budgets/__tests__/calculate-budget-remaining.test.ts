import { describe, expect, it } from "vitest";
import { calculateBudgetRemaining } from "@/domain/budgets/calculate-budget-remaining";

describe("calculateBudgetRemaining", () => {
  it("excludes transfers and debt payments from lifestyle remaining", () => {
    const result = calculateBudgetRemaining({
      periodId: "11111111-1111-1111-1111-111111111111",
      targets: [
        {
          bucketId: "22222222-2222-2222-2222-222222222222",
          bucketType: "discretionary",
          name: "Dining / Coffee",
          plannedCents: 40_000n,
        },
      ],
      spendEntries: [
        {
          bucketId: "22222222-2222-2222-2222-222222222222",
          amountCents: 10_000n,
          transactionType: "purchase",
          status: "settled",
        },
        {
          bucketId: "22222222-2222-2222-2222-222222222222",
          amountCents: 20_000n,
          transactionType: "transfer_out",
          status: "settled",
        },
        {
          bucketId: "22222222-2222-2222-2222-222222222222",
          amountCents: 15_000n,
          transactionType: "debt_payment",
          status: "settled",
        },
      ],
    });

    expect(result.buckets[0].settledSpendCents).toBe(10_000n);
    expect(result.buckets[0].remainingCents).toBe(30_000n);
    expect(result.discretionaryRemainingCents).toBe(30_000n);
  });

  it("does not count uncategorized cash withdrawals as lifestyle spend", () => {
    const result = calculateBudgetRemaining({
      periodId: "11111111-1111-1111-1111-111111111111",
      targets: [
        {
          bucketId: "22222222-2222-2222-2222-222222222222",
          bucketType: "discretionary",
          name: "Miscellaneous",
          plannedCents: 20_000n,
        },
      ],
      spendEntries: [
        {
          bucketId: "22222222-2222-2222-2222-222222222222",
          amountCents: 5_000n,
          transactionType: "cash_withdrawal",
          status: "pending_categorization",
        },
      ],
    });

    expect(result.buckets[0].committedSpendCents).toBe(0n);
    expect(result.discretionaryRemainingCents).toBe(20_000n);
  });
});
