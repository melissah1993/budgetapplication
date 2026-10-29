import { describe, expect, it } from "vitest";
import { spendingByCategory } from "@/domain/cash-flow/spending-by-category";
import { summarizeMonthlyCashFlow } from "@/domain/cash-flow/summarize-month";
import type { TransactionRecord, TransactionType } from "@/types/finance";

const DINING = "22222222-2222-2222-2222-222222222222";
const GROCERIES = "33333333-3333-3333-3333-333333333333";

function row(
  transactionType: TransactionType,
  amountCents: bigint,
  bucketId: string | null = DINING,
): TransactionRecord {
  return {
    id: `${transactionType}-${amountCents}-${bucketId}`,
    transactionType,
    amountCents,
    occurredAt: "2026-10-04",
    accountId: "account",
    bucketId,
    status: "settled",
    isExcludedFromSpending: false,
  };
}

describe("spendingByCategory", () => {
  it("matches the month total and drops transfers, card payments, and debt payments", () => {
    const transactions = [
      row("purchase", 8_000n, DINING),
      row("purchase", 2_000n, GROCERIES),
      row("fee", 500n, DINING),
      row("refund", 1_000n, DINING),
      row("transfer_out", 9_000n),
      row("transfer_in", 9_000n),
      row("credit_card_payment", 4_000n),
      row("debt_payment", 3_000n),
      row("income", 20_000n, null),
    ];

    const grouped = spendingByCategory(transactions);

    expect(grouped.spendingCents).toBe(
      summarizeMonthlyCashFlow(transactions).spendingCents,
    );
    expect(grouped.spendingCents).toBe(9_500n);
    expect(grouped.categories).toEqual([
      { bucketId: DINING, netCents: 7_500n },
      { bucketId: GROCERIES, netCents: 2_000n },
    ]);
  });

  it("keeps a refund that exceeds its category out of the positive slices", () => {
    const grouped = spendingByCategory([
      row("purchase", 1_000n, DINING),
      row("refund", 4_000n, DINING),
      row("purchase", 2_000n, GROCERIES),
    ]);

    expect(grouped.spendingCents).toBe(0n);
    expect(grouped.categories.find((item) => item.bucketId === DINING)).toEqual(
      { bucketId: DINING, netCents: -3_000n },
    );
  });

  it("ignores a pending purchase and an excluded one", () => {
    const pending = row("purchase", 5_000n);
    pending.status = "pending";
    const excluded = row("purchase", 5_000n);
    excluded.isExcludedFromSpending = true;

    expect(spendingByCategory([pending, excluded]).spendingCents).toBe(0n);
  });
});
