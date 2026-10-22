export type MoneyCents = bigint;

export type TransactionType =
  | "purchase"
  | "income"
  | "transfer_in"
  | "transfer_out"
  | "credit_card_payment"
  | "debt_payment"
  | "refund"
  | "fee"
  | "interest"
  | "reimbursement"
  | "cash_withdrawal"
  | "other";

export type AccountType =
  | "checking"
  | "savings"
  | "hysa"
  | "credit_card"
  | "loan"
  | "mortgage"
  | "investment"
  | "retirement"
  | "cash"
  | "other";

export type BucketType =
  "essential" | "discretionary" | "debt" | "savings" | "goal";

export type TransactionStatus =
  "pending" | "settled" | "void" | "pending_categorization";

export interface AccountBalance {
  accountId: string;
  balanceCents: MoneyCents;
  isEmergencySavings: boolean;
  accountType: AccountType;
  /** Present when the caller is checking how old the balance is. */
  name?: string;
  /** When the balance was confirmed. Null means never. Omit to skip the check. */
  balanceAsOf?: string | null;
}

/** What an account is used for. Which roles fit which type: domain/accounts. */
export type AccountRole =
  | "spending"
  | "bills"
  | "reserve"
  | "emergency"
  | "external_bill_pay"
  | "debt"
  | "investment";

/** How a record arrived. It never changes how a record is calculated. */
export type RecordSource = "manual" | "csv" | "plaid";

export interface FinancialAccountRecord {
  id: string;
  name: string;
  accountType: AccountType;
  role: AccountRole;
  institutionName: string | null;
  /** Last four digits at most; never more is stored. */
  maskedIdentifier: string | null;
  /**
   * For assets, the balance held. For debts (credit card, loan, mortgage),
   * the amount owed. A cache: history is in account_balance_snapshots.
   */
  balanceCents: MoneyCents;
  /** When the balance was last confirmed; null if it never was. */
  balanceAsOf: string | null;
  closedAt: string | null;
  source: RecordSource;
}

export interface SafeToSpendObligation {
  id: string;
  label: string;
  amountCents: MoneyCents;
  dueDate?: string;
  /** Present when the obligation originates from a budget bucket allocation. */
  sourceBucketId?: string;
}

export interface ReimbursementRecord {
  id: string;
  amountCents: MoneyCents;
  status: "pending" | "received" | "cancelled";
  expectedCents?: MoneyCents;
  receivedCents?: MoneyCents;
}

export interface TransactionRecord {
  id: string;
  transactionType: TransactionType;
  amountCents: MoneyCents;
  occurredAt: string;
  accountId: string;
  bucketId?: string | null;
  status?: TransactionStatus;
  isExcludedFromSpending?: boolean;
}

export interface PaycheckAllocationInput {
  paycheckId: string;
  paycheckAmountCents: MoneyCents;
  allocations: Array<{
    label: string;
    amountCents: MoneyCents;
    recurringBillId?: string;
  }>;
}

export interface DebtPaymentInput {
  totalPaymentCents: MoneyCents;
  minimumPaymentCents: MoneyCents;
}

export interface DebtPaymentSplit {
  minimumCents: MoneyCents;
  extraCents: MoneyCents;
}

export interface PromotionalBalance {
  id: string;
  debtId: string;
  debtName: string;
  balanceCents: MoneyCents;
  expiresOn: string;
  isDeferredInterest: boolean;
}

export interface PromotionalBalanceWarning extends PromotionalBalance {
  daysUntilExpiration: number;
  /** The 90, 60, 30, 14, or 7 day mark this balance has reached. */
  thresholdDays: number;
  severity: "info" | "warning" | "critical";
}

export interface RevolvingDebtSnapshot {
  openingBalanceCents: MoneyCents;
  closingBalanceCents: MoneyCents;
  purchasesCents: MoneyCents;
  paymentsCents: MoneyCents;
}

export interface MonthlyCashFlowSummary {
  incomeCents: MoneyCents;
  spendingCents: MoneyCents;
  netCashFlowCents: MoneyCents;
  transferVolumeCents: MoneyCents;
}

export type SafeToSpendLineItemType =
  | "spendable_cash"
  | "confirmed_income"
  | "committed_bill"
  | "minimum_debt_payment"
  | "extra_debt_payment"
  | "committed_savings"
  | "goal_contribution"
  | "cash_buffer"
  | "pending_authorization"
  | "emergency_withdrawal";

export interface SafeToSpendLineItem {
  type: SafeToSpendLineItemType;
  label: string;
  amountCents: MoneyCents;
  dueDate?: string;
}

export interface SafeToSpendInput {
  horizonStart: string;
  horizonEnd: string;
  accounts: AccountBalance[];
  confirmedIncomeCents: MoneyCents;
  committedBills: SafeToSpendObligation[];
  committedMinimumDebtPayments: SafeToSpendObligation[];
  committedExtraDebtPayments: SafeToSpendObligation[];
  committedSavings: SafeToSpendObligation[];
  committedGoalContributions: SafeToSpendObligation[];
  requiredCashBufferCents: MoneyCents;
  pendingAuthorizationsCents: MoneyCents;
  emergencyWithdrawalCents?: MoneyCents;
}

export interface SafeToSpendResult {
  amountCents: MoneyCents;
  horizonStart: string;
  horizonEnd: string;
  spendableCashCents: MoneyCents;
  reservedCents: MoneyCents;
  lineItems: SafeToSpendLineItem[];
  warnings: string[];
  assumptions: string[];
  /** Alias for product language in sprint_1.md */
  safeToSpendCents?: MoneyCents;
  nextPaycheckDate?: string;
}

export interface SavingsRateResult {
  savingsCents: MoneyCents;
  incomeCents: MoneyCents;
  rateBasisPoints: number;
  projectionLabel: string;
}

export interface PaycheckScheduleInput {
  anchorDate: string;
  year: number;
  month: number;
}

export interface PaycheckInMonth {
  expectedOn: string;
  isThirdPaycheck: boolean;
}

export interface BudgetBucketTargetInput {
  bucketId: string;
  bucketType: BucketType;
  name: string;
  plannedCents: MoneyCents;
  rolloverAppliedCents?: MoneyCents;
}

export interface BudgetSpendEntry {
  bucketId: string;
  amountCents: MoneyCents;
  transactionType: TransactionType;
  status: TransactionStatus;
  isExcludedFromSpending?: boolean;
}

export interface BudgetRemainingBucketResult {
  bucketId: string;
  name: string;
  bucketType: BucketType;
  plannedCents: MoneyCents;
  committedSpendCents: MoneyCents;
  settledSpendCents: MoneyCents;
  remainingCents: MoneyCents;
  overageCents: MoneyCents;
  rolloverAppliedCents: MoneyCents;
}

export interface BudgetRemainingResult {
  periodId: string;
  buckets: BudgetRemainingBucketResult[];
  /** Sum of every bucket's planned amount for the period. */
  totalPlannedCents: MoneyCents;
  discretionaryRemainingCents: MoneyCents;
  /**
   * False until at least one transaction counts toward a bucket. Without
   * spending, "remaining" is just the plan restated and must not be shown as
   * if it were measured.
   */
  hasSpendActivity: boolean;
  assumptions: string[];
}

/** One active bucket in a month's plan. */
export interface PlanBucket {
  id: string;
  name: string;
  bucketType: BucketType;
  /** Effective amount for the month: that month's row, else the default. */
  plannedCents: MoneyCents;
  capType: "none" | "soft" | "hard";
  fundedGoal: { id: string; name: string } | null;
}

export interface ArchivedBucket {
  id: string;
  name: string;
  bucketType: BucketType;
  /** ISO timestamp. */
  archivedAt: string;
}

/** The user's plan for one month, as the Budgets tab reads it. */
export interface BudgetPlan {
  /** First day of the month the plan is for (YYYY-MM-DD). */
  monthStartsOn: string;
  buckets: PlanBucket[];
  totalPlannedCents: MoneyCents;
  archived: ArchivedBucket[];
}

export interface CategorizationRule {
  id: string;
  matchType: "contains" | "regex" | "exact";
  matchPattern: string;
  priority: number;
  transactionType?: TransactionType | null;
  bucketId?: string | null;
  merchantId?: string | null;
  isActive: boolean;
}

export interface CategorizationSuggestion {
  transactionType?: TransactionType;
  bucketId?: string;
  merchantId?: string;
  matchedRuleId?: string;
}

export interface ReconciliationVariance {
  kind:
    "paycheck" | "bill" | "allocation" | "month_end_cash" | "import_vs_bill";
  expectedCents: MoneyCents;
  actualCents: MoneyCents;
  varianceCents: MoneyCents;
  unexplained: boolean;
  references: Record<string, string>;
}

export type GoalType =
  | "emergency_fund"
  | "debt_payoff"
  | "promo_payoff"
  | "sinking_fund"
  | "future_purchase"
  | "retirement"
  | "investment"
  | "travel"
  | "home_maintenance"
  | "custom";

export interface GoalFundingBucket {
  bucketId: string;
  bucketName: string;
  bucketType: BucketType;
  recurringCommittedCents: MoneyCents;
}

export type GoalTrajectoryStatus = "funded" | "on_track" | "off_track";

/**
 * The monthly amount a savings goal needs to reach its target date, or why
 * there is no single number. Derived on every read, never stored.
 */
export type RequiredMonthlyAllocation =
  | { status: "funded" }
  | { status: "no_target_date"; remainingCents: MoneyCents }
  | { status: "target_date_passed"; remainingCents: MoneyCents }
  | { status: "due_within_a_month"; remainingCents: MoneyCents }
  | {
      status: "required";
      requiredMonthlyCents: MoneyCents;
      /** Monthly contributions that land on or before the target date. */
      months: number;
      remainingCents: MoneyCents;
    };

/** Derived linear projection — never stored as authoritative money. */
export interface GoalTrajectory {
  status: GoalTrajectoryStatus;
  projectedCompletionDate: string | null;
  monthsRemaining: number | null;
  remainingCents: MoneyCents;
  recurringCommittedCents: MoneyCents;
  assumptions: string[];
}

/**
 * A goal's money, named for what it means. Savings goals accumulate toward a
 * target; debt goals pay down a balance. The two are never interchangeable,
 * so each has its own field names (see src/domain/goals/goal-amounts.ts).
 */
export type GoalAmounts =
  | {
      kind: "savings";
      /** The amount to accumulate. */
      targetCents: MoneyCents;
      /** The amount funded so far — the authoritative figure for progress. */
      fundedCents: MoneyCents;
    }
  | {
      kind: "debt";
      /** The balance to eliminate, as entered when the goal was created. */
      startingBalanceCents: MoneyCents;
      /** The amount paid toward it so far. */
      paidDownCents: MoneyCents;
    };

/** `cancelled` is what the product calls archived. */
export type GoalStatus = "active" | "paused" | "completed" | "cancelled";

/** Why a goal has no projection. Each reads differently to the user. */
export type GoalForecastUnavailableReason =
  /** Completed or archived: there is nothing left to project. */
  | "not_active"
  /** Paused: the money may still be budgeted, but the goal is not on track. */
  | "paused"
  /** An honest payoff date needs interest, and so rate history. */
  | "debt_requires_rate_history"
  /** No bucket funds it — including when its bucket was archived. */
  | "no_funding_source";

/** A labeled projection, or the reason there is not one. Never stored. */
export type GoalForecast =
  | { status: "available"; trajectory: GoalTrajectory }
  | { status: "unavailable"; reason: GoalForecastUnavailableReason };

export interface GoalRecord {
  id: string;
  name: string;
  goalType: GoalType;
  amounts: GoalAmounts;
  status: GoalStatus;
  priority: number;
  targetDate?: string | null;
  /** Set when this goal reads its balance from a debt. */
  linkedDebtId?: string | null;
}

export interface GoalSummary extends GoalRecord {
  /** The bucket that funds the goal — at most one. */
  fundingBuckets: GoalFundingBucket[];
  /** The linked debt's live balance, when the goal has one. */
  linkedDebt?: { name: string; balanceCents: MoneyCents } | null;
  forecast: GoalForecast;
  /** Null for debt goals and for goals that are not active. */
  requiredMonthly: RequiredMonthlyAllocation | null;
}
