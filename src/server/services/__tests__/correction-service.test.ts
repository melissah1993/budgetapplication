import { describe, expect, it } from "vitest";
import { correctionSchema } from "@/lib/validation/correction";
import {
  TransactionNotFoundError,
  type CorrectionTarget,
} from "@/server/repositories/transactions-repository";
import {
  CorrectionNotAllowedError,
  CorrectionService,
} from "@/server/services/correction-service";
import type { Json } from "@/types/database";

// Synthetic ids only.
const USER = "11111111-1111-4111-8111-111111111111";
const CHECKING = "22222222-2222-4222-8222-222222222222";
const FOOD = "33333333-3333-4333-8333-333333333333";
const FUN = "44444444-4444-4444-8444-444444444444";
const T1 = "55555555-5555-4555-8555-555555555551";
const T2 = "55555555-5555-4555-8555-555555555552";
const PAIRED = "55555555-5555-4555-8555-555555555553";

function target(id: string, fields: Partial<CorrectionTarget> = {}) {
  return {
    id,
    accountId: CHECKING,
    bucketId: null,
    transactionType: "purchase" as const,
    status: "pending_categorization" as const,
    transferPairId: null,
    rawDescription: "CITY GROCERY #0042",
    ...fields,
  };
}

class FakeTransactions {
  calls: Array<{ ids: readonly string[]; changes: Json; rule: Json | null }> =
    [];
  constructor(private readonly rows: CorrectionTarget[]) {}
  async listForCorrection(_userId: string, ids: readonly string[]) {
    return this.rows.filter((row) => ids.includes(row.id));
  }
  async correctTransactions(
    ids: readonly string[],
    changes: Json,
    rule: Json | null,
  ) {
    this.calls.push({ ids, changes, rule });
    return ids.length;
  }
}

const accounts = {
  listAccounts: async () =>
    [{ id: CHECKING, accountType: "checking" }] as never,
};
const budgets = {
  listActiveBuckets: async () => [{ id: FOOD }, { id: FUN }] as never,
};

function service(rows: CorrectionTarget[]) {
  const transactions = new FakeTransactions(rows);
  return {
    transactions,
    service: new CorrectionService(transactions, accounts, budgets),
  };
}

describe("CorrectionService.correct", () => {
  it("sends only the fields that change, and a rule on the merchant key", async () => {
    const { transactions, service: s } = service([target(T1), target(T2)]);
    const count = await s.correct(USER, {
      ids: [T1, T2, T1],
      bucketId: FOOD,
      reviewed: true,
      remember: true,
    });
    expect(count).toBe(2);
    expect(transactions.calls[0]).toEqual({
      ids: [T1, T2],
      changes: { bucket_id: FOOD, status: "settled" },
      rule: { match_pattern: "CITY GROCERY", bucket_id: FOOD },
    });
  });

  it("maps the spending switch and a type change to their columns", async () => {
    const { transactions, service: s } = service([target(T1)]);
    await s.correct(USER, {
      ids: [T1],
      transactionType: "transfer_out",
      countsTowardSpending: false,
    });
    expect(transactions.calls[0]!.changes).toEqual({
      transaction_type: "transfer_out",
      is_excluded_from_spending: true,
    });
  });

  it("refuses a row it can't find, without writing", async () => {
    const { transactions, service: s } = service([target(T1)]);
    await expect(
      s.correct(USER, { ids: [T1, T2], reviewed: true }),
    ).rejects.toBeInstanceOf(TransactionNotFoundError);
    expect(transactions.calls).toEqual([]);
  });

  it("refuses a change of direction, a matched transfer's type, and an archived bucket", async () => {
    const { service: s } = service([
      target(T1),
      target(PAIRED, { transactionType: "transfer_out", transferPairId: T2 }),
    ]);
    await expect(
      s.correct(USER, { ids: [T1], transactionType: "income" }),
    ).rejects.toMatchObject({ problem: "type_not_allowed" });
    await expect(
      s.correct(USER, { ids: [PAIRED], transactionType: "purchase" }),
    ).rejects.toMatchObject({ problem: "type_not_allowed" });
    await expect(
      s.correct(USER, {
        ids: [T1],
        bucketId: "66666666-6666-4666-8666-666666666666",
      }),
    ).rejects.toBeInstanceOf(CorrectionNotAllowedError);
  });
});

describe("correctionSchema", () => {
  it("needs at least one change, one row for a type change, and a bucket to remember", () => {
    expect(correctionSchema.safeParse({ ids: [T1] }).success).toBe(false);
    expect(
      correctionSchema.safeParse({
        ids: [T1, T2],
        transactionType: "fee",
      }).success,
    ).toBe(false);
    expect(
      correctionSchema.safeParse({ ids: [T1], reviewed: true, remember: true })
        .success,
    ).toBe(false);
    expect(
      correctionSchema.safeParse({ ids: [T1], bucketId: null }).success,
    ).toBe(true);
  });
});
