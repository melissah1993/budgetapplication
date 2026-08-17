import { describe, expect, it } from "vitest";
import {
  aprBasisPointsOnDate,
  periodInterestCents,
  projectDebtPayoff,
  recommendNextDebtPayment,
} from "@/domain/debt/debt-optimizer";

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

describe("periodInterestCents", () => {
  it("rounds half-up to integer cents on a 365-day year", () => {
    expect(periodInterestCents(100_000n, 1200, 30)).toBe(986n);
  });

  it("returns zero when APR or balance is zero", () => {
    expect(periodInterestCents(100_000n, 0, 30)).toBe(0n);
    expect(periodInterestCents(0n, 1200, 30)).toBe(0n);
  });
});

describe("aprBasisPointsOnDate", () => {
  it("uses the latest history point on or before the as-of date", () => {
    const history = [
      { aprBasisPoints: 2499, effectiveAt: "2024-01-01T00:00:00.000Z" },
      { aprBasisPoints: 999, effectiveAt: "2026-06-01T00:00:00.000Z" },
    ];
    expect(aprBasisPointsOnDate("2026-08-16", 1999, history)).toBe(999);
    expect(aprBasisPointsOnDate("2025-12-31", 1999, history)).toBe(2499);
  });

  it("falls back to the current APR when history is empty or all in the future", () => {
    expect(aprBasisPointsOnDate("2026-08-16", 1999, [])).toBe(1999);
    expect(
      aprBasisPointsOnDate("2026-08-16", 1999, [
        { aprBasisPoints: 0, effectiveAt: "2026-09-01T00:00:00.000Z" },
      ]),
    ).toBe(1999);
  });
});

describe("projectDebtPayoff", () => {
  it("pays off a zero-APR balance in ceil(balance / payment) periods", () => {
    const result = projectDebtPayoff({
      balanceCents: 100_000n,
      currentAprBasisPoints: 0,
      aprHistory: [],
      paymentCentsPerPeriod: 10_000n,
      periodDays: 30,
      asOfDate: "2026-08-16",
    });

    expect(result.paidOff).toBe(true);
    expect(result.periods).toBe(10);
    expect(result.totalInterestCents).toBe(0n);
    expect(result.projectedPayoffDate).toBe("2027-06-12");
    expect(result.assumptions.length).toBeGreaterThan(0);
    expect(result.inputs.balanceCents).toBe(100_000n);
  });

  it("treats a zero balance as already paid off", () => {
    const result = projectDebtPayoff({
      balanceCents: 0n,
      currentAprBasisPoints: 1999,
      aprHistory: [],
      paymentCentsPerPeriod: 10_000n,
      periodDays: 14,
      asOfDate: "2026-08-16",
    });

    expect(result.paidOff).toBe(true);
    expect(result.projectedPayoffDate).toBe("2026-08-16");
    expect(result.totalInterestCents).toBe(0n);
  });

  it("returns unpaid when the payment does not cover period interest", () => {
    const result = projectDebtPayoff({
      balanceCents: 500_000n,
      currentAprBasisPoints: 2499,
      aprHistory: [],
      paymentCentsPerPeriod: 100n,
      periodDays: 30,
      asOfDate: "2026-08-16",
    });

    expect(result.paidOff).toBe(false);
    expect(result.projectedPayoffDate).toBeNull();
  });

  it("applies scheduled APR history instead of only the current APR", () => {
    const shared = {
      balanceCents: 100_000n,
      paymentCentsPerPeriod: 8_000n,
      periodDays: 30,
      asOfDate: "2026-08-16",
    };

    const highOnly = projectDebtPayoff({
      ...shared,
      currentAprBasisPoints: 0,
      aprHistory: [
        { aprBasisPoints: 2999, effectiveAt: "2020-01-01T00:00:00.000Z" },
      ],
    });
    const droppedToZero = projectDebtPayoff({
      ...shared,
      currentAprBasisPoints: 0,
      aprHistory: [
        { aprBasisPoints: 2999, effectiveAt: "2020-01-01T00:00:00.000Z" },
        { aprBasisPoints: 0, effectiveAt: "2026-08-16T00:00:00.000Z" },
      ],
    });

    expect(droppedToZero.paidOff).toBe(true);
    expect(droppedToZero.totalInterestCents).toBe(0n);
    expect(highOnly.totalInterestCents).toBeGreaterThan(0n);
    expect(highOnly.periods).toBeGreaterThan(droppedToZero.periods);
  });
});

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
