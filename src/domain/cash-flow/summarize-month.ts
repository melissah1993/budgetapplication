import type {
  MonthlyCashFlowSummary,
  TransactionRecord,
} from "@/types/finance";

const INCOME_TYPES = new Set(["income"]);
const SPENDING_TYPES = new Set(["purchase", "fee"]);
const TRANSFER_TYPES = new Set(["transfer_in", "transfer_out"]);

export function summarizeMonthlyCashFlow(
  transactions: TransactionRecord[],
): MonthlyCashFlowSummary {
  let incomeCents = 0n;
  let spendingCents = 0n;
  let transferVolumeCents = 0n;

  for (const transaction of transactions) {
    if (INCOME_TYPES.has(transaction.transactionType)) {
      incomeCents += transaction.amountCents;
    } else if (SPENDING_TYPES.has(transaction.transactionType)) {
      spendingCents += transaction.amountCents;
    } else if (TRANSFER_TYPES.has(transaction.transactionType)) {
      transferVolumeCents += transaction.amountCents;
    }
  }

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
