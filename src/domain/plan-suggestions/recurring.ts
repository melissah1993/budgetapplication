/**
 * Recurring detection (ONB-7; statement-onboarding.md §6.4). Finds charges
 * that repeat from one merchant at a steady amount and cadence — rent, a
 * streaming plan, an annual fee — so their suggestion can use the charge
 * itself instead of an average. Series are derived, never stored. Bill
 * suggestions use a wider amount tolerance (`suggest-bills.ts`); that
 * wider pass never feeds §6.6.
 */
import type { CategorizedTransaction } from "@/domain/categorization/categorize";
import { daysBetweenIsoDates } from "@/lib/dates/utc";

export type Cadence =
  "weekly" | "biweekly" | "semimonthly" | "monthly" | "quarterly" | "annual";

/** Monthly equivalent of one occurrence: numerator / denominator. */
export const CADENCE_PER_MONTH: Record<Cadence, readonly [bigint, bigint]> = {
  weekly: [52n, 12n],
  biweekly: [26n, 12n],
  semimonthly: [2n, 1n],
  monthly: [1n, 1n],
  quarterly: [1n, 3n],
  annual: [1n, 12n],
};

const INTERVALS: ReadonlyArray<readonly [Cadence, number, number]> = [
  ["weekly", 5, 9],
  ["biweekly", 12, 16],
  ["monthly", 28, 33],
  ["quarterly", 85, 95],
  ["annual", 360, 370],
];

export interface RecurringSeries {
  merchantKey: string;
  merchantDisplay: string;
  cadence: Cadence;
  /** The latest occurrence's amount. */
  typicalAmountCents: bigint;
  /** One occurrence expressed per month, rounded up to the cent. */
  monthlyEquivalentCents: bigint;
  /** Keys of the rows in the series, oldest first. */
  keys: string[];
  lastOn: string;
  nextExpectedOn: string;
}

export const MIN_OCCURRENCES = 3;
export const MIN_ANNUAL_OCCURRENCES = 2;
export const MIN_ANNUAL_COVERAGE_MONTHS = 13;

function median(values: readonly bigint[]): bigint {
  const sorted = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2n;
}

/** Steady series use ±5% or $2. Bill suggestions also accept ±40%. */
export type RecurringAmountTolerance = "steady" | "variable";

function withinAmountTolerance(
  amounts: readonly bigint[],
  mode: RecurringAmountTolerance,
): boolean {
  const middle = median(amounts);
  const percent = mode === "variable" ? 40n : 5n;
  const share = (middle * percent) / 100n;
  // ±5% or ±$2, whichever is larger. The wider pass is ±40% only.
  const tolerance = mode === "steady" && share < 200n ? 200n : share;
  return amounts.every((amount) => {
    const diff = amount > middle ? amount - middle : middle - amount;
    return diff <= tolerance;
  });
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function addMonths(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

function semimonthly(dates: readonly string[]): boolean {
  // Two anchor days of the month at least 10 days apart, every date within
  // two days of one of them.
  const days = dates.map((date) => Number(date.slice(8, 10)));
  const low = Math.min(...days);
  const high = Math.max(...days);
  if (high - low < 10) return false;
  const near = (day: number, anchor: number) => Math.abs(day - anchor) <= 2;
  const lowGroup = days.filter((day) => near(day, low));
  const highGroup = days.filter((day) => near(day, high));
  return (
    lowGroup.length + highGroup.length === days.length &&
    lowGroup.length > 0 &&
    highGroup.length > 0 &&
    new Set(dates.map((date) => date.slice(0, 7))).size * 2 >= dates.length
  );
}

function cadenceOf(dates: readonly string[]): Cadence | null {
  const gaps = dates
    .slice(1)
    .map((date, i) => daysBetweenIsoDates(dates[i]!, date));
  if (gaps.length === 0) return null;
  if (semimonthly(dates) && gaps.every((gap) => gap >= 10 && gap <= 20)) {
    return "semimonthly";
  }
  for (const [cadence, min, max] of INTERVALS) {
    if (gaps.every((gap) => gap >= min && gap <= max)) return cadence;
  }
  return null;
}

function nextOccurrence(lastOn: string, cadence: Cadence): string {
  switch (cadence) {
    case "weekly":
      return addDays(lastOn, 7);
    case "biweekly":
      return addDays(lastOn, 14);
    case "semimonthly":
      return addDays(lastOn, 15);
    case "monthly":
      return addMonths(lastOn, 1);
    case "quarterly":
      return addMonths(lastOn, 3);
    case "annual":
      return addMonths(lastOn, 12);
  }
}

export function monthlyEquivalent(
  amountCents: bigint,
  cadence: Cadence,
): bigint {
  const [numerator, denominator] = CADENCE_PER_MONTH[cadence];
  const scaled = amountCents * numerator;
  return (scaled + denominator - 1n) / denominator;
}

/**
 * Series among spending and obligation outflows, grouped by normalized
 * merchant. Deterministic; sorted by merchant key.
 */
export function detectRecurring(
  rows: readonly CategorizedTransaction[],
  coverageMonths: number,
  tolerance: RecurringAmountTolerance = "steady",
): RecurringSeries[] {
  const groups = new Map<string, CategorizedTransaction[]>();
  for (const row of rows) {
    if (row.direction !== "outflow") continue;
    if (row.movement !== "spending" && row.movement !== "obligation") continue;
    if (row.merchant.key === "") continue;
    const group = groups.get(row.merchant.key) ?? [];
    group.push(row);
    groups.set(row.merchant.key, group);
  }

  const series: RecurringSeries[] = [];
  for (const [merchantKey, group] of [...groups].sort(([a], [b]) =>
    a < b ? -1 : 1,
  )) {
    const ordered = [...group].sort((a, b) =>
      a.occurredOn === b.occurredOn
        ? a.key < b.key
          ? -1
          : 1
        : a.occurredOn < b.occurredOn
          ? -1
          : 1,
    );
    if (
      !withinAmountTolerance(
        ordered.map((row) => row.amountCents),
        tolerance,
      )
    )
      continue;
    const cadence = cadenceOf(ordered.map((row) => row.occurredOn));
    if (!cadence) continue;
    const needed =
      cadence === "annual" ? MIN_ANNUAL_OCCURRENCES : MIN_OCCURRENCES;
    if (ordered.length < needed) continue;
    if (cadence === "annual" && coverageMonths < MIN_ANNUAL_COVERAGE_MONTHS)
      continue;

    const latest = ordered.at(-1)!;
    series.push({
      merchantKey,
      merchantDisplay: latest.merchant.display,
      cadence,
      typicalAmountCents: latest.amountCents,
      monthlyEquivalentCents: monthlyEquivalent(latest.amountCents, cadence),
      keys: ordered.map((row) => row.key),
      lastOn: latest.occurredOn,
      nextExpectedOn: nextOccurrence(latest.occurredOn, cadence),
    });
  }
  return series;
}
