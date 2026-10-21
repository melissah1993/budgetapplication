/**
 * View models for "Your spending" and "Suggested plan" (ONB-11, ONB-12;
 * statement-onboarding.md §5 steps 6–7, §6.6–6.8). Formatting and wording
 * only: every number comes from `suggestPlan` or the classified rows.
 *
 * Wording follows rules.md Budget suggestions: observed amounts read as
 * history ("You spent", "Average of N months"), suggested amounts read as
 * suggestions, and nothing calls an amount safe, affordable, or recommended.
 */
import {
  CATEGORIES,
  type CategoryGroup,
  type CategoryKey,
} from "@/domain/categorization/categories";
import type { CategorizedTransaction } from "@/domain/categorization/categorize";
import { monthOf } from "@/domain/plan-suggestions/coverage";
import type { Cadence } from "@/domain/plan-suggestions/recurring";
import type {
  CategorySuggestion,
  Confidence,
  IncomeValidation,
  PlanBucketType,
  PlanSuggestions,
  PlanWarning,
  SuggestedBucket,
} from "@/domain/plan-suggestions/suggest";
import { approvedBuckets } from "@/domain/plan-suggestions/suggest";
import { formatIsoDate } from "@/lib/dates/format";
import { formatCents } from "@/lib/money/format";
import type { StatementAnalysis } from "./statement-review";

// --- Formatting ------------------------------------------------------------------

/** "$1,234" for whole dollars, "$1,234.56" otherwise; "-$150" below zero. */
export function formatMoney(cents: bigint): string {
  return formatCents(cents, { trimWholeDollars: true });
}

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** "Jul 2026" for "2026-07". */
export function formatMonth(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  if (!year || !mon) return month;
  return `${MONTH_NAMES[mon - 1]} ${year}`;
}

/** "Jul–Sep 2026", "Dec 2025–Feb 2026", or "Aug 2026"; "" for none. */
export function formatMonthRange(months: readonly string[]): string {
  if (months.length === 0) return "";
  const sorted = [...months].sort();
  const first = sorted[0]!;
  const last = sorted.at(-1)!;
  if (first === last) return formatMonth(first);
  const [fy] = first.split("-");
  const [ly] = last.split("-");
  if (fy === ly) {
    return `${formatMonth(first).split(" ")[0]}–${formatMonth(last)}`;
  }
  return `${formatMonth(first)}–${formatMonth(last)}`;
}

/** "3 complete months" / "1 complete month". */
export function completeMonthsLabel(count: number): string {
  return `${count} complete ${count === 1 ? "month" : "months"}`;
}

export function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

// --- Your spending (history only) -----------------------------------------------

export interface SpendingCategoryRow {
  categoryKey: CategoryKey;
  label: string;
  months: Array<{ month: string; cents: bigint }>;
  averageCents: bigint;
}

export interface SpendingGroup {
  id: "essentials" | "lifestyle" | "debt";
  label: string;
  rows: SpendingCategoryRow[];
  averageCents: bigint;
}

export interface ExcludedAmounts {
  transfersCents: bigint;
  cardPaymentsCents: bigint;
  toReviewCents: bigint;
  toReviewCount: number;
  unconfirmedCashCents: bigint;
  oneTimeCents: bigint;
  oneTimeCount: number;
}

export interface SpendingSummary {
  completeMonths: string[];
  partialMonths: string[];
  groups: SpendingGroup[];
  /** Average a month with no category; null with no complete month. */
  uncategorizedAverageCents: bigint | null;
  /** Net into savings, average a month; negative is a drawdown. */
  savingsAverageCents: bigint | null;
  excluded: ExcludedAmounts;
}

const GROUP_OF: Record<CategoryGroup, SpendingGroup["id"]> = {
  essentials: "essentials",
  lifestyle: "lifestyle",
  costs_of_debt: "debt",
  obligations: "debt",
  savings: "debt",
};

const GROUP_LABELS: Record<SpendingGroup["id"], string> = {
  essentials: "Essentials",
  lifestyle: "Lifestyle",
  debt: "Interest, fees, and loan payments",
};

/**
 * What the statements show was spent, per category and complete month,
 * and what was left out and why (§5 step 6).
 */
export function spendingSummary(
  plan: PlanSuggestions,
  rows: readonly CategorizedTransaction[],
): SpendingSummary {
  const groups = new Map<SpendingGroup["id"], SpendingCategoryRow[]>();
  let savingsAverageCents: bigint | null = null;
  for (const category of plan.categories) {
    if (!category.observed) continue;
    if (category.categoryKey === "savings") {
      savingsAverageCents = category.observed.meanCents;
      continue;
    }
    const id = GROUP_OF[CATEGORIES[category.categoryKey].group];
    const list = groups.get(id) ?? [];
    list.push({
      categoryKey: category.categoryKey,
      label: category.label,
      months: category.observed.months,
      averageCents: category.observed.meanCents,
    });
    groups.set(id, list);
  }

  const complete = new Set(plan.completeMonths);
  const excluded: ExcludedAmounts = {
    transfersCents: 0n,
    cardPaymentsCents: 0n,
    toReviewCents: 0n,
    toReviewCount: 0,
    unconfirmedCashCents: 0n,
    oneTimeCents: 0n,
    oneTimeCount: 0,
  };
  for (const row of rows) {
    if (row.pending || !complete.has(monthOf(row.occurredOn))) continue;
    // A pair is counted once, on the side the money left.
    const once = row.direction === "outflow" || row.pairKey === null;
    if (row.movement === "transfer" && once) {
      excluded.transfersCents += row.amountCents;
    } else if (row.movement === "card_payment" && once) {
      excluded.cardPaymentsCents += row.amountCents;
    } else if (row.movement === "needs_review") {
      if (row.transactionType === "cash_withdrawal") {
        excluded.unconfirmedCashCents += row.amountCents;
      } else {
        excluded.toReviewCents += row.amountCents;
        excluded.toReviewCount += 1;
      }
    }
  }
  for (const item of plan.oneTimeItems) {
    if (item.included) continue;
    excluded.oneTimeCents += item.amountCents;
    excluded.oneTimeCount += 1;
  }

  const order: SpendingGroup["id"][] = ["essentials", "lifestyle", "debt"];
  return {
    completeMonths: plan.completeMonths,
    partialMonths: plan.partialMonths,
    groups: order
      .filter((id) => groups.has(id))
      .map((id) => {
        const list = groups.get(id)!;
        return {
          id,
          label: GROUP_LABELS[id],
          rows: list,
          averageCents: list.reduce((sum, row) => sum + row.averageCents, 0n),
        };
      }),
    uncategorizedAverageCents: plan.uncategorizedAverageCents,
    savingsAverageCents,
    excluded,
  };
}

/** The reconciliation line: what is not counted as spending, and why. */
export function excludedLines(excluded: ExcludedAmounts): string[] {
  const lines: string[] = [];
  if (excluded.transfersCents > 0n) {
    lines.push(
      `${formatMoney(excluded.transfersCents)} moved between your accounts`,
    );
  }
  if (excluded.cardPaymentsCents > 0n) {
    lines.push(
      `${formatMoney(excluded.cardPaymentsCents)} in card payments — the purchases they pay for are counted instead`,
    );
  }
  if (excluded.toReviewCount > 0) {
    lines.push(
      `${formatMoney(excluded.toReviewCents)} in ${plural(excluded.toReviewCount, "item", "items")} still to review`,
    );
  }
  if (excluded.unconfirmedCashCents > 0n) {
    lines.push(
      `${formatMoney(excluded.unconfirmedCashCents)} in cash withdrawals you haven't confirmed`,
    );
  }
  if (excluded.oneTimeCount > 0) {
    lines.push(
      `${formatMoney(excluded.oneTimeCents)} in ${plural(excluded.oneTimeCount, "one-time purchase", "one-time purchases")}`,
    );
  }
  return lines;
}

// --- Suggested plan ----------------------------------------------------------------

export const CONFIDENCE_LABELS: Record<Confidence, string> = {
  high: "High confidence",
  medium: "Medium confidence",
  low: "Low confidence",
};

export const CONFIDENCE_STATUS: Record<
  Confidence,
  "success" | "info" | "warning"
> = {
  high: "success",
  medium: "info",
  low: "warning",
};

export const PLAN_BUCKET_TYPE_LABELS: Record<PlanBucketType, string> = {
  essential: "Essential",
  discretionary: "Discretionary",
  savings: "Savings",
  debt: "Debt",
};

const CADENCE_WORDS: Record<Cadence, string> = {
  weekly: "every week",
  biweekly: "every two weeks",
  semimonthly: "twice a month",
  monthly: "every month",
  quarterly: "every three months",
  annual: "once a year",
};

/** How a category's suggested amount was worked out, in one sentence. */
export function ruleExplanation(category: CategorySuggestion): string | null {
  switch (category.rule) {
    case null:
      return null;
    case "fixed_recurring":
      return `${category.series?.merchantDisplay ?? "A charge"} repeats ${CADENCE_WORDS[category.series?.cadence ?? "monthly"]}: the latest charge, ${formatMoney(category.series?.typicalAmountCents ?? 0n)}, as a monthly amount, rounded up to the dollar.`;
    case "sinking_fund":
      return `${category.series?.merchantDisplay ?? "A charge"} comes once a year: ${formatMoney(category.series?.typicalAmountCents ?? 0n)} spread over 12 months, rounded up to the dollar.`;
    case "essential_variable":
      return "The higher of your median and average month, rounded up to the next $5, so an essential errs high.";
    case "discretionary_median":
      return "Your median month, rounded to the nearest $5. What you spent — keeping it is a choice, not a safe limit.";
    case "savings_median":
      return "Your median month of net saving, rounded down to the dollar; $0 when savings went down.";
  }
}

/** "Jul $412.30 · Aug $388.10 · Sep $455.60". */
export function monthsLine(
  months: ReadonlyArray<{ month: string; cents: bigint }>,
): string {
  return months
    .map(
      ({ month, cents }) =>
        `${formatMonth(month).split(" ")[0]} ${formatMoney(cents)}`,
    )
    .join(" · ");
}

export function warningMessage(
  warning: PlanWarning,
  accountName: (accountId: string) => string,
): string {
  switch (warning.code) {
    case "savings_drawdown":
      return `Your savings went down by about ${formatMoney(warning.monthlyCents)} a month, so no savings amount is suggested.`;
    case "relied_on_credit":
      return `Spending relied on credit by about ${formatMoney(warning.monthlyCents)} a month: card purchases were more than card payments.`;
    case "uncategorized_over_limit":
      return `${Math.round(warning.shareBp / 100)}% of spending has no category, so confidence is at most medium. Categorize it on Your spending.`;
    case "card_spending_not_visible":
      return "A card payment was found without that card's statement, so what was bought on the card isn't counted. Confidence is at most medium.";
    case "possible_missing_statement":
      return `${accountName(warning.gap.accountId)} has no transactions from ${formatIsoDate(warning.gap.from)} to ${formatIsoDate(warning.gap.to)}. A statement may be missing.`;
    case "unassigned_cash":
      return `${formatMoney(warning.totalCents)} in cash withdrawals isn't counted until you confirm it on Check transactions.`;
  }
}

export interface IncomeView {
  status: "missing" | "fits" | "shortfall" | "critical";
  lines: Array<{ label: string; value: string }>;
  message: string;
  needsAcknowledgment: boolean;
}

const BASELINE_WORDS = {
  stated_biweekly:
    "Two paychecks a month. In months with a third paycheck, it is extra and not counted here.",
  stated_semimonthly: "Two paychecks a month.",
  stated_monthly: "One paycheck a month.",
  lowest_observed_month:
    "An estimate: the lowest month of pay in your statements.",
} as const;

export function incomeView(validation: IncomeValidation): IncomeView {
  if (validation.status === "not_run") {
    return {
      status: "missing",
      lines: [],
      message:
        "Enter your take-home pay to compare the plan with your income. Without it, the plan isn't checked against income.",
      needsAcknowledgment: false,
    };
  }
  const lines = [
    { label: "Monthly income", value: formatMoney(validation.baselineCents) },
    { label: "In the plan", value: formatMoney(validation.totalPlannedCents) },
    {
      label: "Not yet assigned",
      value: formatMoney(validation.unallocatedCents),
    },
  ];
  const basis = BASELINE_WORDS[validation.baselineSource];
  if (validation.requiredCostsExceedIncome) {
    return {
      status: "critical",
      lines,
      message: `Essentials and debt payments alone, ${formatMoney(validation.requiredCostsCents)} a month, are more than your income. ${basis}`,
      needsAcknowledgment: true,
    };
  }
  if (validation.shortfallCents !== null) {
    return {
      status: "shortfall",
      lines,
      message: `This plan is ${formatMoney(validation.shortfallCents)} a month more than your income. Amounts are not changed for you. ${basis}`,
      needsAcknowledgment: true,
    };
  }
  return {
    status: "fits",
    lines,
    message: `The plan fits within your income. ${basis}`,
    needsAcknowledgment: false,
  };
}

/**
 * What the acknowledgment was given for. A change to the shortfall asks
 * again, so the user never approves a number they did not see.
 */
export function acknowledgmentKey(validation: IncomeValidation): string | null {
  if (validation.status !== "run" || !validation.needsAcknowledgment)
    return null;
  return `${validation.totalPlannedCents}:${validation.baselineCents}:${validation.requiredCostsCents}`;
}

export type PlanProblem =
  "no_buckets" | "missing_amounts" | "acknowledgment" | "pay_schedule";

export function planProblems(
  plan: PlanSuggestions,
  acknowledged: string | null,
  /** The user asked to save a pay schedule, and its payday details are incomplete. */
  payScheduleIncomplete = false,
): PlanProblem[] {
  const problems: PlanProblem[] = [];
  if (plan.buckets.length === 0) problems.push("no_buckets");
  if (plan.buckets.some((bucket) => bucket.amountCents === null)) {
    problems.push("missing_amounts");
  }
  const key = acknowledgmentKey(plan.validation);
  if (key !== null && key !== acknowledged) problems.push("acknowledgment");
  if (payScheduleIncomplete) problems.push("pay_schedule");
  return problems;
}

export const PLAN_PROBLEM_MESSAGES: Record<PlanProblem, string> = {
  no_buckets: "Keep at least one bucket in the plan.",
  missing_amounts: "Enter an amount for every bucket in the plan.",
  acknowledgment: "Confirm you've seen how the plan compares with your income.",
  pay_schedule:
    "Finish the pay schedule details, or leave the pay schedule unsaved.",
};

/** A bucket the setup wizard takes over, in whole dollars as it expects. */
export interface ImportedBucket {
  id: string;
  name: string;
  monthlyTarget: number;
  type: PlanBucketType;
  limitMode: "none" | "soft";
  categoryKeys: CategoryKey[];
}

/**
 * The approved plan as setup buckets (§6.8): the same shape manual setup
 * saves, plus the categories each covers so imported rows land in it.
 * Amounts are whole dollars or cents exactly; `Number` is safe far beyond
 * the setup ceiling.
 */
export function importedBuckets(plan: PlanSuggestions): ImportedBucket[] {
  const byKey = new Map<string, SuggestedBucket>(
    plan.buckets.map((bucket) => [bucket.key, bucket]),
  );
  return approvedBuckets(plan).map((bucket) => ({
    id: `imported-${bucket.key.replace(/[^a-z0-9_-]/gi, "-")}`,
    name: bucket.name,
    monthlyTarget: Number(bucket.monthlyTargetCents) / 100,
    type: bucket.bucketType,
    limitMode: bucket.limitMode,
    categoryKeys: byKey.get(bucket.key)?.categoryKeys ?? [],
  }));
}

/** What Review says will be saved (§5 step 8). */
export interface ImportSummary {
  transactionCount: number;
  accountCount: number;
  /** Saved, but marked as needing review in the ledger. */
  needsReviewCount: number;
}

export function importSummary(analysis: StatementAnalysis): ImportSummary {
  return {
    transactionCount: analysis.rows.length,
    accountCount: new Set(analysis.rows.map((row) => row.accountId)).size,
    needsReviewCount: analysis.rows.filter(
      (row) => row.movement === "needs_review",
    ).length,
  };
}
