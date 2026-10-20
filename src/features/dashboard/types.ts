export const feature = "dashboard" as const;

/**
 * UI-facing dashboard shapes. Money is already formatted to strings here, so
 * the view renders these and computes nothing.
 */

export type SafeToSpendView =
  | {
      status: "unavailable";
      /** Plain-language inputs that must exist before an amount is shown. */
      missing: string[];
    }
  | {
      /** Every input is on file; the amount waits for Phase 4. */
      status: "withheld";
    }
  | {
      status: "available";
      amount: string;
      nextPaycheckDate: string;
      lineItems: { key: string; label: string; amount: string }[];
      warnings: string[];
      assumptions: string[];
    };

export interface PlannedBucketView {
  id: string;
  name: string;
  typeLabel: string;
  planned: string;
  /** Null until the period has spending to measure against the plan. */
  remaining: string | null;
}

export type BudgetView =
  | { status: "setup_incomplete" }
  | { status: "no_buckets" }
  | {
      /** `planned`: the plan only. `tracking`: spending has been recorded. */
      status: "planned" | "tracking";
      totalPlanned: string;
      /** Null in the `planned` state for the same reason as `remaining`. */
      discretionaryRemaining: string | null;
      buckets: PlannedBucketView[];
    };

export interface GoalView {
  id: string;
  name: string;
  /** e.g. "$300.00 / $2,000.00" or, for a debt goal, "Starting balance $3,400.00". */
  amountLabel: string;
  /** 0–100, or null when progress is not meaningful (debt goals). */
  progress: number | null;
  fundingLabel: string;
  forecastLabel: string | null;
}

export interface DashboardViewModel {
  /** True until first-run setup has saved a plan. */
  setupIncomplete: boolean;
  safeToSpend: SafeToSpendView;
  budget: BudgetView;
  goals: GoalView[];
}
