/**
 * How the transaction ledger reads a row: which way the money moved and
 * which group it belongs to. Pure; the amounts stay as stored (always
 * positive, rules.md General #1) and the sign is presentation.
 */
import type { TransactionStatus, TransactionType } from "@/types/finance";

export type LedgerDirection = "in" | "out";

const IN_TYPES = new Set<TransactionType>([
  "income",
  "transfer_in",
  "refund",
  "reimbursement",
]);
const OUT_TYPES = new Set<TransactionType>([
  "purchase",
  "transfer_out",
  "fee",
  "cash_withdrawal",
]);

/**
 * Which way money moved on the row's own account. Some types depend on the
 * account: a card or loan payment is money in on the debt it pays down and
 * money out of the account it came from; interest is charged on a debt and
 * earned on cash. Null when the row alone cannot say ("other").
 */
export function ledgerDirection(
  type: TransactionType,
  onLiabilityAccount: boolean,
): LedgerDirection | null {
  if (IN_TYPES.has(type)) return "in";
  if (OUT_TYPES.has(type)) return "out";
  if (type === "credit_card_payment" || type === "debt_payment") {
    return onLiabilityAccount ? "in" : "out";
  }
  if (type === "interest") return onLiabilityAccount ? "out" : "in";
  return null;
}

/** The ledger's "Show" filter. */
export const LEDGER_GROUPS = [
  "all",
  "spending",
  "income",
  "movement",
  "review",
] as const;

export type LedgerGroup = (typeof LEDGER_GROUPS)[number];

/**
 * The transaction types in each group. Transfers and card or loan payments
 * are their own group because they are never spending or income
 * (rules.md Transactions #2, #3). "review" is a status, not a type.
 */
export const LEDGER_GROUP_TYPES: Record<
  Exclude<LedgerGroup, "all" | "review">,
  readonly TransactionType[]
> = {
  spending: ["purchase", "fee", "interest", "cash_withdrawal"],
  income: ["income", "refund", "reimbursement", "other"],
  movement: [
    "transfer_in",
    "transfer_out",
    "credit_card_payment",
    "debt_payment",
  ],
};

/** The status a row is flagged with in the ledger, if any. */
export type LedgerFlag = "needs_review" | "pending" | "void" | "excluded";

export function ledgerFlag(
  status: TransactionStatus,
  isExcludedFromSpending: boolean,
): LedgerFlag | null {
  if (status === "pending_categorization") return "needs_review";
  if (status === "pending") return "pending";
  if (status === "void") return "void";
  if (isExcludedFromSpending) return "excluded";
  return null;
}

/** Types whose rows belong in a bucket; the others never do. */
export function takesBucket(type: TransactionType): boolean {
  return (
    LEDGER_GROUP_TYPES.spending.includes(type) ||
    type === "refund" ||
    type === "reimbursement" ||
    type === "debt_payment"
  );
}
