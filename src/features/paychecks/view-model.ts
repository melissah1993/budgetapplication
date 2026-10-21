import {
  LAST_DAY_OF_MONTH,
  isThreePaycheckMonth,
  upcomingPaychecks,
  type PayScheduleRecord,
  type WeekendRule,
} from "@/domain/paychecks/schedule";
import {
  formatIsoDateWithWeekday as formatPayday,
  formatIsoMonthDay,
  formatIsoMonth,
} from "@/lib/dates/format";
import {
  addDays,
  formatUtcDate,
  monthBounds,
  parseUtcDate,
} from "@/lib/dates/utc";
import {
  nextOpenPaycheck,
  paycheckInstances,
  type PaycheckInstance,
  type PaycheckRecord,
} from "@/domain/paychecks/received";
import { formatCents } from "@/lib/money/format";
import {
  LOOKBACK_DAYS,
  fundBills,
  type FundedBill,
  type PaydayFunding,
} from "@/domain/cash-flow/bill-funding";
import type {
  PaydayView,
  PayScheduleFormValues,
  PayScheduleView,
  PaychecksViewModel,
  UpcomingMonthView,
} from "./types";

export const PAYCHECKS_DESCRIPTION =
  "When you're paid and how much you take home. Upcoming paydays are projected from your schedules and end Safe to Spend's horizon.";

/** Upcoming paydays are listed for this month and the next two. */
export const UPCOMING_MONTHS = 3;

export const CADENCE_OPTIONS = [
  { value: "biweekly", label: "Every two weeks" },
  { value: "semimonthly", label: "Twice a month" },
  { value: "monthly", label: "Once a month" },
] as const;

export const WEEKEND_OPTIONS: readonly { value: WeekendRule; label: string }[] =
  [
    { value: "previous_business_day", label: "Paid the Friday before" },
    { value: "next_business_day", label: "Paid the Monday after" },
    { value: "none", label: "Paid on the weekend day" },
  ];

const WEEKEND_LABELS: Record<WeekendRule, string | null> = {
  previous_business_day: "Weekend paydays move to the Friday before",
  next_business_day: "Weekend paydays move to the Monday after",
  none: null,
};

/** "1st", "22nd", or "last day" for 31. */
export function dayOfMonthLabel(day: number): string {
  if (day >= LAST_DAY_OF_MONTH) return "last day";
  const teen = day % 100 >= 11 && day % 100 <= 13;
  const suffix = teen
    ? "th"
    : (({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ??
      "th");
  return `${day}${suffix}`;
}

function cadenceLabel(schedule: PayScheduleRecord): string {
  if (schedule.cadence === "biweekly") return "Every two weeks";
  const first = dayOfMonthLabel(schedule.payDay ?? 1);
  if (schedule.cadence === "monthly") return `Once a month · the ${first}`;
  const second = dayOfMonthLabel(schedule.secondPayDay ?? LAST_DAY_OF_MONTH);
  return `Twice a month · the ${first} and ${second}`;
}

export function emptyPayScheduleForm(): PayScheduleFormValues {
  return {
    id: null,
    name: "",
    cadence: "biweekly",
    amountCents: null,
    anchorDate: "",
    payDay: 15,
    secondPayDay: LAST_DAY_OF_MONTH,
    weekendRule: "previous_business_day",
  };
}

function formValues(schedule: PayScheduleRecord): PayScheduleFormValues {
  const blank = emptyPayScheduleForm();
  return {
    id: schedule.id,
    name: schedule.name,
    cadence: schedule.cadence,
    amountCents: schedule.amountCents,
    anchorDate: schedule.cadence === "biweekly" ? schedule.anchorDate : "",
    payDay: schedule.payDay ?? blank.payDay,
    secondPayDay: schedule.secondPayDay ?? blank.secondPayDay,
    weekendRule:
      schedule.cadence === "biweekly"
        ? blank.weekendRule
        : schedule.weekendRule,
  };
}

function monthsFrom(today: string, count: number) {
  const [year, month] = today.split("-").map(Number) as [number, number];
  return Array.from({ length: count }, (_, i) => {
    const index = year * 12 + (month - 1) + i;
    return { year: Math.floor(index / 12), month: (index % 12) + 1 };
  });
}

/** The next three-paycheck month within twelve months, for biweekly pay. */
function nextThreePaycheckMonth(
  schedule: PayScheduleRecord,
  today: string,
): string | null {
  if (schedule.cadence !== "biweekly") return null;
  for (const { year, month } of monthsFrom(today, 12)) {
    if (isThreePaycheckMonth(schedule, year, month)) {
      return formatIsoMonth(`${year}-${String(month).padStart(2, "0")}-01`);
    }
  }
  return null;
}

/** Paydays from this many days back can be marked or reviewed. */
export const RECENT_DAYS = 35;
/** Early deposits: a payday this many days ahead can be marked received. */
export const MARK_AHEAD_DAYS = 7;

const shift = (date: string, days: number) =>
  formatUtcDate(addDays(parseUtcDate(date), days));

/** What a payday covers, and what's left of it (rules.md Paychecks #6, #7). */
function coverage(
  funding: PaydayFunding | undefined,
  instance: PaycheckInstance,
): Pick<PaydayView, "covers" | "leftLabel" | "overAssigned"> {
  if (!funding || funding.bills.length === 0 || instance.status === "skipped") {
    return { covers: [], leftLabel: null, overAssigned: false };
  }
  // What arrived, once it has; otherwise what's expected.
  const pay =
    instance.status === "received"
      ? instance.actualAmountCents!
      : instance.expectedAmountCents;
  const left = pay - funding.assignedCents;
  return {
    covers: funding.bills.map((b) => ({
      key: `${b.billId}:${b.dueOn}`,
      label: `${b.name}, due ${formatIsoMonthDay(b.dueOn)}`,
      amountLabel: formatCents(b.amountCents),
    })),
    leftLabel:
      left < 0n
        ? `Bills exceed it by ${formatCents(-left)}`
        : `${formatCents(left)} left after bills`,
    overAssigned: left < 0n,
  };
}

/** The paydays whose records the Paychecks screen reads. */
export function paycheckRecordWindow(today: string): {
  from: string;
  to: string;
} {
  const span = monthsFrom(today, UPCOMING_MONTHS);
  const last = span[span.length - 1]!;
  return {
    from: shift(today, -RECENT_DAYS),
    to: formatUtcDate(monthBounds(last.year, last.month).end),
  };
}

/**
 * The Paychecks screen. `today` is the user's calendar date. Dates and
 * expected totals are projections from the schedules; only pay marked
 * received is shown as having arrived (rules.md Paychecks #4).
 */
export function buildPaychecksViewModel(
  records: readonly PayScheduleRecord[],
  today: string,
  paychecks: readonly PaycheckRecord[] = [],
  bills: readonly FundedBill[] = [],
): PaychecksViewModel {
  const active = records.filter((schedule) => schedule.isActive);
  const names = new Map(records.map((s) => [s.id, s.name]));
  const window = paycheckRecordWindow(today);
  // Far enough ahead to find each schedule's next open payday.
  const horizon = active.reduce(
    (latest, s) => (s.anchorDate > latest ? s.anchorDate : latest),
    window.to,
  );
  const projected = upcomingPaychecks(active, window.from, shift(horizon, 70));
  const instances = paycheckInstances(projected, paychecks);
  const markFrom = window.from;
  const markTo = shift(today, MARK_AHEAD_DAYS);
  // Bills due up to five weeks past the window can fall on its paydays.
  const funding = new Map(
    fundBills({
      bills: bills.filter((bill) => bill.isActive),
      schedules: active,
      records: paychecks,
      fromDate: window.from,
      toDate: shift(window.to, LOOKBACK_DAYS),
    }).paydays.map((p) => [`${p.scheduleId}:${p.payday}`, p]),
  );

  const toView = (i: PaycheckInstance): PaydayView => {
    const scheduleName = names.get(i.scheduleId) ?? "Removed schedule";
    const dateLabel = formatPayday(i.expectedOn);
    const markable =
      active.some((s) => s.id === i.scheduleId) &&
      i.expectedOn >= markFrom &&
      i.expectedOn <= markTo;
    return {
      key: `${i.scheduleId}:${i.expectedOn}`,
      dateLabel,
      scheduleName,
      // What arrived, once it has; otherwise what's expected.
      amountLabel: formatCents(
        i.status === "received" ? i.actualAmountCents! : i.expectedAmountCents,
      ),
      status: i.status,
      outcomeLabel:
        i.status === "received"
          ? `Received ${formatPayday(i.receivedOn!)}`
          : i.status === "skipped"
            ? "Skipped"
            : null,
      mark: markable
        ? {
            scheduleId: i.scheduleId,
            expectedOn: i.expectedOn,
            dateLabel,
            scheduleName,
            expectedAmountCents: i.expectedAmountCents,
            defaultReceivedOn: i.expectedOn <= today ? i.expectedOn : today,
            latestReceivedOn: today,
          }
        : null,
      undo:
        i.recordId !== null
          ? { scheduleId: i.scheduleId, expectedOn: i.expectedOn }
          : null,
      ...coverage(funding.get(`${i.scheduleId}:${i.expectedOn}`), i),
    };
  };

  const schedules: PayScheduleView[] = [...records]
    .sort((a, b) => Number(b.isActive) - Number(a.isActive))
    .map((schedule) => {
      const next = schedule.isActive
        ? nextOpenPaycheck(
            projected.filter((p) => p.scheduleId === schedule.id),
            paychecks,
            today,
          )
        : null;
      const threeMonth = schedule.isActive
        ? nextThreePaycheckMonth(schedule, today)
        : null;
      return {
        id: schedule.id,
        name: schedule.name,
        amountLabel: formatCents(schedule.amountCents),
        cadenceLabel: cadenceLabel(schedule),
        weekendLabel:
          schedule.cadence === "biweekly"
            ? null
            : WEEKEND_LABELS[schedule.weekendRule],
        nextLabel: next ? `Next payday ${formatPayday(next.expectedOn)}` : null,
        threePaycheckLabel: threeMonth
          ? `Three paychecks in ${threeMonth}`
          : null,
        isActive: schedule.isActive,
        form: formValues(schedule),
      };
    });

  const upcoming = instances.filter(
    (i) => i.expectedOn >= today && i.expectedOn <= window.to,
  );
  const months: UpcomingMonthView[] = monthsFrom(today, UPCOMING_MONTHS).map(
    ({ year, month }) => {
      const key = `${year}-${String(month).padStart(2, "0")}`;
      const inMonth = upcoming.filter((i) => i.expectedOn.startsWith(key));
      const expected = inMonth
        .filter((i) => i.status === "expected")
        .reduce((sum, i) => sum + i.expectedAmountCents, 0n);
      const received = inMonth
        .filter((i) => i.status === "received")
        .reduce((sum, i) => sum + i.actualAmountCents!, 0n);
      return {
        month: key,
        monthLabel: formatIsoMonth(`${key}-01`),
        paydays: inMonth.map(toView),
        totalLabel:
          received > 0n
            ? `${formatCents(expected)} expected · ${formatCents(received)} received`
            : `${formatCents(expected)} expected`,
        threePaycheckSchedules: active
          .filter((s) => isThreePaycheckMonth(s, year, month))
          .map((s) => s.name),
      };
    },
  );

  const recent = instances
    .filter((i) => i.expectedOn >= window.from && i.expectedOn < today)
    .reverse()
    .map(toView);

  const next = nextOpenPaycheck(projected, paychecks, today);
  return {
    schedules,
    next: next
      ? {
          dateLabel: formatPayday(next.expectedOn),
          amountLabel: formatCents(next.expectedAmountCents),
          scheduleName: names.get(next.scheduleId) ?? "",
        }
      : null,
    months,
    recent,
  };
}
