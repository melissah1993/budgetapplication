import { describe, expect, it } from "vitest";
import {
  estimatePayoff,
  monthlyInterestCents,
  PAYOFF_HORIZON_MONTHS,
} from "@/domain/debt/payoff";

/**
 * Independent month-by-month schedule. Same rounding rule as the estimate,
 * written here so the domain function is not the source of the expected
 * totals. Half a cent rounds up: (balance * apr + 60_000) / 120_000.
 */
function referenceSchedule(
  balanceCents: bigint,
  aprBasisPoints: number,
  paymentCents: bigint,
): { months: number; totalInterestCents: bigint; totalPaidCents: bigint } {
  let balance = balanceCents;
  let totalInterestCents = 0n;
  let totalPaidCents = 0n;
  for (let month = 1; month <= PAYOFF_HORIZON_MONTHS; month += 1) {
    const numerator = balance * BigInt(aprBasisPoints);
    const interest =
      aprBasisPoints <= 0 ? 0n : (numerator + 60_000n) / 120_000n;
    if (paymentCents <= interest) {
      throw new Error("reference schedule does not pay off");
    }
    const due = balance + interest;
    const paid = paymentCents < due ? paymentCents : due;
    balance -= paid - interest;
    totalInterestCents += interest;
    totalPaidCents += paid;
    if (balance === 0n) {
      return { months: month, totalInterestCents, totalPaidCents };
    }
  }
  throw new Error("reference schedule exceeded the horizon");
}

const AS_OF = "2026-10-22";

const PAYING = [
  {
    name: "$1,000 at 12% paying $100",
    balanceCents: 100_000n,
    aprBasisPoints: 1200,
    paymentCents: 10_000n,
    months: 11,
    totalInterestCents: 5_898n,
    totalPaidCents: 105_898n,
    payoffDate: "2027-09-22",
    naivePrincipalMonths: 10,
  },
  {
    name: "$2,400 at 19.99% paying $75",
    balanceCents: 240_000n,
    aprBasisPoints: 1999,
    paymentCents: 7_500n,
    months: 47,
    totalInterestCents: 105_732n,
    totalPaidCents: 345_732n,
    payoffDate: "2030-09-22",
    naivePrincipalMonths: 32,
  },
  {
    name: "$500 at 0% paying $50",
    balanceCents: 50_000n,
    aprBasisPoints: 0,
    paymentCents: 5_000n,
    months: 10,
    totalInterestCents: 0n,
    totalPaidCents: 50_000n,
    payoffDate: "2027-08-22",
    naivePrincipalMonths: 10,
  },
  {
    name: "$5,000 at 6% paying $150",
    balanceCents: 500_000n,
    aprBasisPoints: 600,
    paymentCents: 15_000n,
    months: 37,
    totalInterestCents: 48_345n,
    totalPaidCents: 548_345n,
    payoffDate: "2029-11-22",
    naivePrincipalMonths: 34,
  },
  {
    name: "$1,000 at 12% paying $10.01",
    balanceCents: 100_000n,
    aprBasisPoints: 1200,
    paymentCents: 1_001n,
    months: 703,
    totalInterestCents: 603_072n,
    totalPaidCents: 703_072n,
    payoffDate: "2085-05-22",
    naivePrincipalMonths: 100,
  },
] as const;

describe("estimatePayoff", () => {
  it("matches an independent amortization to the cent and the month", () => {
    expect(PAYING).toHaveLength(5);
    for (const debt of PAYING) {
      const reference = referenceSchedule(
        debt.balanceCents,
        debt.aprBasisPoints,
        debt.paymentCents,
      );
      expect(reference.months, debt.name).toBe(debt.months);
      expect(reference.totalInterestCents, debt.name).toBe(
        debt.totalInterestCents,
      );
      expect(reference.totalPaidCents, debt.name).toBe(debt.totalPaidCents);

      const estimate = estimatePayoff({
        balanceCents: debt.balanceCents,
        aprBasisPoints: debt.aprBasisPoints,
        paymentCents: debt.paymentCents,
        asOfDate: AS_OF,
      });
      expect(estimate.status, debt.name).toBe("pays_off");
      if (estimate.status !== "pays_off") continue;
      expect(estimate.months, debt.name).toBe(reference.months);
      expect(estimate.totalInterestCents, debt.name).toBe(
        reference.totalInterestCents,
      );
      expect(estimate.totalPaidCents, debt.name).toBe(reference.totalPaidCents);
      expect(estimate.payoffDate, debt.name).toBe(debt.payoffDate);
      expect(estimate.assumptions.join(" ")).toMatch(/projection/i);
    }
  });

  it("does not treat the full payment as principal when the APR is above zero", () => {
    for (const debt of PAYING) {
      if (debt.aprBasisPoints === 0) continue;
      const interest = monthlyInterestCents(
        debt.balanceCents,
        debt.aprBasisPoints,
      );
      expect(interest, debt.name).toBeGreaterThan(0n);
      const principal = debt.paymentCents - interest;
      expect(principal, debt.name).toBeGreaterThan(0n);
      expect(principal, debt.name).toBeLessThan(debt.paymentCents);

      const estimate = estimatePayoff({
        balanceCents: debt.balanceCents,
        aprBasisPoints: debt.aprBasisPoints,
        paymentCents: debt.paymentCents,
        asOfDate: AS_OF,
      });
      expect(estimate.status).toBe("pays_off");
      if (estimate.status !== "pays_off") continue;
      expect(estimate.months, debt.name).toBeGreaterThan(
        debt.naivePrincipalMonths,
      );
      expect(estimate.totalInterestCents, debt.name).toBeGreaterThan(0n);
      expect(estimate.totalPaidCents, debt.name).toBe(
        debt.balanceCents + estimate.totalInterestCents,
      );
    }
  });

  it("reports a payment that does not cover interest as never paying off", () => {
    const short = estimatePayoff({
      balanceCents: 1_000_000n,
      aprBasisPoints: 2499,
      paymentCents: 2_500n,
      asOfDate: AS_OF,
    });
    expect(monthlyInterestCents(1_000_000n, 2499)).toBe(20_825n);
    expect(short).toEqual({
      status: "never",
      reason: "payment_does_not_cover_interest",
      monthlyInterestCents: 20_825n,
      assumptions: expect.any(Array),
    });
    expect(short).not.toHaveProperty("payoffDate");
    expect(short).not.toHaveProperty("months");

    const exact = estimatePayoff({
      balanceCents: 100_000n,
      aprBasisPoints: 2400,
      paymentCents: 2_000n,
      asOfDate: AS_OF,
    });
    expect(exact.status).toBe("never");
    if (exact.status !== "never") return;
    expect(exact.reason).toBe("payment_does_not_cover_interest");
    expect(exact.monthlyInterestCents).toBe(2_000n);
    expect(exact).not.toHaveProperty("payoffDate");
  });

  it("has nothing to estimate once the balance is zero", () => {
    expect(
      estimatePayoff({
        balanceCents: 0n,
        aprBasisPoints: 1999,
        paymentCents: 0n,
        asOfDate: AS_OF,
      }).status,
    ).toBe("paid");
  });
});
