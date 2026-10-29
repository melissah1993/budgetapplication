import type { TransactionRecord } from "@/types/finance";
import { cashFlowRole, summarizeMonthlyCashFlow } from "./summarize-month";

export interface SpendingCategoryTotal {
  /** Null when the spending was never assigned to a bucket. */
  bucketId: string | null;
  /** Purchases, fees, and categorized withdrawals, minus refunds in this bucket. */
  netCents: bigint;
}

/**
 * Spending by bucket, using the same roles as `summarizeMonthlyCashFlow`.
 * A negative net means refunds in that bucket were larger than its spending.
 * The returned `spendingCents` is the month total, which floors at zero and
 * can be lower than the sum of the positive buckets when refunds spill over.
 */
export function spendingByCategory(transactions: TransactionRecord[]): {
  categories: SpendingCategoryTotal[];
  spendingCents: bigint;
} {
  const gross = new Map<string, bigint>();
  const offsets = new Map<string, bigint>();

  for (const transaction of transactions) {
    const role = cashFlowRole(transaction);
    if (role !== "spending" && role !== "offset") continue;
    const key = transaction.bucketId ?? "";
    const target = role === "spending" ? gross : offsets;
    target.set(key, (target.get(key) ?? 0n) + transaction.amountCents);
  }

  const categories: SpendingCategoryTotal[] = [];
  for (const key of new Set([...gross.keys(), ...offsets.keys()])) {
    categories.push({
      bucketId: key === "" ? null : key,
      netCents: (gross.get(key) ?? 0n) - (offsets.get(key) ?? 0n),
    });
  }
  categories.sort((a, b) =>
    a.netCents === b.netCents ? 0 : a.netCents > b.netCents ? -1 : 1,
  );

  return {
    categories,
    spendingCents: summarizeMonthlyCashFlow(transactions).spendingCents,
  };
}
