/**
 * Bills found in statement history (ONB-16; statement-onboarding.md §11.3).
 *
 * Offers monthly, quarterly, and annual series as bills the user ticks one
 * by one. A variable series (±40% of the median) is accepted only here; it
 * never feeds the fixed-amount rule in §6.6. Nothing is saved by this
 * function.
 */
import type { CategorizedTransaction } from "@/domain/categorization/categorize";
import type { CategoryKey } from "@/domain/categorization/categories";
import type { ClassifierAccount } from "@/domain/ingestion/classify-movements";
import type { BillAmountKind, BillFrequency } from "@/domain/cash-flow/bills";
import {
  detectRecurring,
  monthlyEquivalent,
  type Cadence,
  type RecurringSeries,
} from "./recurring";

function isOffered(cadence: Cadence): cadence is BillFrequency {
  return (
    cadence === "monthly" || cadence === "quarterly" || cadence === "annual"
  );
}

/** Housing, utilities, insurance, debt, and childcare (D9). */
const ESSENTIAL_CATEGORIES: ReadonlySet<CategoryKey> = new Set([
  "housing",
  "utilities",
  "insurance",
  "debt_payments",
  "childcare_education",
]);

export interface BillSuggestion {
  /** Merchant key plus cadence: stable for the life of the session. */
  key: string;
  name: string;
  cadence: BillFrequency;
  amountKind: BillAmountKind;
  /** The planned amount: the charge, or the largest one seen. */
  amountCents: bigint;
  /** Set when the amount varies. The estimate is the high end. */
  rangeCents: { lowCents: bigint; highCents: bigint } | null;
  /** 1–31. 31 means the last day of a shorter month. */
  dueDay: number;
  /** Quarter and year bills: the month of the latest charge. */
  dueMonth: number | null;
  categoryKey: CategoryKey | null;
  essential: boolean;
  accountId: string;
  paidByCard: boolean;
  /** What V2 uses in place of that category's essentials estimate. */
  monthlyCents: bigint;
}

export interface SuggestBillsInput {
  rows: readonly CategorizedTransaction[];
  accounts: readonly ClassifierAccount[];
  /** Whole months the statements span. Annual series need 13. */
  coverageMonths: number;
}

function dayOf(isoDate: string): number {
  return Number(isoDate.slice(8, 10));
}

function lastDayOfMonth(isoDate: string): number {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** The latest charge's day, or 31 when every charge is a month's last day. */
function dueDay(dates: readonly string[]): number {
  if (dates.every((date) => dayOf(date) === lastDayOfMonth(date))) return 31;
  const latest = [...dates].sort().at(-1)!;
  return dayOf(latest);
}

function categoryOf(row: CategorizedTransaction): CategoryKey | null {
  return row.assignment?.kind === "category"
    ? row.assignment.categoryKey
    : null;
}

function toSuggestion(
  series: RecurringSeries,
  rowsByKey: ReadonlyMap<string, CategorizedTransaction>,
  accounts: ReadonlyMap<string, ClassifierAccount>,
): BillSuggestion | null {
  if (!isOffered(series.cadence)) return null;
  const occurrences = series.keys.map((key) => rowsByKey.get(key));
  if (occurrences.some((row) => !row)) return null;
  const rows = occurrences as CategorizedTransaction[];
  const amounts = rows.map((row) => row.amountCents);
  const high = amounts.reduce((max, amount) => (amount > max ? amount : max));
  const low = amounts.reduce((min, amount) => (amount < min ? amount : min));
  const fixed = amounts.every((amount) => amount === amounts[0]);
  const latest = rows.at(-1)!;
  const categoryKey = categoryOf(latest);
  const cadence = series.cadence;
  return {
    key: `${series.merchantKey}:${cadence}`,
    name: series.merchantDisplay,
    cadence,
    amountKind: fixed ? "fixed" : "variable",
    amountCents: high,
    rangeCents: fixed ? null : { lowCents: low, highCents: high },
    dueDay: dueDay(rows.map((row) => row.occurredOn)),
    dueMonth: cadence === "monthly" ? null : Number(series.lastOn.slice(5, 7)),
    categoryKey,
    essential: categoryKey !== null && ESSENTIAL_CATEGORIES.has(categoryKey),
    accountId: latest.accountId,
    paidByCard: accounts.get(latest.accountId)?.accountType === "credit_card",
    monthlyCents: monthlyEquivalent(high, cadence),
  };
}

/** Recurring charges worth offering as bills. Nothing here is approved. */
export function suggestBills(input: SuggestBillsInput): BillSuggestion[] {
  const rowsByKey = new Map(input.rows.map((row) => [row.key, row]));
  const accounts = new Map(
    input.accounts.map((account) => [account.id, account]),
  );
  return detectRecurring(input.rows, input.coverageMonths, "variable").flatMap(
    (series) => {
      const suggestion = toSuggestion(series, rowsByKey, accounts);
      return suggestion ? [suggestion] : [];
    },
  );
}
