import { formatIsoDate, formatIsoMonth } from "@/lib/dates/format";
import { formatCents } from "@/lib/money/format";
import { centsToDollarInput } from "@/lib/money/parse";
import type { BucketType, BudgetPlan } from "@/types/finance";
import type {
  BucketGroupView,
  BucketPurpose,
  BucketTypeOption,
  BudgetsViewModel,
  CapType,
} from "./types";

/**
 * `bucket_type` already encodes both what a bucket is for and, for spending,
 * whether it is essential. The product separates those two ideas; the schema
 * does not need to (see docs/sprint-1b-implementation-plan.md, Ticket 7).
 */
const BUCKET_TYPE_INFO: Record<
  BucketType,
  { purpose: BucketPurpose; classificationLabel: string | null; label: string }
> = {
  essential: {
    purpose: "spending",
    classificationLabel: "Essential",
    label: "Essential spending",
  },
  discretionary: {
    purpose: "spending",
    classificationLabel: "Discretionary",
    label: "Discretionary spending",
  },
  savings: { purpose: "savings", classificationLabel: null, label: "Savings" },
  goal: {
    purpose: "savings",
    classificationLabel: null,
    label: "Savings (goal)",
  },
  debt: { purpose: "debt", classificationLabel: null, label: "Debt" },
};

/** Page description, shared by the screen and its loading and empty states. */
export const BUDGETS_DESCRIPTION =
  "Your monthly plan: what each bucket is for and how much you plan to put in it.";

const PURPOSE_ORDER: BucketPurpose[] = ["spending", "savings", "debt"];

const PURPOSE_LABELS: Record<BucketPurpose, string> = {
  spending: "Spending",
  savings: "Savings",
  debt: "Debt",
};

const CAP_LABELS: Record<CapType, string> = {
  none: "No limit",
  soft: "Soft limit",
  hard: "Hard limit",
};

/** The types offered when creating a bucket. */
const SELECTABLE_TYPES: BucketType[] = [
  "essential",
  "discretionary",
  "savings",
  "debt",
];

export const CAP_OPTIONS: { value: CapType; label: string }[] = [
  { value: "none", label: CAP_LABELS.none },
  { value: "soft", label: CAP_LABELS.soft },
  { value: "hard", label: CAP_LABELS.hard },
];

/**
 * Type choices for the bucket form. A bucket that already has a type outside
 * the usual four keeps it as an option, so opening and saving the form never
 * changes its type by accident.
 */
export function bucketTypeOptions(current?: BucketType): BucketTypeOption[] {
  const types =
    current && !SELECTABLE_TYPES.includes(current)
      ? [...SELECTABLE_TYPES, current]
      : SELECTABLE_TYPES;
  return types.map((value) => ({
    value,
    label: BUCKET_TYPE_INFO[value].label,
  }));
}

/** Turns the month's plan into display strings, grouped by purpose. */
export function buildBudgetsViewModel(plan: BudgetPlan): BudgetsViewModel {
  const groups = PURPOSE_ORDER.map((purpose): BucketGroupView => ({
    purpose,
    label: PURPOSE_LABELS[purpose],
    buckets: plan.buckets
      .filter(
        (bucket) => BUCKET_TYPE_INFO[bucket.bucketType].purpose === purpose,
      )
      .map((bucket) => ({
        id: bucket.id,
        name: bucket.name,
        bucketType: bucket.bucketType,
        purpose,
        classificationLabel:
          BUCKET_TYPE_INFO[bucket.bucketType].classificationLabel,
        planned: formatCents(bucket.plannedCents),
        plannedInput: centsToDollarInput(bucket.plannedCents),
        capType: bucket.capType,
        capLabel: CAP_LABELS[bucket.capType],
        fundedGoal: bucket.fundedGoal,
      })),
  })).filter((group) => group.buckets.length > 0);

  return {
    monthLabel: formatIsoMonth(plan.monthStartsOn),
    totalPlanned: formatCents(plan.totalPlannedCents),
    groups,
    archived: plan.archived.map((bucket) => ({
      id: bucket.id,
      name: bucket.name,
      typeLabel: BUCKET_TYPE_INFO[bucket.bucketType].label,
      archivedOn: formatIsoDate(bucket.archivedAt.slice(0, 10)),
    })),
  };
}
