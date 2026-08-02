export type TransactionType =
  | "income"
  | "expense"
  | "transfer_out"
  | "transfer_in"
  | "credit_card_purchase"
  | "credit_card_payment"
  | "reimbursement";

export interface AccountBalance {
  accountId: string;
  balanceCents: bigint;
  isEmergencySavings: boolean;
  accountType: "checking" | "savings" | "credit_card" | "cash" | "other";
}

export interface SafeToSpendObligation {
  id: string;
  label: string;
  amountCents: bigint;
  dueDate?: string;
}

export interface ReimbursementRecord {
  id: string;
  amountCents: bigint;
  status: "pending" | "received" | "cancelled";
}

export interface TransactionRecord {
  id: string;
  transactionType: TransactionType;
  amountCents: bigint;
  occurredAt: string;
  accountId: string;
}

export interface PaycheckAllocationInput {
  paycheckId: string;
  paycheckAmountCents: bigint;
  allocations: Array<{
    label: string;
    amountCents: bigint;
    recurringBillId?: string;
  }>;
}

export interface DebtPaymentInput {
  totalPaymentCents: bigint;
  minimumPaymentCents: bigint;
}

export interface DebtPaymentSplit {
  minimumCents: bigint;
  extraCents: bigint;
}

export interface PromotionalBalance {
  id: string;
  debtId: string;
  debtName: string;
  balanceCents: bigint;
  expiresOn: string;
  isDeferredInterest: boolean;
}

export interface PromotionalBalanceWarning extends PromotionalBalance {
  daysUntilExpiration: number;
  severity: "info" | "warning" | "critical";
}

export interface RevolvingDebtSnapshot {
  openingBalanceCents: bigint;
  closingBalanceCents: bigint;
  purchasesCents: bigint;
  paymentsCents: bigint;
}

export interface MonthlyCashFlowSummary {
  incomeCents: bigint;
  spendingCents: bigint;
  netCashFlowCents: bigint;
  transferVolumeCents: bigint;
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
  // Signed: positive contributes to safe-to-spend, negative reserves against it.
  // Summing every lineItem's amountCents reproduces `amountCents` exactly, so
  // every dollar in the result is traceable to a specific input (rules.md: "the
  // user must be able to inspect every included item").
  amountCents: bigint;
  dueDate?: string;
}

export interface SafeToSpendInput {
  horizonStart: string;
  horizonEnd: string;
  accounts: AccountBalance[];
  confirmedIncomeCents: bigint;
  committedBills: SafeToSpendObligation[];
  committedMinimumDebtPayments: SafeToSpendObligation[];
  committedExtraDebtPayments: SafeToSpendObligation[];
  committedSavings: SafeToSpendObligation[];
  committedGoalContributions: SafeToSpendObligation[];
  requiredCashBufferCents: bigint;
  pendingAuthorizationsCents: bigint;
  // Only set when the user explicitly models an emergency withdrawal (rules.md #6).
  // Emergency balances are otherwise excluded from safe-to-spend entirely.
  emergencyWithdrawalCents?: bigint;
}

export interface SafeToSpendResult {
  amountCents: bigint;
  horizonStart: string;
  horizonEnd: string;
  spendableCashCents: bigint;
  reservedCents: bigint;
  lineItems: SafeToSpendLineItem[];
  warnings: string[];
  assumptions: string[];
}

export interface SavingsRateResult {
  savingsCents: bigint;
  incomeCents: bigint;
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
