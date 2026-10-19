import type { BucketType } from "@/types/finance";

/**
 * The suggestion taxonomy (statement-onboarding.md §6.1). Labels match the
 * setup wizard's starter bucket names where one exists, so suggestions land
 * in buckets the user already recognizes.
 */
export const CATEGORY_KEYS = [
  "housing",
  "utilities",
  "transportation",
  "groceries",
  "health_fitness",
  "insurance",
  "home_maintenance",
  "childcare_education",
  "dining_coffee",
  "entertainment",
  "shopping",
  "personal_care",
  "subscriptions",
  "family_gifts",
  "travel",
  "cash_spending",
  "miscellaneous",
  "interest_fees",
  "debt_payments",
  "savings",
] as const;

export type CategoryKey = (typeof CATEGORY_KEYS)[number];

export type CategoryGroup =
  "essentials" | "lifestyle" | "costs_of_debt" | "obligations" | "savings";

export interface CategoryInfo {
  label: string;
  group: CategoryGroup;
  /** The bucket type a suggestion for this category starts with. */
  bucketType: Exclude<BucketType, "goal">;
}

export const CATEGORIES: Record<CategoryKey, CategoryInfo> = {
  housing: { label: "Housing", group: "essentials", bucketType: "essential" },
  utilities: {
    label: "Utilities",
    group: "essentials",
    bucketType: "essential",
  },
  transportation: {
    label: "Transportation",
    group: "essentials",
    bucketType: "essential",
  },
  groceries: {
    label: "Groceries",
    group: "essentials",
    bucketType: "essential",
  },
  health_fitness: {
    label: "Health & Fitness",
    group: "essentials",
    bucketType: "essential",
  },
  insurance: {
    label: "Insurance",
    group: "essentials",
    bucketType: "essential",
  },
  home_maintenance: {
    label: "Home Maintenance",
    group: "essentials",
    bucketType: "essential",
  },
  childcare_education: {
    label: "Childcare & Education",
    group: "essentials",
    bucketType: "essential",
  },
  dining_coffee: {
    label: "Dining & Coffee",
    group: "lifestyle",
    bucketType: "discretionary",
  },
  entertainment: {
    label: "Entertainment",
    group: "lifestyle",
    bucketType: "discretionary",
  },
  shopping: {
    label: "Shopping",
    group: "lifestyle",
    bucketType: "discretionary",
  },
  personal_care: {
    label: "Personal Care",
    group: "lifestyle",
    bucketType: "discretionary",
  },
  subscriptions: {
    label: "Subscriptions",
    group: "lifestyle",
    bucketType: "discretionary",
  },
  family_gifts: {
    label: "Family & Gifts",
    group: "lifestyle",
    bucketType: "discretionary",
  },
  travel: { label: "Travel", group: "lifestyle", bucketType: "discretionary" },
  cash_spending: {
    label: "Cash spending",
    group: "lifestyle",
    bucketType: "discretionary",
  },
  miscellaneous: {
    label: "Miscellaneous",
    group: "lifestyle",
    bucketType: "discretionary",
  },
  interest_fees: {
    label: "Interest & fees",
    group: "costs_of_debt",
    bucketType: "essential",
  },
  debt_payments: {
    label: "Debt Payments",
    group: "obligations",
    bucketType: "debt",
  },
  savings: { label: "Savings", group: "savings", bucketType: "savings" },
};

export function isCategoryKey(value: string): value is CategoryKey {
  return (CATEGORY_KEYS as readonly string[]).includes(value);
}
