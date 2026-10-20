import { describe, expect, it } from "vitest";
import type { PayScheduleRecord } from "@/domain/paychecks/schedule";
import {
  buildPaychecksViewModel,
  dayOfMonthLabel,
  emptyPayScheduleForm,
} from "@/features/paychecks";

// Synthetic schedules. 2026-10-19 is a Monday.
const TODAY = "2026-10-19";

const biweekly: PayScheduleRecord = {
  id: "b",
  name: "Main job",
  cadence: "biweekly",
  anchorDate: "2026-10-02",
  payDay: null,
  secondPayDay: null,
  weekendRule: "none",
  amountCents: 185_075n,
  isActive: true,
};

const semimonthly: PayScheduleRecord = {
  id: "s",
  name: "Side work",
  cadence: "semimonthly",
  anchorDate: "2026-01-01",
  payDay: 15,
  secondPayDay: 31,
  weekendRule: "previous_business_day",
  amountCents: 40_000n,
  isActive: true,
};

describe("buildPaychecksViewModel", () => {
  it("describes each schedule and its next payday", () => {
    const model = buildPaychecksViewModel([biweekly, semimonthly], TODAY);

    expect(model.schedules[0]).toMatchObject({
      name: "Main job",
      amountLabel: "$1,850.75",
      cadenceLabel: "Every two weeks",
      weekendLabel: null,
      nextLabel: "Next payday Fri, Oct 30, 2026",
      // Oct 2, 16, 30.
      threePaycheckLabel: "Three paychecks in October 2026",
    });
    expect(model.schedules[1]).toMatchObject({
      cadenceLabel: "Twice a month · the 15th and last day",
      weekendLabel: "Weekend paydays move to the Friday before",
      // Oct 31 is a Saturday.
      nextLabel: "Next payday Fri, Oct 30, 2026",
      threePaycheckLabel: null,
    });
  });

  it("picks the earliest next payday across schedules", () => {
    const model = buildPaychecksViewModel([semimonthly, biweekly], TODAY);
    expect(model.next).toEqual({
      dateLabel: "Fri, Oct 30, 2026",
      amountLabel: "$400.00",
      scheduleName: "Side work",
    });
  });

  it("lists upcoming paydays for three months, with expected totals", () => {
    const model = buildPaychecksViewModel([biweekly, semimonthly], TODAY);

    expect(model.months.map((m) => m.monthLabel)).toEqual([
      "October 2026",
      "November 2026",
      "December 2026",
    ]);
    const [october, november] = model.months;
    // Only paydays from today on: Oct 30 twice.
    expect(october!.paydays.map((p) => p.dateLabel)).toEqual([
      "Fri, Oct 30, 2026",
      "Fri, Oct 30, 2026",
    ]);
    expect(october!.totalLabel).toBe("$2,250.75 expected");
    expect(october!.threePaycheckSchedules).toEqual(["Main job"]);
    // Nov 13, 27 (biweekly); Nov 13 (15th, a Sunday → Friday), Nov 30.
    expect(november!.paydays.map((p) => p.scheduleName)).toEqual([
      "Main job",
      "Side work",
      "Main job",
      "Side work",
    ]);
    expect(november!.totalLabel).toBe("$4,501.50 expected");
  });

  it("leaves paused schedules out of every date and total", () => {
    const model = buildPaychecksViewModel(
      [{ ...biweekly, isActive: false }],
      TODAY,
    );
    expect(model.next).toBeNull();
    expect(model.schedules[0]).toMatchObject({
      isActive: false,
      nextLabel: null,
      threePaycheckLabel: null,
    });
    expect(model.months.every((m) => m.paydays.length === 0)).toBe(true);
  });

  it("lists active schedules before paused ones", () => {
    const model = buildPaychecksViewModel(
      [{ ...biweekly, isActive: false }, semimonthly],
      TODAY,
    );
    expect(model.schedules.map((s) => s.name)).toEqual([
      "Side work",
      "Main job",
    ]);
  });

  it("starts the edit form from the saved schedule", () => {
    const model = buildPaychecksViewModel([biweekly, semimonthly], TODAY);
    expect(model.schedules[0]!.form).toEqual({
      id: "b",
      name: "Main job",
      cadence: "biweekly",
      amountCents: 185_075n,
      anchorDate: "2026-10-02",
      payDay: emptyPayScheduleForm().payDay,
      secondPayDay: emptyPayScheduleForm().secondPayDay,
      weekendRule: "previous_business_day",
    });
    expect(model.schedules[1]!.form).toMatchObject({
      anchorDate: "",
      payDay: 15,
      secondPayDay: 31,
    });
  });
});

describe("dayOfMonthLabel", () => {
  it.each([
    [1, "1st"],
    [2, "2nd"],
    [3, "3rd"],
    [4, "4th"],
    [11, "11th"],
    [12, "12th"],
    [13, "13th"],
    [21, "21st"],
    [22, "22nd"],
    [23, "23rd"],
    [30, "30th"],
    [31, "last day"],
  ])("%i → %s", (day, label) => {
    expect(dayOfMonthLabel(day)).toBe(label);
  });
});
