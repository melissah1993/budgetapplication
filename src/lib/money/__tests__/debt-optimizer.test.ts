import { describe, expect, it } from "vitest";
import { recommendNextDebtPayment } from "@/lib/money/debt-optimizer";

describe("recommendNextDebtPayment", () => {
  it("projects highest APR debt for extra payment", () => {
    const recommendation = recommendNextDebtPayment({
      extraPaymentCents: 10_000,
      debts: [
        {
          id: "low",
          name: "Low APR",
          balanceCents: 100_000,
          aprBasisPoints: 500,
          minimumPaymentCents: 2_500,
        },
        {
          id: "high",
          name: "High APR",
          balanceCents: 80_000,
          aprBasisPoints: 2499,
          minimumPaymentCents: 2_000,
        },
      ],
    });

    expect(recommendation?.debtId).toBe("high");
    expect(recommendation?.assumption).toContain("Projection");
  });
});
