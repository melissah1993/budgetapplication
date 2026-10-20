import type { PaycheckInMonth, PaycheckScheduleInput } from "@/types/finance";
import {
  addDays,
  formatUtcDate,
  monthBounds,
  parseUtcDate,
} from "@/lib/dates/utc";

const BIWEEKLY_DAYS = 14;

export function detectThreePaycheckMonth(input: PaycheckScheduleInput): {
  paychecks: PaycheckInMonth[];
  isThreePaycheckMonth: boolean;
} {
  const anchor = parseUtcDate(input.anchorDate);
  const { start, end } = monthBounds(input.year, input.month);

  const paychecks: PaycheckInMonth[] = [];
  let cursor = new Date(anchor);

  while (cursor < start) {
    cursor = addDays(cursor, BIWEEKLY_DAYS);
  }

  while (cursor <= end) {
    if (cursor >= start) {
      paychecks.push({
        expectedOn: formatUtcDate(cursor),
        isThirdPaycheck: false,
      });
    }
    cursor = addDays(cursor, BIWEEKLY_DAYS);
  }

  if (paychecks.length >= 3) {
    paychecks[2].isThirdPaycheck = true;
  }

  return {
    paychecks,
    isThreePaycheckMonth: paychecks.length >= 3,
  };
}

export function daysUntilNextPaycheck(
  anchorDate: string,
  asOfDate: string,
): number {
  const anchor = parseUtcDate(anchorDate);
  const asOf = parseUtcDate(asOfDate);
  let next = new Date(anchor);

  while (next < asOf) {
    next = addDays(next, BIWEEKLY_DAYS);
  }

  return Math.round((next.getTime() - asOf.getTime()) / (1000 * 60 * 60 * 24));
}

/**
 * Pay schedules the app can project dates for (rules.md Paychecks #1).
 * Irregular and manual pay have no rhythm to project from.
 */
export const PROJECTED_CADENCES = [
  "biweekly",
  "semimonthly",
  "monthly",
] as const;
export type ProjectedCadence = (typeof PROJECTED_CADENCES)[number];

/** Where a payday that lands on a weekend is paid instead. */
export const WEEKEND_RULES = [
  "previous_business_day",
  "next_business_day",
  "none",
] as const;
export type WeekendRule = (typeof WEEKEND_RULES)[number];

/** A day of the month past its end (31 in April) means the month's last day. */
export const LAST_DAY_OF_MONTH = 31;

export interface PaySchedule {
  cadence: ProjectedCadence;
  /**
   * Biweekly: a payday, which sets the two-week rhythm. Every cadence: no
   * payday is projected before this date.
   */
  anchorDate: string;
  /** Semimonthly: the first payday of the month (1–28). Monthly: the payday. */
  payDay: number | null;
  /** Semimonthly only: the second payday, later than the first. */
  secondPayDay: number | null;
  weekendRule: WeekendRule;
}

/** A saved schedule, as the app reads it. */
export interface PayScheduleRecord extends PaySchedule {
  id: string;
  name: string;
  /** Expected net pay per paycheck (financial-domain.md: planning uses net). */
  amountCents: bigint;
  isActive: boolean;
}

export interface ScheduledPaycheck {
  scheduleId: string;
  /** The projected date, after any weekend adjustment. */
  expectedOn: string;
  expectedAmountCents: bigint;
}

const DAY_MS = 24 * 60 * 60 * 1000;
// A weekend adjustment moves a payday at most two days either way.
const WEEKEND_SLACK_DAYS = 3;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function onWeekend(date: Date, rule: WeekendRule): Date {
  const weekday = date.getUTCDay();
  if (rule === "none" || (weekday !== 0 && weekday !== 6)) return date;
  if (rule === "previous_business_day") {
    return addDays(date, weekday === 6 ? -1 : -2);
  }
  return addDays(date, weekday === 6 ? 2 : 1);
}

/** The scheduled (unadjusted) paydays from `start` through `end`, in order. */
function nominalPaydays(schedule: PaySchedule, start: Date, end: Date): Date[] {
  const anchor = parseUtcDate(schedule.anchorDate);
  const from = start < anchor ? anchor : start;
  const dates: Date[] = [];

  if (schedule.cadence === "biweekly") {
    const periods = Math.ceil(
      (from.getTime() - anchor.getTime()) / (BIWEEKLY_DAYS * DAY_MS),
    );
    for (
      let cursor = addDays(anchor, periods * BIWEEKLY_DAYS);
      cursor <= end;
      cursor = addDays(cursor, BIWEEKLY_DAYS)
    ) {
      dates.push(cursor);
    }
    return dates;
  }

  const days =
    schedule.cadence === "semimonthly"
      ? [schedule.payDay, schedule.secondPayDay]
      : [schedule.payDay];
  let year = from.getUTCFullYear();
  let month = from.getUTCMonth() + 1;
  while (Date.UTC(year, month - 1, 1) <= end.getTime()) {
    const last = daysInMonth(year, month);
    const seen = new Set<number>();
    for (const day of days) {
      if (day === null) continue;
      const clamped = Math.min(day, last);
      // Two days that clamp to the same date (the 30th and 31st in
      // February) are one payday, not two.
      if (seen.has(clamped)) continue;
      seen.add(clamped);
      const date = new Date(Date.UTC(year, month - 1, clamped));
      if (date >= from && date <= end) dates.push(date);
    }
    month += 1;
    if (month === 13) {
      month = 1;
      year += 1;
    }
  }
  return dates;
}

/**
 * Projected paydays from `fromDate` through `toDate` (inclusive), after
 * weekend adjustment. Dates come from the calendar, never a fixed count
 * per month (rules.md Paychecks #3). Holidays are not known, so a payday
 * on a bank holiday is shown on the holiday itself.
 */
export function paydaysBetween(
  schedule: PaySchedule,
  fromDate: string,
  toDate: string,
): string[] {
  const from = parseUtcDate(fromDate);
  const to = parseUtcDate(toDate);
  if (to < from) return [];

  return nominalPaydays(
    schedule,
    addDays(from, -WEEKEND_SLACK_DAYS),
    addDays(to, WEEKEND_SLACK_DAYS),
  )
    .map((date) => onWeekend(date, schedule.weekendRule))
    .filter((date) => date >= from && date <= to)
    .map(formatUtcDate);
}

/** Every payday in a calendar month, after weekend adjustment. */
export function paydaysInMonth(
  schedule: PaySchedule,
  year: number,
  month: number,
): string[] {
  const { start, end } = monthBounds(year, month);
  return paydaysBetween(schedule, formatUtcDate(start), formatUtcDate(end));
}

/**
 * A three-paycheck month: three biweekly paydays fall in it (rules.md
 * Paychecks #2–3). Other cadences pay a fixed number of times a month.
 */
export function isThreePaycheckMonth(
  schedule: PaySchedule,
  year: number,
  month: number,
): boolean {
  return (
    schedule.cadence === "biweekly" &&
    paydaysInMonth(schedule, year, month).length >= 3
  );
}

/**
 * Expected paychecks across schedules from `fromDate` through `toDate`,
 * earliest first. Expected, not received: nothing here is available cash
 * (rules.md Paychecks #4).
 */
export function upcomingPaychecks(
  schedules: readonly (PaySchedule & { id: string; amountCents: bigint })[],
  fromDate: string,
  toDate: string,
): ScheduledPaycheck[] {
  return schedules
    .flatMap((schedule) =>
      paydaysBetween(schedule, fromDate, toDate).map((expectedOn) => ({
        scheduleId: schedule.id,
        expectedOn,
        expectedAmountCents: schedule.amountCents,
      })),
    )
    .sort((a, b) =>
      a.expectedOn === b.expectedOn
        ? a.scheduleId.localeCompare(b.scheduleId)
        : a.expectedOn < b.expectedOn
          ? -1
          : 1,
    );
}

/**
 * The first expected paycheck on or after `onOrAfter`, across schedules;
 * null when there is none. A schedule that starts later still counts.
 */
export function nextPaycheck(
  schedules: readonly (PaySchedule & { id: string; amountCents: bigint })[],
  onOrAfter: string,
): ScheduledPaycheck | null {
  let best: ScheduledPaycheck | null = null;
  for (const schedule of schedules) {
    const start =
      schedule.anchorDate > onOrAfter ? schedule.anchorDate : onOrAfter;
    // Every cadence pays at least once in any 35 days, weekends included.
    const through = formatUtcDate(addDays(parseUtcDate(start), 35));
    const [first] = paydaysBetween(schedule, onOrAfter, through);
    if (first && (best === null || first < best.expectedOn)) {
      best = {
        scheduleId: schedule.id,
        expectedOn: first,
        expectedAmountCents: schedule.amountCents,
      };
    }
  }
  return best;
}
