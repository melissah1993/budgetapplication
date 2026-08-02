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
  balanceCents: number;
  isEmergencySavings: boolean;
  accountType: "checking" | "savings" | "credit_card" | "cash" | "other";
}

export interface CommittedBill {
  id: string;
  name: string;
  amountCents: number;
  isCommitted: boolean;
}

export interface ReimbursementRecord {
  id: string;
  amountCents: number;
  status: "pending" | "received" | "cancelled";
}

export interface TransactionRecord {
  id: string;
  transactionType: TransactionType;
  amountCents: number;
  occurredAt: string;
  accountId: string;
}

export interface PaycheckAllocationInput {
  paycheckId: string;
  paycheckAmountCents: number;
  allocations: Array<{
    label: string;
    amountCents: number;
    recurringBillId?: string;
  }>;
}

export interface DebtPaymentInput {
  totalPaymentCents: number;
  minimumPaymentCents: number;
}

export interface DebtPaymentSplit {
  minimumCents: number;
  extraCents: number;
}

export interface PromotionalBalance {
  id: string;
  debtId: string;
  debtName: string;
  balanceCents: number;
  expiresOn: string;
  isDeferredInterest: boolean;
}

export interface PromotionalBalanceWarning extends PromotionalBalance {
  daysUntilExpiration: number;
  severity: "info" | "warning" | "critical";
}

export interface RevolvingDebtSnapshot {
  openingBalanceCents: number;
  closingBalanceCents: number;
  purchasesCents: number;
  paymentsCents: number;
}

export interface MonthlyCashFlowSummary {
  incomeCents: number;
  spendingCents: number;
  netCashFlowCents: number;
  transferVolumeCents: number;
}

export interface SafeToSpendResult {
  liquidCashCents: number;
  emergencySavingsCents: number;
  committedBillsCents: number;
  pendingReimbursementsCents: number;
  safeToSpendCents: number;
  assumptions: string[];
}

export interface SavingsRateResult {
  savingsCents: number;
  incomeCents: number;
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
