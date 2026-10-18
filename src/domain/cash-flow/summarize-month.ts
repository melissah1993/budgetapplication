import type {
  MonthlyCashFlowSummary,
  TransactionRecord,
} from "@/types/finance";

const INCOME_TYPES = new Set(["income"]);
const SPENDING_TYPES = new Set(["purchase", "fee"]);
/** Credits that reduce what was spent: rules.md Transactions #5, Reimbursements #6. */
const OFFSET_TYPES = new Set(["refund", "reimbursement"]);
const TRANSFER_TYPES = new Set(["transfer_in", "transfer_out"]);

/** Rows that never count: voided, not yet posted, or excluded by the user. */
function counts(transaction: TransactionRecord): boolean {
  return (
    transaction.status !== "void" &&
    transaction.status !== "pending" &&
    transaction.isExcludedFromSpending !== true
  );
}

/**
 * One month of ledger rows, with the same definition of spending the plan
 * suggestions use (statement-onboarding.md §6.5): purchases and fees, plus
 * cash withdrawals once categorized (rules.md Transactions #6), minus
 * refunds and received reimbursements, never below zero. Transfers, card
 * and debt payments, and pending or voided rows are never spending.
 */
export function summarizeMonthlyCashFlow(
  transactions: TransactionRecord[],
): MonthlyCashFlowSummary {
  let incomeCents = 0n;
  let grossSpendingCents = 0n;
  let offsetCents = 0n;
  let transferVolumeCents = 0n;

  for (const transaction of transactions) {
    if (!counts(transaction)) continue;
    const type = transaction.transactionType;
    if (INCOME_TYPES.has(type)) {
      incomeCents += transaction.amountCents;
    } else if (
      SPENDING_TYPES.has(type) ||
      (type === "cash_withdrawal" &&
        transaction.status !== "pending_categorization")
    ) {
      grossSpendingCents += transaction.amountCents;
    } else if (OFFSET_TYPES.has(type)) {
      offsetCents += transaction.amountCents;
    } else if (TRANSFER_TYPES.has(type)) {
      transferVolumeCents += transaction.amountCents;
    }
  }

  const net = grossSpendingCents - offsetCents;
  const spendingCents = net > 0n ? net : 0n;
  return {
    incomeCents,
    spendingCents,
    netCashFlowCents: incomeCents - spendingCents,
    transferVolumeCents,
  };
}

export function reportCreditCardActivity(transactions: TransactionRecord[]): {
  purchasesCents: bigint;
  paymentsCents: bigint;
  netChangeCents: bigint;
} {
  let purchasesCents = 0n;
  let paymentsCents = 0n;

  for (const transaction of transactions) {
    // Callers should pass credit-card account transactions only.
    // Legacy credit_card_purchase type was migrated to purchase.
    if (transaction.transactionType === "purchase") {
      purchasesCents += transaction.amountCents;
    }
    if (transaction.transactionType === "credit_card_payment") {
      paymentsCents += transaction.amountCents;
    }
  }

  return {
    purchasesCents,
    paymentsCents,
    netChangeCents: purchasesCents - paymentsCents,
  };
}

export function calculateNetRevolvingDebtChange(snapshot: {
  openingBalanceCents: bigint;
  closingBalanceCents: bigint;
  purchasesCents: bigint;
  paymentsCents: bigint;
}): {
  reportedChangeCents: bigint;
  impliedChangeCents: bigint;
  isDecliningWithoutNewCharges: boolean;
} {
  const reportedChangeCents =
    snapshot.closingBalanceCents - snapshot.openingBalanceCents;
  const impliedChangeCents = snapshot.purchasesCents - snapshot.paymentsCents;
  const isDecliningWithoutNewCharges =
    snapshot.purchasesCents === 0n &&
    snapshot.closingBalanceCents < snapshot.openingBalanceCents;

  return {
    reportedChangeCents,
    impliedChangeCents,
    isDecliningWithoutNewCharges,
  };
}
