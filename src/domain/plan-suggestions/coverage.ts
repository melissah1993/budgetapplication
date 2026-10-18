/**
 * Coverage and complete months (ONB-7; statement-onboarding.md §6.3).
 *
 * Averages are only fair over months every imported account covers fully:
 * a month that is missing the card statement would undercount spending.
 * Dates are the bank's calendar dates, compared as text; no timezone shift.
 */
import { daysBetweenIsoDates } from "@/lib/dates/utc";

/** The statement period the user confirmed for one account. */
export interface AccountCoverage {
  accountId: string;
  /** YYYY-MM-DD, inclusive. */
  start: string;
  /** YYYY-MM-DD, inclusive. */
  end: string;
}

/** "YYYY-MM" for a YYYY-MM-DD date. */
export function monthOf(isoDate: string): string {
  return isoDate.slice(0, 7);
}

function monthStart(month: string): string {
  return `${month}-01`;
}

function monthEnd(month: string): string {
  const [year, mon] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, "0")}`;
}

function nextMonth(month: string): string {
  const [year, mon] = month.split("-").map(Number) as [number, number];
  return mon === 12
    ? `${year + 1}-01`
    : `${year}-${String(mon + 1).padStart(2, "0")}`;
}

/** Every month from `first` to `last`, inclusive. */
export function monthsBetween(first: string, last: string): string[] {
  const months: string[] = [];
  for (let m = first; m <= last; m = nextMonth(m)) months.push(m);
  return months;
}

export interface CoverageMonths {
  /** Months every account covers from the 1st to the last day. */
  complete: string[];
  /** Months some account touches but that are not complete. */
  partial: string[];
}

export function coverageMonths(
  coverages: readonly AccountCoverage[],
): CoverageMonths {
  if (coverages.length === 0) return { complete: [], partial: [] };
  const first = coverages.map((c) => monthOf(c.start)).sort()[0]!;
  const last = coverages
    .map((c) => monthOf(c.end))
    .sort()
    .at(-1)!;

  const complete: string[] = [];
  const partial: string[] = [];
  for (const month of monthsBetween(first, last)) {
    const isComplete = coverages.every(
      (c) => c.start <= monthStart(month) && c.end >= monthEnd(month),
    );
    (isComplete ? complete : partial).push(month);
  }
  return { complete, partial };
}

/** Whole calendar months the coverage spans, for annual detection. */
export function coverageSpanMonths(
  coverages: readonly AccountCoverage[],
): number {
  if (coverages.length === 0) return 0;
  const start = coverages.map((c) => c.start).sort()[0]!;
  const end = coverages
    .map((c) => c.end)
    .sort()
    .at(-1)!;
  const [sy, sm] = start.split("-").map(Number) as [number, number];
  const [ey, em] = end.split("-").map(Number) as [number, number];
  return (ey - sy) * 12 + (em - sm) + 1;
}

export interface GapWarning {
  accountId: string;
  /** The last date with activity before the gap (or the coverage start). */
  from: string;
  /** The first date with activity after the gap (or the coverage end). */
  to: string;
  days: number;
}

export const GAP_MIN_WEEKLY_ROWS = 4;
export const GAP_MIN_DAYS = 20;

/**
 * An account that usually has at least four rows a week but shows a run of
 * 20 or more days with none: a statement may be missing.
 */
export function gapWarnings(
  coverages: readonly AccountCoverage[],
  rows: ReadonlyArray<{ accountId: string; occurredOn: string }>,
): GapWarning[] {
  const warnings: GapWarning[] = [];
  for (const coverage of coverages) {
    const dates = rows
      .filter((row) => row.accountId === coverage.accountId)
      .map((row) => row.occurredOn)
      .filter((date) => date >= coverage.start && date <= coverage.end)
      .sort();
    const spanDays = daysBetweenIsoDates(coverage.start, coverage.end) + 1;
    if (
      dates.length === 0 ||
      dates.length * 7 < GAP_MIN_WEEKLY_ROWS * spanDays
    ) {
      continue;
    }
    const points = [coverage.start, ...dates, coverage.end];
    let widest: GapWarning | null = null;
    for (let i = 1; i < points.length; i += 1) {
      const days = daysBetweenIsoDates(points[i - 1]!, points[i]!);
      if (days >= GAP_MIN_DAYS && (!widest || days > widest.days)) {
        widest = {
          accountId: coverage.accountId,
          from: points[i - 1]!,
          to: points[i]!,
          days,
        };
      }
    }
    if (widest) warnings.push(widest);
  }
  return warnings;
}
