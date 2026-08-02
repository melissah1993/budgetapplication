import { describe, expect, it } from "vitest";
import { recommendNextDebtPayment } from "@/domain/debt/debt-optimizer";

describe("recommendNextDebtPayment", () => {
  it("defaults to the avalanche strategy (highest APR first)", () => {
    const recommendation = recommendNextDebtPayment({
      extraPaymentCents: 10_000n,
      asOfDate: "2026-08-02",
      debts: [
        {
          id: "low",
          name: "Low APR",
          balanceCents: 100_000n,
          aprBasisPoints: 500,
          minimumPaymentCents: 2_500n,
        },
        {
          id: "high",
          name: "High APR",
          balanceCents: 80_000n,
          aprBasisPoints: 2499,
          minimumPaymentCents: 2_000n,
        },
      ],
    });

    expect(recommendation?.debtId).toBe("high");
    expect(recommendation?.strategy).toBe("avalanche");
    expect(recommendation?.reason).toContain("APR");
    expect(recommendation?.recommendedExtraPaymentCents).toBe(10_000n);
  });

  it("supports selecting a different strategy", () => {
    const recommendation = recommendNextDebtPayment(
      {
        extraPaymentCents: 10_000n,
        asOfDate: "2026-08-02",
        debts: [
          {
            id: "small",
            name: "Small balance",
            balanceCents: 20_000n,
            aprBasisPoints: 500,
            minimumPaymentCents: 1_000n,
          },
          {
            id: "large",
            name: "Large balance",
            balanceCents: 200_000n,
            aprBasisPoints: 2499,
            minimumPaymentCents: 4_000n,
          },
        ],
      },
      "snowball",
    );

    expect(recommendation?.debtId).toBe("small");
    expect(recommendation?.strategy).toBe("snowball");
  });

  it("returns null when there is nothing to allocate", () => {
    expect(
      recommendNextDebtPayment({
        extraPaymentCents: 0n,
        asOfDate: "2026-08-02",
        debts: [],
      }),
    ).toBeNull();
  });
});
