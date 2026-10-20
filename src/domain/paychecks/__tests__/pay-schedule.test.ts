import { describe, expect, it } from "vitest";
import {
  isThreePaycheckMonth,
  nextPaycheck,
  paydaysBetween,
  paydaysInMonth,
  upcomingPaychecks,
  type PaySchedule,
} from "@/domain/paychecks/schedule";

// Synthetic schedules only. October 2026 starts on a Thursday.
const biweekly = (anchorDate: string): PaySchedule => ({
  cadence: "biweekly",
  anchorDate,
  payDay: null,
  secondPayDay: null,
  weekendRule: "none",
});

const semimonthly = (
  payDay: number,
  secondPayDay: number,
  weekendRule: PaySchedule["weekendRule"] = "none",
): PaySchedule => ({
  cadence: "semimonthly",
  anchorDate: "2026-01-01",
  payDay,
  secondPayDay,
  weekendRule,
});

const monthly = (
  payDay: number,
  weekendRule: PaySchedule["weekendRule"] = "none",
): PaySchedule => ({
  cadence: "monthly",
  anchorDate: "2026-01-01",
  payDay,
  secondPayDay: null,
  weekendRule,
});

describe("biweekly paydays", () => {
  it("steps fourteen days from the anchor", () => {
    expect(
      paydaysBetween(biweekly("2026-10-02"), "2026-10-01", "2026-11-15"),
    ).toEqual(["2026-10-02", "2026-10-16", "2026-10-30", "2026-11-13"]);
  });

  it("keeps the rhythm of an anchor in the past", () => {
    expect(
      // 630 days, 45 periods, after the anchor.
      paydaysBetween(biweekly("2025-01-10"), "2026-10-01", "2026-10-31"),
    ).toEqual(["2026-10-02", "2026-10-16", "2026-10-30"]);
  });

  it("projects nothing before an anchor in the future", () => {
    expect(
      paydaysBetween(biweekly("2026-10-16"), "2026-10-01", "2026-10-31"),
    ).toEqual(["2026-10-16", "2026-10-30"]);
  });

  it("returns nothing for an empty or reversed range", () => {
    expect(
      paydaysBetween(biweekly("2026-10-02"), "2026-10-03", "2026-10-15"),
    ).toEqual([]);
    expect(
      paydaysBetween(biweekly("2026-10-02"), "2026-10-31", "2026-10-01"),
    ).toEqual([]);
  });
});

describe("three-paycheck months come from actual dates", () => {
  // Criterion 3.2: at least three different anchor dates.
  it.each([
    ["2026-01-02", 2026, 1, true], // Jan 2, 16, 30
    ["2026-01-02", 2026, 2, false], // Feb 13, 27
    ["2026-01-02", 2026, 7, true], // Jul 3, 17, 31
    ["2026-01-09", 2026, 1, false], // Jan 9, 23
    ["2026-01-09", 2026, 5, true], // May 1, 15, 29
    ["2026-01-09", 2026, 10, true], // Oct 2, 16, 30
    ["2026-01-15", 2026, 1, false], // Jan 15, 29
    ["2026-01-15", 2026, 4, false], // Apr 9, 23
    ["2026-01-15", 2026, 7, true], // Jul 2, 16, 30
  ] as const)(
    "anchor %s: %i-%i is a three-paycheck month: %s",
    (anchor, year, month, expected) => {
      expect(isThreePaycheckMonth(biweekly(anchor), year, month)).toBe(
        expected,
      );
    },
  );

  it("lists the three paydays themselves", () => {
    expect(paydaysInMonth(biweekly("2026-01-15"), 2026, 7)).toEqual([
      "2026-07-02",
      "2026-07-16",
      "2026-07-30",
    ]);
  });

  it("never calls a semimonthly or monthly month a three-paycheck month", () => {
    expect(isThreePaycheckMonth(semimonthly(1, 15), 2026, 10)).toBe(false);
    expect(isThreePaycheckMonth(monthly(1), 2026, 10)).toBe(false);
  });
});

describe("semimonthly paydays", () => {
  it("pays on both days each month", () => {
    expect(
      paydaysBetween(semimonthly(1, 15), "2026-10-01", "2026-11-30"),
    ).toEqual(["2026-10-01", "2026-10-15", "2026-11-01", "2026-11-15"]);
  });

  it("treats the 31st as the last day of shorter months", () => {
    // Criterion 3.8's rule, applied to paydays.
    expect(
      paydaysBetween(semimonthly(15, 31), "2027-02-01", "2027-04-30"),
    ).toEqual([
      "2027-02-15",
      "2027-02-28",
      "2027-03-15",
      "2027-03-31",
      "2027-04-15",
      "2027-04-30",
    ]);
  });

  it("counts two days that land on the same date once", () => {
    expect(paydaysInMonth(semimonthly(28, 30), 2027, 2)).toEqual([
      "2027-02-28",
    ]);
  });
});

describe("monthly paydays", () => {
  it("falls on the last day of shorter months, never the next month", () => {
    expect(paydaysBetween(monthly(31), "2028-01-01", "2028-04-30")).toEqual([
      "2028-01-31",
      "2028-02-29",
      "2028-03-31",
      "2028-04-30",
    ]);
  });

  it("starts no earlier than the schedule's start date", () => {
    expect(
      paydaysBetween(
        { ...monthly(5), anchorDate: "2026-10-10" },
        "2026-10-01",
        "2026-12-31",
      ),
    ).toEqual(["2026-11-05", "2026-12-05"]);
  });
});

describe("weekend rules", () => {
  // 2026-11-01 and 2026-11-15 are Sundays; 2026-10-31 is a Saturday.
  it("moves a weekend payday to the Friday before", () => {
    expect(
      paydaysInMonth(semimonthly(1, 15, "previous_business_day"), 2026, 11),
    ).toEqual(["2026-11-13"]);
    // Nov 1 (Sunday) moved to Oct 30, which is in October.
    expect(
      paydaysInMonth(semimonthly(1, 15, "previous_business_day"), 2026, 10),
    ).toEqual(["2026-10-01", "2026-10-15", "2026-10-30"]);
  });

  it("moves a weekend payday to the Monday after", () => {
    expect(
      paydaysInMonth(semimonthly(1, 15, "next_business_day"), 2026, 11),
    ).toEqual(["2026-11-02", "2026-11-16"]);
  });

  it("leaves a weekend payday alone when asked", () => {
    expect(paydaysInMonth(semimonthly(1, 15, "none"), 2026, 11)).toEqual([
      "2026-11-01",
      "2026-11-15",
    ]);
  });

  it("includes a payday moved into the range from just outside it", () => {
    // Saturday Oct 31 → Friday Oct 30.
    expect(
      paydaysBetween(
        monthly(31, "previous_business_day"),
        "2026-10-30",
        "2026-10-30",
      ),
    ).toEqual(["2026-10-30"]);
  });
});

describe("across schedules", () => {
  const schedules = [
    { ...biweekly("2026-10-02"), id: "b", amountCents: 180_000n },
    { ...semimonthly(1, 15), id: "s", amountCents: 95_000n },
  ];

  it("lists expected paychecks in date order", () => {
    expect(upcomingPaychecks(schedules, "2026-10-01", "2026-10-20")).toEqual([
      {
        scheduleId: "s",
        expectedOn: "2026-10-01",
        expectedAmountCents: 95_000n,
      },
      {
        scheduleId: "b",
        expectedOn: "2026-10-02",
        expectedAmountCents: 180_000n,
      },
      {
        scheduleId: "s",
        expectedOn: "2026-10-15",
        expectedAmountCents: 95_000n,
      },
      {
        scheduleId: "b",
        expectedOn: "2026-10-16",
        expectedAmountCents: 180_000n,
      },
    ]);
  });

  it("finds the next paycheck, counting one due today", () => {
    expect(nextPaycheck(schedules, "2026-10-02")).toEqual({
      scheduleId: "b",
      expectedOn: "2026-10-02",
      expectedAmountCents: 180_000n,
    });
    expect(nextPaycheck(schedules, "2026-10-03")?.expectedOn).toBe(
      "2026-10-15",
    );
  });

  it("finds a schedule that starts months from now", () => {
    expect(
      nextPaycheck(
        [{ ...monthly(5), anchorDate: "2027-03-01", id: "m", amountCents: 1n }],
        "2026-10-01",
      )?.expectedOn,
    ).toBe("2027-03-05");
  });

  it("has no next paycheck without a schedule", () => {
    expect(nextPaycheck([], "2026-10-01")).toBeNull();
  });
});
