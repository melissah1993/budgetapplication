import type { MonthlyCashFlowSummary, TransactionRecord } from "@/types/finance";

const INCOME_TYPES = new Set(["income"]);
const SPENDING_TYPES = new Set(["expense", "credit_card_purchase"]);
const TRANSFER_TYPES = new Set(["transfer_in", "transfer_out"]);

export function summarizeMonthlyCashFlow(
  transactions: TransactionRecord[],
): MonthlyCashFlowSummary {
  let incomeCents = 0;
  let spendingCents = 0;
  let transferVolumeCents = 0;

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
  purchasesCents: number;
  paymentsCents: number;
  netChangeCents: number;
} {
  let purchasesCents = 0;
  let paymentsCents = 0;

  for (const transaction of transactions) {
    if (transaction.transactionType === "credit_card_purchase") {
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
  openingBalanceCents: number;
  closingBalanceCents: number;
  purchasesCents: number;
  paymentsCents: number;
}): {
  reportedChangeCents: number;
  impliedChangeCents: number;
  isDecliningWithoutNewCharges: boolean;
} {
  const reportedChangeCents =
    snapshot.closingBalanceCents - snapshot.openingBalanceCents;
  const impliedChangeCents = snapshot.purchasesCents - snapshot.paymentsCents;
  const isDecliningWithoutNewCharges =
    snapshot.purchasesCents === 0 && snapshot.closingBalanceCents < snapshot.openingBalanceCents;

  return {
    reportedChangeCents,
    impliedChangeCents,
    isDecliningWithoutNewCharges,
  };
}
