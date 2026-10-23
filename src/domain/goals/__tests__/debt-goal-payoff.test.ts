import { describe, expect, it } from "vitest";
import { estimatePayoff } from "@/domain/debt/payoff";
import { projectLinkedDebtPayoff } from "@/domain/goals/debt-goal-payoff";

describe("projectLinkedDebtPayoff", () => {
  it("uses the bucket's monthly amount, not the debt's minimum", () => {
    const balanceCents = 240_000n;
    const aprBasisPoints = 1999;
    const bucketCents = 25_000n;
    const minimumCents = 7_500n;
    const asOfDate = "2026-10-22";

    const fromBucket = estimatePayoff({
      balanceCents,
      aprBasisPoints,
      paymentCents: bucketCents,
      asOfDate,
    });
    const fromMinimum = estimatePayoff({
      balanceCents,
      aprBasisPoints,
      paymentCents: minimumCents,
      asOfDate,
    });
    const projection = projectLinkedDebtPayoff({
      balanceCents,
      aprBasisPoints,
      monthlyPaymentCents: bucketCents,
      asOfDate,
    });

    expect(fromBucket.status).toBe("pays_off");
    expect(fromMinimum.status).toBe("pays_off");
    if (fromBucket.status !== "pays_off" || fromMinimum.status !== "pays_off") {
      return;
    }
    expect(fromBucket.months).not.toBe(fromMinimum.months);
    expect(projection.projectedCompletionDate).toBe(fromBucket.payoffDate);
    expect(projection.monthsRemaining).toBe(fromBucket.months);
    expect(projection.remainingCents).toBe(balanceCents);
    expect(projection.recurringCommittedCents).toBe(bucketCents);
    expect(projection.assumptions.join(" ")).toMatch(/projection/i);
  });

  it("does not invent a date when the bucket misses the month's interest", () => {
    const projection = projectLinkedDebtPayoff({
      balanceCents: 1_000_000n,
      aprBasisPoints: 2499,
      monthlyPaymentCents: 2_500n,
      asOfDate: "2026-10-22",
    });
    expect(projection.status).toBe("off_track");
    expect(projection.projectedCompletionDate).toBeNull();
    expect(projection.assumptions[0]).toMatch(/no payoff date/);
  });
});
