import {
  LAST_DAY_OF_MONTH,
  isThreePaycheckMonth,
  nextPaycheck,
  upcomingPaychecks,
  type PayScheduleRecord,
  type WeekendRule,
} from "@/domain/paychecks/schedule";
import { formatIsoMonth } from "@/lib/dates/format";
import { formatUtcDate, monthBounds, parseUtcDate } from "@/lib/dates/utc";
import { formatCents } from "@/lib/money/format";
import type {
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

/** "Fri, Oct 23, 2026". Formatted in UTC so the calendar day never shifts. */
export function formatPayday(isoDate: string): string {
  return parseUtcDate(isoDate).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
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

/**
 * The Paychecks screen. `today` is the user's calendar date. Every date and
 * total here is a projection from the schedules: expected pay, never
 * received cash (rules.md Paychecks #4).
 */
export function buildPaychecksViewModel(
  records: readonly PayScheduleRecord[],
  today: string,
): PaychecksViewModel {
  const active = records.filter((schedule) => schedule.isActive);
  const names = new Map(records.map((s) => [s.id, s.name]));

  const schedules: PayScheduleView[] = [...records]
    .sort((a, b) => Number(b.isActive) - Number(a.isActive))
    .map((schedule) => {
      const next = schedule.isActive ? nextPaycheck([schedule], today) : null;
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

  const span = monthsFrom(today, UPCOMING_MONTHS);
  const last = span[span.length - 1]!;
  const through = formatUtcDate(monthBounds(last.year, last.month).end);
  const paychecks = upcomingPaychecks(active, today, through);

  const months: UpcomingMonthView[] = span.map(({ year, month }) => {
    const key = `${year}-${String(month).padStart(2, "0")}`;
    const inMonth = paychecks.filter((p) => p.expectedOn.startsWith(key));
    const total = inMonth.reduce((sum, p) => sum + p.expectedAmountCents, 0n);
    return {
      month: key,
      monthLabel: formatIsoMonth(`${key}-01`),
      paydays: inMonth.map((p) => ({
        key: `${p.scheduleId}:${p.expectedOn}`,
        dateLabel: formatPayday(p.expectedOn),
        scheduleName: names.get(p.scheduleId) ?? "",
        amountLabel: formatCents(p.expectedAmountCents),
      })),
      totalLabel: `${formatCents(total)} expected`,
      threePaycheckSchedules: active
        .filter((s) => isThreePaycheckMonth(s, year, month))
        .map((s) => s.name),
    };
  });

  const next = nextPaycheck(active, today);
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
  };
}
