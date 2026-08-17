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
}

export interface SafeToSpendObligation {
  id: string;
  label: string;
  amountCents: MoneyCents;
  dueDate?: string;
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
  discretionaryRemainingCents: MoneyCents;
  assumptions: string[];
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

export type AllocationStatus =
  "planned" | "reserved" | "transferred" | "paid" | "reconciled";

export const REALIZED_ALLOCATION_STATUSES: readonly AllocationStatus[] = [
  "reserved",
  "transferred",
  "paid",
  "reconciled",
];

export type GoalTrajectoryCategory =
  "ahead" | "on_track" | "behind" | "at_risk" | "insufficient_data";

export interface AprRatePoint {
  aprBasisPoints: number;
  /** ISO timestamptz; compared by calendar date (UTC) against as-of. */
  effectiveAt: string;
}

export interface GoalTrajectoryDebtInput {
  balanceCents: MoneyCents;
  currentAprBasisPoints: number;
  aprHistory: AprRatePoint[];
}

export interface GoalTrajectoryInput {
  goalId: string;
  goalType: GoalType;
  targetCents: MoneyCents;
  currentFundedCents: MoneyCents;
  targetDate: string | null;
  fundingRateCentsPerPeriod: MoneyCents;
  periodDays: number;
  asOfDate: string;
  debt?: GoalTrajectoryDebtInput;
}

export interface GoalTrajectoryResult {
  category: GoalTrajectoryCategory;
  projectedCompletionDate: string | null;
  gapToTargetCents: MoneyCents;
  projectedPayoffDate: string | null;
  totalInterestCents: MoneyCents | null;
  inputs: GoalTrajectoryInput;
  assumptions: string[];
}

export interface GoalSummary {
  id: string;
  name: string;
  targetCents: MoneyCents;
  currentCents: MoneyCents;
  status: "active" | "paused" | "completed" | "cancelled";
  priority: number;
  targetDate?: string | null;
}

export interface GoalWithTrajectory extends GoalSummary {
  goalType: GoalType;
  linkedDebtId: string | null;
  trajectory: GoalTrajectoryResult;
}
