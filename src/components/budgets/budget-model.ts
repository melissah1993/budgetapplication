/**
 * Sprint 1B — Budget Management
 *
 * Client-side model for the Budgets management screen. Money is kept in
 * whole-dollar numbers for this prototype (consistent with the first-run
 * setup flow); the backend is expected to persist integer cents (bigint).
 *
 * Transaction ingestion is NOT implemented yet, so this model intentionally
 * contains no "spent" / "pending" / "remaining" values. Those are derived
 * from transactions and must not be faked in production-oriented UI.
 */

import {
  type BucketType,
  type LimitMode,
  BUCKET_TYPE_LABELS,
  BUCKET_TYPE_ORDER,
  BUCKET_TYPE_VARIANT,
  formatUSD,
  nextId,
} from "@/components/setup/setup-types";

export {
  type BucketType,
  type LimitMode,
  BUCKET_TYPE_LABELS,
  BUCKET_TYPE_ORDER,
  BUCKET_TYPE_VARIANT,
  formatUSD,
  nextId,
};

export interface ManagedBucket {
  id: string;
  name: string;
  type: BucketType;
  /** Monthly target in whole dollars (prototype). */
  monthlyTarget: number;
  limitMode: LimitMode;
  /**
   * Optional spending limit in whole dollars. Only meaningful when
   * limitMode is "soft" or "hard". Null when no limit is set.
   */
  limitAmount: number | null;
  /** Active buckets participate in budgeting; archived ones are retained. */
  active: boolean;
}

export const LIMIT_MODE_LABELS: Record<LimitMode, string> = {
  none: "No limit",
  soft: "Soft limit",
  hard: "Hard limit",
};

export const LIMIT_MODE_ORDER: LimitMode[] = ["none", "soft", "hard"];

/** Synthetic starting data so the screen communicates real structure. */
export const SEED_BUCKETS: Omit<ManagedBucket, "id">[] = [
  {
    name: "Housing",
    type: "essential",
    monthlyTarget: 1800,
    limitMode: "hard",
    limitAmount: 1800,
    active: true,
  },
  {
    name: "Utilities",
    type: "essential",
    monthlyTarget: 220,
    limitMode: "none",
    limitAmount: null,
    active: true,
  },
  {
    name: "Transportation",
    type: "essential",
    monthlyTarget: 260,
    limitMode: "none",
    limitAmount: null,
    active: true,
  },
  {
    name: "Groceries",
    type: "essential",
    monthlyTarget: 650,
    limitMode: "soft",
    limitAmount: 700,
    active: true,
  },
  {
    name: "Dining & Coffee",
    type: "discretionary",
    monthlyTarget: 300,
    limitMode: "soft",
    limitAmount: 350,
    active: true,
  },
  {
    name: "Health & Fitness",
    type: "essential",
    monthlyTarget: 120,
    limitMode: "none",
    limitAmount: null,
    active: true,
  },
  {
    name: "Subscriptions",
    type: "discretionary",
    monthlyTarget: 60,
    limitMode: "soft",
    limitAmount: 75,
    active: true,
  },
  {
    name: "Travel",
    type: "savings",
    monthlyTarget: 200,
    limitMode: "none",
    limitAmount: null,
    active: true,
  },
  {
    name: "Credit Card Paydown",
    type: "debt",
    monthlyTarget: 400,
    limitMode: "none",
    limitAmount: null,
    active: true,
  },
  {
    name: "Beauty",
    type: "discretionary",
    monthlyTarget: 90,
    limitMode: "soft",
    limitAmount: 120,
    active: false,
  },
];

export function buildSeedBuckets(): ManagedBucket[] {
  return SEED_BUCKETS.map((b) => ({ ...b, id: nextId("bucket") }));
}

export function makeEmptyBucket(): ManagedBucket {
  return {
    id: nextId("bucket"),
    name: "",
    type: "discretionary",
    monthlyTarget: 100,
    limitMode: "none",
    limitAmount: null,
    active: true,
  };
}

/** Sum of monthly targets for active buckets, in whole dollars. */
export function totalActiveTarget(buckets: ManagedBucket[]): number {
  return buckets
    .filter((b) => b.active)
    .reduce(
      (sum, b) =>
        sum + (Number.isFinite(b.monthlyTarget) ? b.monthlyTarget : 0),
      0,
    );
}

/** Sum of monthly targets for active buckets of a given type. */
export function targetByType(
  buckets: ManagedBucket[],
  type: BucketType,
): number {
  return buckets
    .filter((b) => b.active && b.type === type)
    .reduce(
      (sum, b) =>
        sum + (Number.isFinite(b.monthlyTarget) ? b.monthlyTarget : 0),
      0,
    );
}

export interface BucketValidation {
  name?: string;
  monthlyTarget?: string;
  limitAmount?: string;
}

/** Field-level validation for the create/edit form. */
export function validateBucket(
  draft: ManagedBucket,
  others: ManagedBucket[],
): BucketValidation {
  const errors: BucketValidation = {};
  const name = draft.name.trim();

  if (name.length === 0) {
    errors.name = "Give this bucket a name";
  } else if (
    others.some(
      (b) =>
        b.id !== draft.id && b.name.trim().toLowerCase() === name.toLowerCase(),
    )
  ) {
    errors.name = "A bucket with this name already exists";
  }

  if (!Number.isFinite(draft.monthlyTarget) || draft.monthlyTarget < 0) {
    errors.monthlyTarget = "Enter a target of $0 or more";
  }

  if (draft.limitMode !== "none") {
    if (
      draft.limitAmount === null ||
      !Number.isFinite(draft.limitAmount) ||
      draft.limitAmount <= 0
    ) {
      errors.limitAmount = "Set a limit amount above $0";
    }
  }

  return errors;
}

export function isBucketValid(errors: BucketValidation): boolean {
  return Object.keys(errors).length === 0;
}
