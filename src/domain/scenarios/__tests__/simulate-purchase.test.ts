import { describe, expect, it } from "vitest";
import { simulatePurchase } from "@/domain/scenarios/simulate-purchase";
import type { SafeToSpendResult } from "@/types/finance";

const positiveBaseline: SafeToSpendResult = {
  amountCents: 100_000n,
  horizonStart: "2026-08-02T00:00:00.000Z",
  horizonEnd: "2026-08-15T00:00:00.000Z",
  spendableCashCents: 100_000n,
  reservedCents: 0n,
  lineItems: [],
  warnings: [],
  assumptions: [],
};

describe("simulatePurchase", () => {
  it("recommends safe_now for a cash purchase that stays nonnegative", () => {
    const result = simulatePurchase({
      baseline: positiveBaseline,
      purchaseAmountCents: 20_000n,
      purchaseDate: "2026-08-03",
      paymentMethod: "cash",
    });

    expect(result.projectedSafeToSpendCents).toBe(80_000n);
    expect(result.recommendation).toBe("safe_now");
  });

  it("recommends wait when a cash purchase would take safe-to-spend negative", () => {
    const result = simulatePurchase({
      baseline: positiveBaseline,
      purchaseAmountCents: 150_000n,
      purchaseDate: "2026-08-03",
      paymentMethod: "cash",
    });

    expect(result.projectedSafeToSpendCents).toBe(-50_000n);
    expect(result.recommendation).toBe("wait");
    expect(result.warnings[0]).toContain("negative");
  });

  it("flags new revolving debt for a credit-card purchase without reducing current cash", () => {
    const result = simulatePurchase({
      baseline: positiveBaseline,
      purchaseAmountCents: 20_000n,
      purchaseDate: "2026-08-03",
      paymentMethod: "credit_card",
    });

    expect(result.immediateCashImpactCents).toBe(0n);
    expect(result.projectedSafeToSpendCents).toBe(100_000n);
    expect(result.addsNewRevolvingDebt).toBe(true);
    expect(result.recommendation).toBe("safe_with_adjustment");
  });

  it("recommends safe_within_budget when the purchase fits a supplied discretionary budget", () => {
    const result = simulatePurchase({
      baseline: positiveBaseline,
      purchaseAmountCents: 20_000n,
      purchaseDate: "2026-08-03",
      paymentMethod: "cash",
      discretionaryBudgetRemainingCents: 25_000n,
    });

    expect(result.recommendation).toBe("safe_within_budget");
  });

  it("recommends high_risk when the baseline is already negative", () => {
    const result = simulatePurchase({
      baseline: { ...positiveBaseline, amountCents: -10_000n },
      purchaseAmountCents: 5_000n,
      purchaseDate: "2026-08-03",
      paymentMethod: "cash",
    });

    expect(result.recommendation).toBe("high_risk");
  });
});
