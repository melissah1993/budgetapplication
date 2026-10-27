import { describe, expect, it } from "vitest";
import {
  LEDGER_MONTH_LIMIT,
  SupabaseTransactionsRepository,
  type LedgerQuery,
  type LedgerRecord,
  type TransactionsRepository,
} from "@/server/repositories/transactions-repository";
import {
  LedgerService,
  ledgerWindowMonths,
} from "@/server/services/ledger-service";
import type { AppSupabaseClient } from "@/server/supabase-client";

// Synthetic ids and amounts only.
const USER = "11111111-1111-4111-8111-111111111111";
const ACCOUNT = "22222222-2222-4222-8222-222222222222";
const BUCKET = "33333333-3333-4333-8333-333333333333";

function record(n: number): LedgerRecord {
  return {
    id: `t${n}`,
    accountId: ACCOUNT,
    bucketId: null,
    transactionType: "purchase",
    status: "settled",
    amountCents: 450n,
    occurredOn: "2026-09-02",
    description: "Corner Cafe",
    rawDescription: "CORNER CAFE",
    isExcludedFromSpending: false,
    transferPairId: null,
    source: "csv",
  };
}

class FakeTransactions implements Pick<
  TransactionsRepository,
  "getLedgerSpan" | "listLedgerMonth"
> {
  queries: LedgerQuery[] = [];
  constructor(
    private readonly span: { first: string; last: string } | null,
    private readonly count = 2,
  ) {}
  async getLedgerSpan() {
    return this.span;
  }
  async listLedgerMonth(_userId: string, query: LedgerQuery) {
    this.queries.push(query);
    return Array.from({ length: this.count }, (_, i) => record(i));
  }
}

const accounts = { listAccounts: async () => [] };
const budgets = {
  listActiveBuckets: async () => [
    {
      id: BUCKET,
      name: "Groceries",
      bucketType: "essential" as const,
      fundedGoalId: null,
      defaultMonthlyTargetCents: 0n,
      defaultCapType: "none" as const,
      archivedAt: null,
    },
  ],
  listArchivedBuckets: async () => [],
};

describe("LedgerService.view", () => {
  it("opens on the latest month with transactions", async () => {
    const transactions = new FakeTransactions({
      first: "2026-07-01",
      last: "2026-10-15",
    });
    const data = await new LedgerService(transactions, accounts, budgets).view(
      USER,
      { month: null, accountId: null, bucket: null, show: "all" },
    );
    expect(data.filter.month).toBe("2026-10");
    expect(transactions.queries[0]).toEqual({
      month: "2026-10",
      accountId: null,
      bucket: null,
      show: "all",
    });
    expect(data.buckets).toEqual([
      { id: BUCKET, name: "Groceries", archived: false },
    ]);
  });

  it("asks nothing more when there are no transactions", async () => {
    const transactions = new FakeTransactions(null);
    const data = await new LedgerService(transactions, accounts, budgets).view(
      USER,
      { month: "2026-09", accountId: null, bucket: null, show: "all" },
    );
    expect(data.span).toBeNull();
    expect(data.filter.month).toBeNull();
    expect(transactions.queries).toEqual([]);
  });

  it("says when a month has more rows than it loads", async () => {
    const transactions = new FakeTransactions(
      { first: "2026-09-01", last: "2026-09-30" },
      LEDGER_MONTH_LIMIT + 1,
    );
    const data = await new LedgerService(transactions, accounts, budgets).view(
      USER,
      { month: "2026-09", accountId: null, bucket: null, show: "all" },
    );
    expect(data.truncated).toBe(true);
    expect(data.records).toHaveLength(LEDGER_MONTH_LIMIT);
  });
});

describe("LedgerService.dashboardWindow", () => {
  it("reads only months that already have transactions, six at most", async () => {
    const span = { first: "2026-07-03", last: "2026-10-15" };
    const transactions = new FakeTransactions(span);
    const data = await new LedgerService(
      transactions,
      accounts,
      budgets,
    ).dashboardWindow(USER, "2026-10");

    expect(ledgerWindowMonths("2026-10", span)).toEqual([
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
    ]);
    expect(data.span).toEqual(span);
    expect(transactions.queries.map((query) => query.month)).toEqual([
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
    ]);
  });

  it("reads nothing when the ledger is empty", async () => {
    const transactions = new FakeTransactions(null);
    const data = await new LedgerService(
      transactions,
      accounts,
      budgets,
    ).dashboardWindow(USER, "2026-10");
    expect(data.months).toEqual([]);
    expect(transactions.queries).toEqual([]);
  });
});

/** Records each filter the repository applies. */
function fakeClient(rows: unknown[]) {
  const calls: Array<[string, ...unknown[]]> = [];
  const builder: Record<string, (...args: unknown[]) => unknown> = {};
  for (const method of ["select", "eq", "gte", "lt", "is", "in", "order"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder.limit = (...args: unknown[]) => {
    calls.push(["limit", ...args]);
    return Promise.resolve({ data: rows, error: null });
  };
  const client = {
    from: (table: string) => {
      calls.push(["from", table]);
      return builder;
    },
  } as unknown as AppSupabaseClient;
  return { client, calls };
}

describe("SupabaseTransactionsRepository.listLedgerMonth", () => {
  it("scopes to the user and the month, and applies each filter", async () => {
    const { client, calls } = fakeClient([
      {
        id: "t1",
        account_id: ACCOUNT,
        bucket_id: null,
        transaction_type: "purchase",
        status: "settled",
        amount_cents: 450,
        occurred_at: "2026-09-02T12:00:00+00:00",
        description: "Corner Cafe",
        raw_description: "CORNER CAFE",
        is_excluded_from_spending: false,
        transfer_pair_id: null,
        source: "csv",
      },
    ]);
    const rows = await new SupabaseTransactionsRepository(
      client,
    ).listLedgerMonth(USER, {
      month: "2026-12",
      accountId: ACCOUNT,
      bucket: "none",
      show: "movement",
    });
    expect(calls).toContainEqual(["eq", "user_id", USER]);
    expect(calls).toContainEqual([
      "gte",
      "occurred_at",
      "2026-12-01T00:00:00.000Z",
    ]);
    expect(calls).toContainEqual([
      "lt",
      "occurred_at",
      "2027-01-01T00:00:00.000Z",
    ]);
    expect(calls).toContainEqual(["eq", "account_id", ACCOUNT]);
    expect(calls).toContainEqual(["is", "bucket_id", null]);
    expect(calls).toContainEqual([
      "in",
      "transaction_type",
      ["transfer_in", "transfer_out", "credit_card_payment", "debt_payment"],
    ]);
    expect(calls).toContainEqual(["limit", LEDGER_MONTH_LIMIT + 1]);
    expect(rows[0]).toMatchObject({
      occurredOn: "2026-09-02",
      amountCents: 450n,
    });
  });

  it("filters to rows awaiting review by status, not type", async () => {
    const { client, calls } = fakeClient([]);
    await new SupabaseTransactionsRepository(client).listLedgerMonth(USER, {
      month: "2026-09",
      accountId: null,
      bucket: BUCKET,
      show: "review",
    });
    expect(calls).toContainEqual(["eq", "status", "pending_categorization"]);
    expect(calls).toContainEqual(["eq", "bucket_id", BUCKET]);
    expect(calls.some(([method]) => method === "in")).toBe(false);
  });
});
