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
  /** Set only while the period is being tracked. */
  actual?: string;
  /** Uncapped. Null when the plan amount is zero. */
  percent?: number | null;
  percentLabel?: string | null;
  /** "Within plan" or "Over plan". Absent until spending is recorded. */
  usageLabel?: string;
  /** Set when spending is over the plan, instead of a "left" figure. */
  overLabel?: string;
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
      /** Set when discretionary spending is past the plan. */
      discretionaryOver: string | null;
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
  /** The funding bucket's monthly amount. Null when nothing funds the goal. */
  monthlyFunding: string | null;
  /** "On track", "Off track", or "Funded". Null when there is no forecast. */
  trackLabel: string | null;
  forecastLabel: string | null;
}

export interface PeriodView {
  /** "October 2026", or "Current month" when no date was supplied. */
  label: string;
  previousHref: string | null;
  nextHref: string | null;
}

export type CashPositionView =
  | {
      status: "unavailable";
      message: string;
      /** Emergency savings, labeled as excluded. Null when there are none. */
      protectedSavings: string | null;
    }
  | {
      status: "available";
      /** Spendable cash plus other cash. Emergency savings are not in this. */
      total: string;
      caption: string;
      protectedSavings: string | null;
      /** Cash is the latest confirmed balance, not a historical month. */
      timingLabel: "Today";
      /** Set when the open month is not the current month. */
      periodNote: string | null;
    };

export type MonthMetricView =
  | { status: "unavailable"; message: string; truncated: boolean }
  | {
      status: "actual";
      amount: string;
      /**
       * Month-over-month, only when both months are complete and measured.
       * The current month is still in progress, so it is not compared.
       */
      comparison: string | null;
      truncated: boolean;
    };

export interface SpendingSliceView {
  id: string;
  name: string;
  amount: string;
  percentLabel: string;
  /** Share of the slices on the chart, 0–100. */
  percent: number;
  href: string;
}

export type SpendingBreakdownView =
  | { status: "empty"; message: string }
  | {
      status: "ready";
      total: string;
      slices: SpendingSliceView[];
      /** Set when category nets do not add up to the month's spending total. */
      note: string | null;
      truncated: boolean;
    };

export interface FlowMonthView {
  key: string;
  label: string;
  income: string;
  spending: string;
  net: string;
  /** Bar height within the chart, 0–100. */
  incomeShare: number;
  spendingShare: number;
}

export type FlowSeriesView =
  | { status: "empty"; message: string }
  | {
      status: "actual";
      months: FlowMonthView[];
      summary: string;
      truncated: boolean;
    };

export interface UpcomingBillItemView {
  id: string;
  name: string;
  dueLabel: string;
  amount: string;
  /** "Expected" for a variable bill. Null for a fixed scheduled amount. */
  estimateLabel: string | null;
  accountLabel: string;
  statusLabel: string;
}

export type UpcomingBillsView =
  | { status: "empty"; message: string }
  | { status: "ready"; items: UpcomingBillItemView[] };

export interface DashboardViewModel {
  /** True until first-run setup has saved a plan. */
  setupIncomplete: boolean;
  period: PeriodView;
  /** Statement import is a real page only while that flag is on. */
  canImport: boolean;
  cash: CashPositionView;
  income: MonthMetricView;
  spending: MonthMetricView;
  /** Set when the month has rows that are neither income nor spending. */
  exclusionNote: string | null;
  safeToSpend: SafeToSpendView;
  spendingBreakdown: SpendingBreakdownView;
  flow: FlowSeriesView;
  /** Shown when the plan month is not the reporting month. */
  planMonthNote: string | null;
  budget: BudgetView;
  bills: UpcomingBillsView;
  goals: GoalView[];
}
