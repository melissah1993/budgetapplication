import { describe, expect, it } from "vitest";
import { simulatePayment } from "@/domain/scenarios/simulate-payment";
import type { SafeToSpendResult } from "@/types/finance";
import type { DebtStrategyInput } from "@/domain/debt/rank-debts";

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

const strategyInput: DebtStrategyInput = {
  asOfDate: "2026-08-02",
  extraPaymentCents: 10_000n,
  debts: [
    {
      id: "low-apr",
      name: "Low APR",
      balanceCents: 100_000n,
      aprBasisPoints: 500,
      minimumPaymentCents: 2_500n,
    },
    {
      id: "high-apr",
      name: "High APR",
      balanceCents: 80_000n,
      aprBasisPoints: 2499,
      minimumPaymentCents: 2_000n,
    },
  ],
};

describe("simulatePayment", () => {
  it("recommends safe_now and the top-ranked debt under the default strategy", () => {
    const result = simulatePayment({
      baseline: positiveBaseline,
      extraPaymentCents: 10_000n,
      strategyInput,
    });

    expect(result.projectedSafeToSpendCents).toBe(90_000n);
    expect(result.recommendation).toBe("safe_now");
    expect(result.recommendedDebtPayment?.debtId).toBe("high-apr");
    expect(result.recommendedDebtPayment?.strategy).toBe("avalanche");
  });

  it("respects an explicit strategy selection", () => {
    const result = simulatePayment({
      baseline: positiveBaseline,
      extraPaymentCents: 10_000n,
      strategyInput,
      strategyName: "snowball",
    });

    expect(result.recommendedDebtPayment?.strategy).toBe("snowball");
  });

  it("recommends wait when the payment would take safe-to-spend negative", () => {
    const result = simulatePayment({
      baseline: positiveBaseline,
      extraPaymentCents: 150_000n,
      strategyInput,
    });

    expect(result.projectedSafeToSpendCents).toBe(-50_000n);
    expect(result.recommendation).toBe("wait");
  });

  it("recommends high_risk when the baseline is already negative", () => {
    const result = simulatePayment({
      baseline: { ...positiveBaseline, amountCents: -1_000n },
      extraPaymentCents: 5_000n,
      strategyInput,
    });

    expect(result.recommendation).toBe("high_risk");
  });
});
