import type { PaycheckInMonth, PaycheckScheduleInput } from "@/types/finance";
import { isoDateSchema } from "@/lib/validation/finance";

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const BIWEEKLY_DAYS = 14;

function parseUtcDate(isoDate: string): Date {
  isoDateSchema.parse(isoDate);
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function monthBounds(year: number, month: number): { start: Date; end: Date } {
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 0));
  return { start, end };
}

export function detectThreePaycheckMonth(
  input: PaycheckScheduleInput,
): {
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

  return Math.round((next.getTime() - asOf.getTime()) / MS_PER_DAY);
}
