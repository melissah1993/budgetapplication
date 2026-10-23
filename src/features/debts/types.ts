import type { DebtType } from "@/domain/debt/record";

export const DEBTS_DESCRIPTION =
  "Balances, minimum payments, the rate in force today, and promotional deadlines.";

export const DEBT_TYPE_OPTIONS: { value: DebtType; label: string }[] = [
  { value: "revolving", label: "Credit card" },
  { value: "deferred_interest", label: "Deferred interest" },
  { value: "installment", label: "Installment loan" },
  { value: "auto", label: "Auto loan" },
  { value: "student", label: "Student loan" },
  { value: "mortgage", label: "Mortgage" },
  { value: "tax", label: "Tax debt" },
  { value: "pace", label: "PACE assessment" },
  { value: "other", label: "Other" },
];

export interface DebtFormValues {
  id: string | null;
  name: string;
  debtType: DebtType;
  balance: string;
  minimumPayment: string;
  apr: string;
  effectiveOn: string;
  accountId: string | null;
  markPaid: boolean;
}

export interface DebtRateView {
  effectiveOn: string;
  aprLabel: string;
}

export interface PromotionFormValues {
  id: string | null;
  debtId: string;
  balance: string;
  expiresOn: string;
  isDeferredInterest: boolean;
}

export interface PromotionView {
  id: string;
  /** Shown when the balance is not inside a deferred-interest warning window. */
  balanceLabel: string;
  /** Set only for a deferred-interest balance inside 90 days, including one already expired. */
  warningLabel: string | null;
  warningStatus: "info" | "warning" | "danger";
  warningBadge: string;
  throughLabel: string;
  form: PromotionFormValues;
}

export interface DebtView {
  id: string;
  name: string;
  typeLabel: string;
  balanceLabel: string;
  minimumLabel: string;
  aprLabel: string;
  accountLabel: string | null;
  paid: boolean;
  active: boolean;
  /** Older rates, newest first, not including the one in force. */
  earlierRates: DebtRateView[];
  /** A projection from the minimum payment. Absent when the balance is zero. */
  payoffLabel: string | null;
  /** Rates that take effect after today, soonest first. */
  scheduledRates: DebtRateView[];
  promotions: PromotionView[];
  form: DebtFormValues;
}

export interface DebtsViewModel {
  debts: DebtView[];
  accountOptions: { value: string; label: string }[];
  today: string;
}
