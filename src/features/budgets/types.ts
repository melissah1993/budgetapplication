import type { BucketType } from "@/types/finance";

export const feature = "budgets" as const;

/**
 * UI-facing shapes for the Budgets tab. Money is already formatted; the view
 * renders these and computes nothing.
 */

/** What a bucket is for. Derived from `bucket_type`; not stored separately. */
export type BucketPurpose = "spending" | "savings" | "debt";

export type CapType = "none" | "soft" | "hard";

export interface BucketView {
  id: string;
  name: string;
  bucketType: BucketType;
  purpose: BucketPurpose;
  /** "Essential" or "Discretionary" for spending buckets; null otherwise. */
  classificationLabel: string | null;
  /** Planned amount for the month, formatted for display. */
  planned: string;
  /** The same amount as the text an amount field would hold, e.g. "650.50". */
  plannedInput: string;
  capType: CapType;
  capLabel: string;
  fundedGoal: { id: string; name: string } | null;
}

export interface BucketGroupView {
  purpose: BucketPurpose;
  label: string;
  buckets: BucketView[];
}

export interface ArchivedBucketView {
  id: string;
  name: string;
  typeLabel: string;
  /** Formatted calendar date. */
  archivedOn: string;
}

export interface BudgetsViewModel {
  /** e.g. "October 2026" */
  monthLabel: string;
  totalPlanned: string;
  /** Only groups that have at least one bucket, in a fixed order. */
  groups: BucketGroupView[];
  archived: ArchivedBucketView[];
}

export interface BucketTypeOption {
  value: BucketType;
  label: string;
}
