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
    // Both pay on Oct 30; a tie goes to the schedule with the lower id,
    // whatever order the schedules arrive in.
    const expected = {
      dateLabel: "Fri, Oct 30, 2026",
      amountLabel: "$1,850.75",
      scheduleName: "Main job",
    };
    expect(
      buildPaychecksViewModel([semimonthly, biweekly], TODAY).next,
    ).toEqual(expected);
    expect(
      buildPaychecksViewModel([biweekly, semimonthly], TODAY).next,
    ).toEqual(expected);
  });

  it("skips a payday already marked received, here and per schedule", () => {
    const model = buildPaychecksViewModel([biweekly], TODAY, [
      {
        id: "r",
        scheduleId: "b",
        expectedOn: "2026-10-30",
        expectedAmountCents: 185_075n,
        status: "received",
        receivedOn: "2026-10-29",
        actualAmountCents: 185_075n,
      },
    ]);
    expect(model.next?.dateLabel).toBe("Fri, Nov 13, 2026");
    expect(model.schedules[0]!.nextLabel).toBe("Next payday Fri, Nov 13, 2026");
  });

  it("lists recent paydays newest first, markable and with what happened", () => {
    const model = buildPaychecksViewModel([biweekly], TODAY, [
      {
        id: "r",
        scheduleId: "b",
        expectedOn: "2026-10-02",
        expectedAmountCents: 185_075n,
        status: "received",
        receivedOn: "2026-10-01",
        actualAmountCents: 184_250n,
      },
    ]);
    // The schedule's first payday is Oct 2, so nothing earlier is listed.
    expect(model.recent.map((p) => [p.dateLabel, p.status])).toEqual([
      ["Fri, Oct 16, 2026", "expected"],
      ["Fri, Oct 2, 2026", "received"],
    ]);
    expect(model.recent[0]).toMatchObject({
      outcomeLabel: null,
      undo: null,
      mark: {
        scheduleId: "b",
        expectedOn: "2026-10-16",
        expectedAmountCents: 185_075n,
        defaultReceivedOn: "2026-10-16",
        latestReceivedOn: TODAY,
      },
    });
    expect(model.recent[1]).toMatchObject({
      outcomeLabel: "Received Thu, Oct 1, 2026",
      amountLabel: "$1,842.50",
      undo: { scheduleId: "b", expectedOn: "2026-10-02" },
    });
  });

  it("lets a payday up to a week ahead be marked, defaulting to today", () => {
    const model = buildPaychecksViewModel([biweekly], "2026-10-26");
    const october = model.months[0]!;
    expect(october.paydays[0]!.mark).toMatchObject({
      expectedOn: "2026-10-30",
      defaultReceivedOn: "2026-10-26",
    });
    expect(model.months[1]!.paydays[0]!.mark).toBeNull();
  });

  it("shows received pay apart from what's still expected", () => {
    const model = buildPaychecksViewModel([biweekly], "2026-10-30", [
      {
        id: "r",
        scheduleId: "b",
        expectedOn: "2026-10-30",
        expectedAmountCents: 185_075n,
        status: "received",
        receivedOn: "2026-10-30",
        actualAmountCents: 180_000n,
      },
    ]);
    expect(model.months[0]!.totalLabel).toBe(
      "$0.00 expected · $1,800.00 received",
    );
  });

  it("keeps a skipped payday out of the expected total", () => {
    const model = buildPaychecksViewModel([biweekly], "2026-10-30", [
      {
        id: "k",
        scheduleId: "b",
        expectedOn: "2026-10-30",
        expectedAmountCents: 185_075n,
        status: "skipped",
        receivedOn: null,
        actualAmountCents: null,
      },
    ]);
    expect(model.months[0]!.totalLabel).toBe("$0.00 expected");
    expect(model.months[0]!.paydays[0]).toMatchObject({
      outcomeLabel: "Skipped",
      undo: { scheduleId: "b", expectedOn: "2026-10-30" },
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

describe("buildPaychecksViewModel: the bills each paycheck covers", () => {
  const rent = {
    id: "rent",
    name: "Rent",
    frequency: "monthly" as const,
    dueDay: 1,
    dueMonth: null,
    amountCents: 150_000n,
    amountKind: "fixed" as const,
    paymentAccountId: null,
    isEssential: true,
    isAutopay: false,
    isCommitted: true,
    isActive: true,
    strategy: "before_due" as const,
    scheduleId: null,
  };

  it("lists a payday's bills and what's left after them", () => {
    const model = buildPaychecksViewModel([biweekly], TODAY, [], [rent]);
    const oct30 = model.months[0]!.paydays[0]!;
    expect(oct30).toMatchObject({
      dateLabel: "Fri, Oct 30, 2026",
      covers: [
        {
          key: "rent:2026-11-01",
          label: "Rent, due Sun, Nov 1, 2026",
          amountLabel: "$1,500.00",
        },
      ],
      leftLabel: "$350.75 left after bills",
      overAssigned: false,
    });
    // Nov 13 covers nothing; Nov 27 covers December's rent.
    expect(model.months[1]!.paydays.map((p) => p.covers.length)).toEqual([
      0, 1,
    ]);
  });

  it("warns when the bills exceed the paycheck", () => {
    const model = buildPaychecksViewModel(
      [biweekly],
      TODAY,
      [],
      [{ ...rent, amountCents: 200_000n }],
    );
    expect(model.months[0]!.paydays[0]).toMatchObject({
      leftLabel: "Bills exceed it by $149.25",
      overAssigned: true,
    });
  });

  it("counts what arrived on a received paycheck", () => {
    const model = buildPaychecksViewModel(
      [biweekly],
      "2026-10-30",
      [
        {
          id: "r",
          scheduleId: "b",
          expectedOn: "2026-10-30",
          expectedAmountCents: 185_075n,
          status: "received",
          receivedOn: "2026-10-30",
          actualAmountCents: 160_000n,
        },
      ],
      [rent],
    );
    expect(model.months[0]!.paydays[0]!.leftLabel).toBe(
      "$100.00 left after bills",
    );
  });

  it("moves a skipped payday's bills to the one before it", () => {
    const model = buildPaychecksViewModel(
      [biweekly],
      TODAY,
      [
        {
          id: "k",
          scheduleId: "b",
          expectedOn: "2026-10-30",
          expectedAmountCents: 185_075n,
          status: "skipped",
          receivedOn: null,
          actualAmountCents: null,
        },
      ],
      [rent],
    );
    expect(model.months[0]!.paydays[0]!.covers).toEqual([]);
    expect(model.recent[0]).toMatchObject({
      dateLabel: "Fri, Oct 16, 2026",
      leftLabel: "$350.75 left after bills",
    });
  });
});
