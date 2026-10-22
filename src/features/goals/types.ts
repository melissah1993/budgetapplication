import type { GoalPriority } from "@/lib/validation/goal";
import type { BucketType, GoalStatus, GoalType } from "@/types/finance";

export const feature = "goals" as const;

/**
 * UI-facing shapes for the Goals tab. Money is already formatted; the view
 * renders these and computes nothing.
 */

/** Matches `StatusBadge`'s tones; never conveyed by color alone. */
export type BadgeTone = "success" | "warning" | "danger" | "info" | "neutral";

export interface GoalBadgeView {
  tone: BadgeTone;
  label: string;
}

/** The goal form's fields, as text, for creating or editing a goal. */
export interface GoalFormValues {
  id: string | null;
  name: string;
  goalType: GoalType;
  /** Target of a savings goal, or starting balance of a debt goal. */
  goalAmount: string;
  /** Saved so far, or paid so far. */
  progressAmount: string;
  /** YYYY-MM-DD, or empty for no target date. */
  targetDate: string;
  priority: GoalPriority;
  fundingBucketId: string | null;
  linkedDebtId: string | null;
}

export interface GoalCardView {
  id: string;
  name: string;
  typeLabel: string;
  kind: "savings" | "debt";
  status: GoalStatus;
  priorityLabel: string;
  badges: GoalBadgeView[];
  /** e.g. "$500.00 / $2,000.00", or "Starting balance $3,400.00". */
  amountLabel: string;
  /** 0–100, or null when progress is not meaningful (debt goals). */
  progress: number | null;
  /** The funding bucket and its monthly amount, or "No funding source". */
  fundingLabel: string;
  /** Name of the funding bucket, for confirmations that would release it. */
  fundingBucketName: string | null;
  /** A labeled projection, or the plain reason there is none. */
  forecastLabel: string | null;
  /**
   * What reaching the target date would take each month, beside what the
   * bucket gives now — or null when there is nothing to say.
   */
  requiredLabel: string | null;
  targetDateLabel: string;
  /** Shown on demand: what the projection assumes. */
  assumptions: string[];
  form: GoalFormValues;
}

/** A bucket that could fund a goal, with what it funds today. */
export interface FundingOptionView {
  id: string;
  name: string;
  bucketType: BucketType;
  /** The bucket's monthly amount, formatted. */
  monthly: string;
  fundsGoalId: string | null;
  fundsGoalName: string | null;
}

export interface GoalsViewModel {
  /** Active and paused goals, highest priority first. */
  open: GoalCardView[];
  completed: GoalCardView[];
  archived: GoalCardView[];
  fundingOptions: FundingOptionView[];
  /** Debts a debt-payoff goal can read its balance from. */
  debtOptions: { id: string; name: string }[];
}

export interface GoalTypeOption {
  value: GoalType;
  label: string;
}
