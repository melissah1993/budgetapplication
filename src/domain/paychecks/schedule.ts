import type { PaycheckInMonth, PaycheckScheduleInput } from "@/types/finance";
import {
  addDays,
  formatUtcDate,
  monthBounds,
  parseUtcDate,
} from "@/lib/dates/utc";

const BIWEEKLY_DAYS = 14;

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

  return Math.round(
    (next.getTime() - asOf.getTime()) / (1000 * 60 * 60 * 24),
  );
}
