import { describe, expect, it } from "vitest";
import { projectNonDebtGoalTrajectory } from "@/domain/goals/goal-trajectory";
import { calculateRequiredMonthlyAllocation } from "@/domain/goals/required-monthly-allocation";

/** Synthetic goal; amounts are illustrative only. */
const base = {
  targetCents: 120_000n,
  currentCents: 20_000n,
  asOfDate: "2026-08-22",
};

describe("calculateRequiredMonthlyAllocation", () => {
  it("spreads what remains across the contributions before the target date", () => {
    // Sep 22 … Jan 22 are five monthly contributions on or before Feb 1.
    expect(
      calculateRequiredMonthlyAllocation({ ...base, targetDate: "2027-02-01" }),
    ).toEqual({
      status: "required",
      requiredMonthlyCents: 20_000n,
      months: 5,
      remainingCents: 100_000n,
    });
  });

  it("does not count a contribution that would land after the target date", () => {
    // Jan 22 is after Jan 15, so only four contributions count.
    expect(
      calculateRequiredMonthlyAllocation({ ...base, targetDate: "2027-01-15" }),
    ).toMatchObject({ months: 4, requiredMonthlyCents: 25_000n });
  });

  it("counts a contribution that lands exactly on the target date", () => {
    expect(
      calculateRequiredMonthlyAllocation({ ...base, targetDate: "2027-01-22" }),
    ).toMatchObject({ months: 5 });
  });

  it("rounds up to the cent so the amount is never short", () => {
    const result = calculateRequiredMonthlyAllocation({
      ...base,
      targetCents: 20_100n,
      currentCents: 0n,
      targetDate: "2026-11-22",
    });

    // 20,100 / 3 = 6,700 exactly; 20,101 / 3 must round up.
    expect(result).toMatchObject({ months: 3, requiredMonthlyCents: 6_700n });
    expect(
      calculateRequiredMonthlyAllocation({
        ...base,
        targetCents: 20_101n,
        currentCents: 0n,
        targetDate: "2026-11-22",
      }),
    ).toMatchObject({ requiredMonthlyCents: 6_701n });
  });

  it("handles month-end dates the same way the projection does", () => {
    // Jan 31 + 1 month is Feb 28, which is on or before Feb 28.
    expect(
      calculateRequiredMonthlyAllocation({
        targetCents: 10_000n,
        currentCents: 0n,
        asOfDate: "2026-01-31",
        targetDate: "2026-02-28",
      }),
    ).toMatchObject({ months: 1, requiredMonthlyCents: 10_000n });
  });

  it("says the goal is funded when nothing remains", () => {
    expect(
      calculateRequiredMonthlyAllocation({
        ...base,
        currentCents: 150_000n,
        targetDate: "2027-02-01",
      }),
    ).toEqual({ status: "funded" });
  });

  it("gives no single amount without a target date", () => {
    expect(
      calculateRequiredMonthlyAllocation({ ...base, targetDate: null }),
    ).toEqual({ status: "no_target_date", remainingCents: 100_000n });
  });

  it("reports a target date that has already passed", () => {
    expect(
      calculateRequiredMonthlyAllocation({ ...base, targetDate: "2026-08-21" }),
    ).toEqual({ status: "target_date_passed", remainingCents: 100_000n });
  });

  it.each([
    ["later this month", "2026-08-31"],
    ["today", "2026-08-22"],
    ["the day before the first contribution", "2026-09-21"],
  ])(
    "asks for the whole remainder when the target date is %s",
    (_label, targetDate) => {
      expect(
        calculateRequiredMonthlyAllocation({ ...base, targetDate }),
      ).toEqual({ status: "due_within_a_month", remainingCents: 100_000n });
    },
  );

  it.each([
    ["2026-09-22", 120_000n, 0n],
    ["2027-02-01", 120_000n, 20_000n],
    ["2027-08-15", 999_999n, 1n],
    ["2030-03-31", 5_000_000n, 125_000n],
  ])(
    "is the inverse of the projection (target %s)",
    (targetDate, targetCents, currentCents) => {
      const required = calculateRequiredMonthlyAllocation({
        targetCents,
        currentCents,
        asOfDate: "2026-08-22",
        targetDate,
      });
      if (required.status !== "required") {
        throw new Error(`expected a required amount, got ${required.status}`);
      }

      // A bucket set to the required amount projects on track…
      const atRequired = projectNonDebtGoalTrajectory({
        targetCents,
        currentCents,
        recurringCommittedCents: required.requiredMonthlyCents,
        asOfDate: "2026-08-22",
        targetDate,
      });
      expect(atRequired.status).toBe("on_track");

      // …and a cent less a month does not finish in the same number of months.
      const justShort = projectNonDebtGoalTrajectory({
        targetCents,
        currentCents,
        recurringCommittedCents: required.requiredMonthlyCents - 1n,
        asOfDate: "2026-08-22",
        targetDate,
      });
      if (required.requiredMonthlyCents > 1n) {
        expect(justShort.monthsRemaining).toBeGreaterThanOrEqual(
          required.months,
        );
      }
    },
  );
});
