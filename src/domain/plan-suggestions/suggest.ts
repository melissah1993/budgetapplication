/**
 * The suggestion engine (ONB-8; statement-onboarding.md §6.6–6.8).
 *
 * Turns observed history into *suggested* monthly buckets the user edits
 * and approves. Suggestions are projections from what was spent, labeled
 * with their rule, months, and confidence — never described as safe or
 * affordable (rules.md Budget suggestions #1–#7). Nothing here changes an
 * amount the user set, and nothing is persisted: approval goes through the
 * setup path like a manual plan.
 *
 * Pure and deterministic, integer cents throughout.
 */
import type { CategorizedTransaction } from "@/domain/categorization/categorize";
import {
  CATEGORIES,
  CATEGORY_KEYS,
  type CategoryKey,
} from "@/domain/categorization/categories";
import type { ClassifierAccount } from "@/domain/ingestion/classify-movements";
import {
  coverageMonths,
  coverageSpanMonths,
  gapWarnings,
  monthOf,
  type AccountCoverage,
  type GapWarning,
} from "./coverage";
import {
  observeSpending,
  type CategoryMonths,
  type OneTimeItem,
} from "./observed";
import { detectRecurring, type RecurringSeries } from "./recurring";

export type PlanBucketType = "essential" | "discretionary" | "savings" | "debt";
export type Confidence = "high" | "medium" | "low";

export type AmountRule =
  | "fixed_recurring"
  | "sinking_fund"
  | "essential_variable"
  | "discretionary_median"
  | "savings_median";

/** `cat:<categoryKey>` for a category's own suggestion; anything else for one the user made. */
export type SuggestionKey = string;

export function categorySuggestionKey(categoryKey: CategoryKey): SuggestionKey {
  return `cat:${categoryKey}`;
}

/** The user's edits, layered over the derived result (§6.8). */
export interface PlanOverrides {
  /** Merge and split: which suggestion each category belongs to. */
  categoryToBucket?: Partial<Record<CategoryKey, SuggestionKey>>;
  /** A user-set amount always wins. */
  amounts?: Record<SuggestionKey, bigint>;
  names?: Record<SuggestionKey, string>;
  types?: Record<SuggestionKey, PlanBucketType>;
  removed?: SuggestionKey[];
  /** Buckets the user added that no category feeds. */
  added?: SuggestionKey[];
  /** One-time items to count after all (transaction keys). */
  includeOneTime?: string[];
}

export type IncomeInput =
  | {
      kind: "stated";
      takeHomeCents: bigint;
      cadence: "biweekly" | "semimonthly" | "monthly";
    }
  | { kind: "estimate_from_statements" };

export interface CategoryObservation {
  months: Array<{ month: string; cents: bigint }>;
  medianCents: bigint;
  meanCents: bigint;
  /** (max − min) × 10000 / median; 0 when nothing varies. */
  spreadBp: number;
  /** Months where refunds exceeded spending; shown as $0, never negative. */
  creditMonths: string[];
}

export interface CategorySuggestion {
  categoryKey: CategoryKey;
  label: string;
  bucketType: PlanBucketType;
  /** Null when there is no complete month (D5). */
  observed: CategoryObservation | null;
  suggestedCents: bigint | null;
  rule: AmountRule | null;
  series: RecurringSeries | null;
  confidence: Confidence | null;
}

export interface SuggestedBucket {
  key: SuggestionKey;
  name: string;
  bucketType: PlanBucketType;
  categoryKeys: CategoryKey[];
  /** Sum of the categories' monthly averages; history, not a budget. */
  observedAverageCents: bigint | null;
  /** Sum of the categories' suggested amounts. */
  suggestedCents: bigint | null;
  /** What the plan holds: the user's amount if set, else the suggestion. */
  amountCents: bigint | null;
  amountSetByUser: boolean;
  /** The lowest confidence among the categories. */
  confidence: Confidence | null;
  rules: AmountRule[];
}

export type PlanWarning =
  | { code: "savings_drawdown"; monthlyCents: bigint }
  | { code: "relied_on_credit"; monthlyCents: bigint }
  | { code: "uncategorized_over_limit"; shareBp: number }
  | { code: "card_spending_not_visible" }
  | { code: "possible_missing_statement"; gap: GapWarning }
  | { code: "unassigned_cash"; totalCents: bigint };

export type BaselineSource =
  | "stated_biweekly"
  | "stated_semimonthly"
  | "stated_monthly"
  | "lowest_observed_month";

export type IncomeValidation =
  | { status: "not_run"; missing: "income" }
  | {
      status: "run";
      baselineCents: bigint;
      baselineSource: BaselineSource;
      /** Biweekly pay: two paychecks a year are extra, never in the baseline. */
      extraPaychecksPerYear: number;
      totalPlannedCents: bigint;
      /** V3: may be negative. */
      unallocatedCents: bigint;
      /** V1: how far the plan exceeds the baseline; null when it fits. */
      shortfallCents: bigint | null;
      /** V2: essentials and obligations alone exceed the baseline. */
      requiredCostsExceedIncome: boolean;
      requiredCostsCents: bigint;
      /** Saving needs the user's explicit acknowledgment (D4). */
      needsAcknowledgment: boolean;
    };

export interface PlanSuggestions {
  completeMonths: string[];
  partialMonths: string[];
  categories: CategorySuggestion[];
  buckets: SuggestedBucket[];
  /** Removed by the user; their spending stays visible here. */
  notInPlan: SuggestedBucket[];
  /** Not suggested; shown with the prompt to categorize. */
  uncategorizedAverageCents: bigint | null;
  /** Share of spending with no category, in basis points. */
  uncategorizedShareBp: number;
  oneTimeItems: OneTimeItem[];
  series: RecurringSeries[];
  warnings: PlanWarning[];
  validation: IncomeValidation;
}

export interface SuggestPlanInput {
  rows: readonly CategorizedTransaction[];
  accounts: readonly ClassifierAccount[];
  coverage: readonly AccountCoverage[];
  overrides?: PlanOverrides;
  income?: IncomeInput;
  /**
   * Essential bills the user approved (ONB-16). Each replaces its
   * category's essentials estimate in V2. Amounts are monthly.
   */
  approvedBillCosts?: readonly {
    categoryKey: CategoryKey;
    monthlyCents: bigint;
  }[];
}

export const UNCATEGORIZED_LIMIT_BP = 1000;
const NO_MEDIAN_SPREAD = 1_000_000;

// --- Arithmetic --------------------------------------------------------------

function sortBig(values: readonly bigint[]): bigint[] {
  return [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function median(values: readonly bigint[]): bigint {
  const sorted = sortBig(values);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2n;
}

/** Floor division for non-negative or negative values alike. */
function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b !== 0n && a < 0n !== b < 0n ? q - 1n : q;
}

function ceilTo(cents: bigint, step: bigint): bigint {
  return cents <= 0n ? 0n : ((cents + step - 1n) / step) * step;
}

function roundHalfUpTo(cents: bigint, step: bigint): bigint {
  return cents <= 0n ? 0n : ((cents + step / 2n) / step) * step;
}

const DOLLAR = 100n;
const FIVE_DOLLARS = 500n;

function observation(
  months: Map<string, bigint>,
  creditMonths: string[],
): CategoryObservation {
  const entries = [...months].map(([month, cents]) => ({ month, cents }));
  const values = entries.map((entry) => entry.cents);
  const sorted = sortBig(values);
  const mid = median(values);
  const spread =
    mid === 0n
      ? sorted.at(-1) === 0n
        ? 0
        : NO_MEDIAN_SPREAD
      : Number(((sorted.at(-1)! - sorted[0]!) * 10000n) / mid);
  return {
    months: entries,
    medianCents: mid,
    meanCents: floorDiv(
      values.reduce((sum, v) => sum + v, 0n),
      BigInt(values.length),
    ),
    spreadBp: spread,
    creditMonths,
  };
}

const CONFIDENCE_ORDER: Confidence[] = ["low", "medium", "high"];

function lowest(values: ReadonlyArray<Confidence | null>): Confidence | null {
  const present = values.filter((v): v is Confidence => v !== null);
  if (present.length === 0) return null;
  return present.reduce((a, b) =>
    CONFIDENCE_ORDER.indexOf(a) <= CONFIDENCE_ORDER.indexOf(b) ? a : b,
  );
}

// --- The engine ---------------------------------------------------------------

export function suggestPlan(input: SuggestPlanInput): PlanSuggestions {
  const overrides = input.overrides ?? {};
  const months = coverageMonths(input.coverage);
  const n = months.complete.length;
  const series = detectRecurring(
    input.rows,
    coverageSpanMonths(input.coverage),
  );
  const recurringKeys = new Set(series.flatMap((s) => s.keys));
  const observed = observeSpending({
    rows: input.rows,
    accounts: input.accounts,
    completeMonths: months.complete,
    includeOneTime: new Set(overrides.includeOneTime ?? []),
    recurringKeys,
  });
  const rowsByKey = new Map(input.rows.map((row) => [row.key, row]));

  // Data-quality warnings (V4–V6 and the rest); they never change an amount.
  const totalSpend =
    sumMap(observed.uncategorized) +
    sumMap(observed.assignedToBuckets) +
    observed.categories.reduce((sum, c) => sum + sumMap(c.months), 0n);
  const uncategorizedShareBp =
    totalSpend === 0n
      ? 0
      : Number((sumMap(observed.uncategorized) * 10000n) / totalSpend);
  const capAtMedium =
    uncategorizedShareBp > UNCATEGORIZED_LIMIT_BP ||
    observed.cardSpendingNotVisible;

  // --- Per-category suggestions ----------------------------------------------
  const categoriesSeen = new Set<CategoryKey>();
  for (const row of input.rows) {
    if (row.pending || row.assignment?.kind !== "category") continue;
    if (row.movement === "spending" || row.movement === "obligation") {
      categoriesSeen.add(row.assignment.categoryKey);
    }
  }
  const observedByKey = new Map(
    observed.categories.map((c) => [c.categoryKey, c]),
  );

  const categories: CategorySuggestion[] = [];
  for (const categoryKey of CATEGORY_KEYS) {
    if (categoryKey === "savings") continue;
    // A category whose only spending was set aside as one-time spent $0 in
    // each complete month; it is not "no data" (§6.5).
    const allSetAside =
      n > 0 &&
      observed.oneTimeItems.some(
        (item) => item.categoryKey === categoryKey && !item.included,
      );
    const months =
      observedByKey.get(categoryKey) ??
      (allSetAside
        ? {
            categoryKey,
            months: new Map(observed.completeMonths.map((m) => [m, 0n])),
            creditMonths: [],
            keys: [],
          }
        : undefined);
    if (!months && !categoriesSeen.has(categoryKey)) continue;
    categories.push(
      suggestCategory(
        categoryKey,
        n === 0 ? null : (months ?? null),
        n,
        series,
        rowsByKey,
        observed.oneTimeItems,
        capAtMedium,
      ),
    );
  }

  const savingsSuggestion = suggestSavings(
    observed,
    observedByKey.get("savings") ?? null,
    n,
    capAtMedium,
  );
  if (savingsSuggestion) categories.push(savingsSuggestion);

  // --- Buckets from categories and overrides ----------------------------------
  const { buckets, notInPlan } = assembleBuckets(categories, overrides);

  // --- Warnings -----------------------------------------------------------------
  const warnings: PlanWarning[] = [];
  if (
    savingsSuggestion?.observed &&
    savingsSuggestion.observed.medianCents < 0n
  ) {
    warnings.push({
      code: "savings_drawdown",
      monthlyCents: -savingsSuggestion.observed.medianCents,
    });
  }
  const credit = creditReliance(observed.cards, months.complete);
  if (credit > 0n)
    warnings.push({ code: "relied_on_credit", monthlyCents: credit });
  if (uncategorizedShareBp > UNCATEGORIZED_LIMIT_BP) {
    warnings.push({
      code: "uncategorized_over_limit",
      shareBp: uncategorizedShareBp,
    });
  }
  if (observed.cardSpendingNotVisible)
    warnings.push({ code: "card_spending_not_visible" });
  for (const gap of gapWarnings(input.coverage, input.rows)) {
    warnings.push({ code: "possible_missing_statement", gap });
  }
  if (observed.unassignedCashCents > 0n) {
    warnings.push({
      code: "unassigned_cash",
      totalCents: observed.unassignedCashCents,
    });
  }

  return {
    completeMonths: months.complete,
    partialMonths: months.partial,
    categories,
    buckets,
    notInPlan,
    uncategorizedAverageCents:
      n === 0 ? null : floorDiv(sumMap(observed.uncategorized), BigInt(n)),
    uncategorizedShareBp,
    oneTimeItems: observed.oneTimeItems,
    series,
    warnings,
    validation: validateIncome(input, buckets, categories, months.complete),
  };
}

function sumMap(map: Map<string, bigint>): bigint {
  let total = 0n;
  for (const value of map.values()) total += value;
  return total;
}

function suggestCategory(
  categoryKey: CategoryKey,
  months: CategoryMonths | null,
  n: number,
  series: readonly RecurringSeries[],
  rowsByKey: ReadonlyMap<string, CategorizedTransaction>,
  oneTimeItems: readonly OneTimeItem[],
  capAtMedium: boolean,
): CategorySuggestion {
  const info = CATEGORIES[categoryKey];
  const base = {
    categoryKey,
    label: info.label,
    bucketType: info.bucketType,
  };
  if (!months || n === 0) {
    return {
      ...base,
      observed: null,
      suggestedCents: null,
      rule: null,
      series: null,
      confidence: null,
    };
  }

  const obs = observation(months.months, months.creditMonths);

  // Fixed recurring: one series is at least 80% of the category's spending.
  const counted = new Set(months.keys);
  const gross = months.keys.reduce((sum, key) => {
    const row = rowsByKey.get(key);
    return row && (row.movement === "spending" || row.movement === "obligation")
      ? sum + row.amountCents
      : sum;
  }, 0n);
  let fixed: RecurringSeries | null = null;
  let fixedShare = 0n;
  for (const candidate of series) {
    const inCategory = candidate.keys
      .filter((key) => counted.has(key))
      .reduce((sum, key) => sum + rowsByKey.get(key)!.amountCents, 0n);
    if (
      gross > 0n &&
      inCategory * 100n >= gross * 80n &&
      inCategory > fixedShare
    ) {
      fixed = candidate;
      fixedShare = inCategory;
    }
  }

  let suggestedCents: bigint;
  let rule: AmountRule;
  if (fixed) {
    suggestedCents = ceilTo(fixed.monthlyEquivalentCents, DOLLAR);
    rule = fixed.cadence === "annual" ? "sinking_fund" : "fixed_recurring";
  } else if (info.bucketType === "discretionary") {
    suggestedCents = roundHalfUpTo(obs.medianCents, FIVE_DOLLARS);
    rule = "discretionary_median";
  } else {
    // Essentials, obligations without a series, interest and fees:
    // a conservative estimate (rules.md Bills #5).
    const higher =
      obs.medianCents > obs.meanCents ? obs.medianCents : obs.meanCents;
    suggestedCents = ceilTo(higher, FIVE_DOLLARS);
    rule = "essential_variable";
  }

  const includedOneTime = oneTimeItems.some(
    (item) => item.categoryKey === categoryKey && item.included,
  );
  const spreadOk = (limit: number) => fixed !== null || obs.spreadBp <= limit;
  let confidence: Confidence =
    n >= 3 && spreadOk(3000) && !includedOneTime
      ? "high"
      : n >= 2 && spreadOk(7500)
        ? "medium"
        : "low";
  if (capAtMedium && confidence === "high") confidence = "medium";

  return {
    ...base,
    observed: obs,
    suggestedCents,
    rule,
    series: fixed,
    confidence,
  };
}

function suggestSavings(
  observed: ReturnType<typeof observeSpending>,
  /** Spending the user filed under Savings counts as saving, not vanishing. */
  filedAsSavings: CategoryMonths | null,
  n: number,
  capAtMedium: boolean,
): CategorySuggestion | null {
  if ((!observed.hasSavingsActivity && !filedAsSavings) || n === 0) return null;
  const months = new Map(observed.savings);
  for (const [month, cents] of filedAsSavings?.months ?? []) {
    months.set(month, (months.get(month) ?? 0n) + cents);
  }
  const obs = observation(months, []);
  // Rounded down to the dollar; nothing suggested when savings were drawn down.
  const suggestedCents =
    obs.medianCents > 0n ? (obs.medianCents / DOLLAR) * DOLLAR : 0n;
  let confidence: Confidence =
    n >= 3 && obs.spreadBp <= 3000
      ? "high"
      : n >= 2 && obs.spreadBp <= 7500
        ? "medium"
        : "low";
  if (capAtMedium && confidence === "high") confidence = "medium";
  return {
    categoryKey: "savings",
    label: CATEGORIES.savings.label,
    bucketType: "savings",
    observed: obs,
    suggestedCents,
    rule: "savings_median",
    series: null,
    confidence,
  };
}

function creditReliance(
  cards: ReturnType<typeof observeSpending>["cards"],
  completeMonths: readonly string[],
): bigint {
  if (cards.length === 0 || completeMonths.length === 0) return 0n;
  let total = 0n;
  for (const month of completeMonths) {
    for (const card of cards)
      total += card.purchasesOverPayments.get(month) ?? 0n;
  }
  const average = floorDiv(total, BigInt(completeMonths.length));
  return average > 0n ? roundHalfUpTo(average, DOLLAR) : 0n;
}

function assembleBuckets(
  categories: readonly CategorySuggestion[],
  overrides: PlanOverrides,
): { buckets: SuggestedBucket[]; notInPlan: SuggestedBucket[] } {
  const byKey = new Map<SuggestionKey, CategorySuggestion[]>();
  for (const category of categories) {
    const key =
      overrides.categoryToBucket?.[category.categoryKey] ??
      categorySuggestionKey(category.categoryKey);
    const list = byKey.get(key) ?? [];
    list.push(category);
    byKey.set(key, list);
  }
  for (const key of overrides.added ?? []) {
    if (!byKey.has(key)) byKey.set(key, []);
  }

  const removed = new Set(overrides.removed ?? []);
  const buckets: SuggestedBucket[] = [];
  const notInPlan: SuggestedBucket[] = [];

  for (const [key, members] of byKey) {
    const home =
      members.find((c) => categorySuggestionKey(c.categoryKey) === key) ??
      members[0];
    const allSuggested =
      members.length > 0 && members.every((c) => c.suggestedCents !== null);
    const suggestedCents = allSuggested
      ? members.reduce((sum, c) => sum + c.suggestedCents!, 0n)
      : null;
    const allObserved =
      members.length > 0 && members.every((c) => c.observed !== null);
    const observedAverageCents = allObserved
      ? members.reduce((sum, c) => sum + c.observed!.meanCents, 0n)
      : null;
    const userAmount = overrides.amounts?.[key];

    const bucket: SuggestedBucket = {
      key,
      name:
        overrides.names?.[key] ??
        (home
          ? members.length === 1
            ? home.label
            : members.map((c) => c.label).join(" & ")
          : "New bucket"),
      bucketType: overrides.types?.[key] ?? home?.bucketType ?? "discretionary",
      categoryKeys: members.map((c) => c.categoryKey),
      observedAverageCents,
      suggestedCents,
      amountCents: userAmount ?? suggestedCents,
      amountSetByUser: userAmount !== undefined,
      confidence: lowest(members.map((c) => c.confidence)),
      rules: [...new Set(members.flatMap((c) => (c.rule ? [c.rule] : [])))],
    };
    (removed.has(key) ? notInPlan : buckets).push(bucket);
  }

  const order = (bucket: SuggestedBucket) => {
    const first = bucket.categoryKeys[0];
    return first ? CATEGORY_KEYS.indexOf(first) : CATEGORY_KEYS.length;
  };
  const sort = (list: SuggestedBucket[]) =>
    list.sort(
      (a, b) =>
        order(a) - order(b) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    );
  return { buckets: sort(buckets), notInPlan: sort(notInPlan) };
}

function requiredCosts(
  buckets: readonly SuggestedBucket[],
  categories: readonly CategorySuggestion[],
  approvedBillCosts: SuggestPlanInput["approvedBillCosts"],
): bigint {
  const byCategory = new Map<CategoryKey, bigint>();
  for (const bill of approvedBillCosts ?? []) {
    byCategory.set(
      bill.categoryKey,
      (byCategory.get(bill.categoryKey) ?? 0n) + bill.monthlyCents,
    );
  }
  let total = 0n;
  for (const bucket of buckets) {
    if (bucket.bucketType !== "essential" && bucket.bucketType !== "debt") {
      continue;
    }
    const replaced = bucket.categoryKeys.filter((key) => byCategory.has(key));
    if (replaced.length === 0) {
      total += bucket.amountCents ?? 0n;
      continue;
    }
    const bills = replaced.reduce((sum, key) => sum + byCategory.get(key)!, 0n);
    if (replaced.length === bucket.categoryKeys.length) {
      total += bills;
      continue;
    }
    const kept = bucket.categoryKeys
      .filter((key) => !byCategory.has(key))
      .reduce((sum, key) => {
        const category = categories.find((item) => item.categoryKey === key);
        return sum + (category?.suggestedCents ?? 0n);
      }, 0n);
    total += kept + bills;
  }
  return total;
}

function validateIncome(
  input: SuggestPlanInput,
  buckets: readonly SuggestedBucket[],
  categories: readonly CategorySuggestion[],
  completeMonths: readonly string[],
): IncomeValidation {
  let baselineCents: bigint | null = null;
  let baselineSource: BaselineSource | null = null;
  let extraPaychecksPerYear = 0;

  const income = input.income;
  if (income?.kind === "stated") {
    if (income.cadence === "biweekly") {
      baselineCents = income.takeHomeCents * 2n;
      baselineSource = "stated_biweekly";
      extraPaychecksPerYear = 2;
    } else if (income.cadence === "semimonthly") {
      baselineCents = income.takeHomeCents * 2n;
      baselineSource = "stated_semimonthly";
    } else {
      baselineCents = income.takeHomeCents;
      baselineSource = "stated_monthly";
    }
  } else if (completeMonths.length > 0) {
    // The lowest complete month of observed pay: conservative for irregular income.
    const pay = new Map<string, bigint>(completeMonths.map((m) => [m, 0n]));
    let anyPay = false;
    for (const row of input.rows) {
      if (
        row.pending ||
        row.movement !== "income" ||
        row.transactionType !== "income"
      )
        continue;
      const month = monthOf(row.occurredOn);
      if (!pay.has(month)) continue;
      pay.set(month, pay.get(month)! + row.amountCents);
      anyPay = true;
    }
    if (anyPay) {
      baselineCents = sortBig([...pay.values()])[0]!;
      baselineSource = "lowest_observed_month";
    }
  }

  if (baselineCents === null || baselineSource === null) {
    return { status: "not_run", missing: "income" };
  }

  const totalPlannedCents = buckets.reduce(
    (sum, b) => sum + (b.amountCents ?? 0n),
    0n,
  );
  const requiredCostsCents = requiredCosts(
    buckets,
    categories,
    input.approvedBillCosts,
  );
  const shortfall = totalPlannedCents - baselineCents;
  const requiredCostsExceedIncome = requiredCostsCents > baselineCents;

  return {
    status: "run",
    baselineCents,
    baselineSource,
    extraPaychecksPerYear,
    totalPlannedCents,
    unallocatedCents: baselineCents - totalPlannedCents,
    shortfallCents: shortfall > 0n ? shortfall : null,
    requiredCostsExceedIncome,
    requiredCostsCents,
    needsAcknowledgment: shortfall > 0n || requiredCostsExceedIncome,
  };
}

// --- Edits (§6.8): each returns new overrides; the caller re-runs suggestPlan.

/** Moves every category of `source` into `target`. */
export function mergeSuggestions(
  plan: PlanSuggestions,
  overrides: PlanOverrides,
  target: SuggestionKey,
  source: SuggestionKey,
): PlanOverrides {
  const all = [...plan.buckets, ...plan.notInPlan];
  const a = all.find((b) => b.key === target);
  const b = all.find((x) => x.key === source);
  if (!a || !b || target === source) return overrides;

  const categoryToBucket = { ...overrides.categoryToBucket };
  for (const category of b.categoryKeys) categoryToBucket[category] = target;

  const amounts = { ...overrides.amounts };
  if (a.amountSetByUser || b.amountSetByUser) {
    amounts[target] = (a.amountCents ?? 0n) + (b.amountCents ?? 0n);
  }
  delete amounts[source];

  return {
    ...overrides,
    categoryToBucket,
    amounts,
    names: without(overrides.names, source),
    types: without(overrides.types, source),
    removed: (overrides.removed ?? []).filter((key) => key !== source),
    added: (overrides.added ?? []).filter((key) => key !== source),
  };
}

/** Moves `categories` out of their bucket into a new one, `newKey`. */
export function splitSuggestion(
  overrides: PlanOverrides,
  categories: readonly CategoryKey[],
  newKey: SuggestionKey,
): PlanOverrides {
  const categoryToBucket = { ...overrides.categoryToBucket };
  for (const category of categories) {
    // A category returning to its own key needs no override at all.
    if (newKey === categorySuggestionKey(category))
      delete categoryToBucket[category];
    else categoryToBucket[category] = newKey;
  }
  return { ...overrides, categoryToBucket };
}

export function removeSuggestion(
  overrides: PlanOverrides,
  key: SuggestionKey,
): PlanOverrides {
  const removed = new Set(overrides.removed ?? []);
  removed.add(key);
  return { ...overrides, removed: [...removed].sort() };
}

export function restoreSuggestion(
  overrides: PlanOverrides,
  key: SuggestionKey,
): PlanOverrides {
  return {
    ...overrides,
    removed: (overrides.removed ?? []).filter((k) => k !== key),
  };
}

function without<T>(record: Record<string, T> | undefined, key: string) {
  if (!record) return record;
  const copy = { ...record };
  delete copy[key];
  return copy;
}

/** An approved bucket, ready for the setup path (amounts in cents). */
export interface ApprovedBucket {
  key: SuggestionKey;
  name: string;
  bucketType: PlanBucketType;
  monthlyTargetCents: bigint;
  limitMode: "none" | "soft";
}

/**
 * The buckets the user approved: every bucket in the plan with an amount.
 * Discretionary buckets start with a soft limit, others with none (§6.8).
 */
export function approvedBuckets(plan: PlanSuggestions): ApprovedBucket[] {
  return plan.buckets
    .filter((bucket) => bucket.amountCents !== null)
    .map((bucket) => ({
      key: bucket.key,
      name: bucket.name,
      bucketType: bucket.bucketType,
      monthlyTargetCents: bucket.amountCents!,
      limitMode: bucket.bucketType === "discretionary" ? "soft" : "none",
    }));
}
