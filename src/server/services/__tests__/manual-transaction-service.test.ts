import { describe, expect, it } from "vitest";
import {
  manualTransactionFieldErrors,
  manualTransactionSchema,
} from "@/lib/validation/manual-transaction";
import {
  TransactionNotFoundError,
  type ManualTransactionWrite,
  type VoidTarget,
} from "@/server/repositories/transactions-repository";
import {
  ManualEntryRefusedError,
  ManualTransactionService,
} from "@/server/services/manual-transaction-service";
import type { Json } from "@/types/database";

// Synthetic ids only.
const USER = "11111111-1111-4111-8111-111111111111";
const CHECKING = "22222222-2222-4222-8222-222222222222";
const CARD = "33333333-3333-4333-8333-333333333333";
const CLOSED = "44444444-4444-4444-8444-444444444444";
const FOOD = "55555555-5555-4555-8555-555555555555";
const TODAY = "2026-10-24";

class FakeTransactions {
  inserted: Array<{ userId: string; rows: readonly ManualTransactionWrite[] }> =
    [];
  corrected: Array<{ ids: readonly string[]; changes: Json }> = [];
  constructor(private readonly rows: VoidTarget[] = []) {}
  async insertManualTransactions(
    userId: string,
    rows: readonly ManualTransactionWrite[],
  ) {
    this.inserted.push({ userId, rows });
  }
  async findForVoid(_userId: string, id: string) {
    return this.rows.find((row) => row.id === id) ?? null;
  }
  async correctTransactions(ids: readonly string[], changes: Json) {
    this.corrected.push({ ids, changes });
    return ids.length;
  }
}

const accounts = {
  listAccounts: async () =>
    [
      { id: CHECKING, accountType: "checking", closedAt: null },
      { id: CARD, accountType: "credit_card", closedAt: null },
      { id: CLOSED, accountType: "savings", closedAt: "2026-09-01T00:00:00Z" },
    ] as never,
};
const budgets = { listActiveBuckets: async () => [{ id: FOOD }] as never };

function service(rows: VoidTarget[] = []) {
  const transactions = new FakeTransactions(rows);
  let n = 0;
  const newId = () => `00000000-0000-4000-8000-00000000000${++n}`;
  return {
    transactions,
    service: new ManualTransactionService(
      transactions,
      accounts,
      budgets,
      newId,
    ),
  };
}

function parse(input: Record<string, unknown>) {
  return manualTransactionSchema.parse({
    kind: "purchase",
    accountId: CHECKING,
    toAccountId: null,
    occurredOn: "2026-10-20",
    amount: "12.50",
    description: "  Corner bakery  ",
    bucketId: null,
    ...input,
  });
}

describe("manualTransactionSchema", () => {
  it("reads the typed amount as cents and trims the description", () => {
    expect(parse({ amount: "$1,250.5" })).toMatchObject({
      amountCents: 125_050n,
      description: "Corner bakery",
    });
  });

  it("names the field that is wrong", () => {
    const result = manualTransactionSchema.safeParse({
      kind: "purchase",
      accountId: CHECKING,
      toAccountId: null,
      occurredOn: "2026-02-30",
      amount: "0",
      description: "",
      bucketId: null,
    });
    if (result.success) throw new Error("expected a failure");
    expect(manualTransactionFieldErrors(result.error)).toEqual({
      occurredOn: "Enter a real date.",
      amount: "Enter the amount, such as 12.50.",
      description: "Describe what it was, in 120 characters or fewer.",
    });
  });
});

describe("ManualTransactionService.add", () => {
  it("saves one settled row for spending", async () => {
    const { transactions, service: s } = service();
    expect(await s.add(USER, parse({ bucketId: FOOD }), TODAY)).toBe(1);
    expect(transactions.inserted).toEqual([
      {
        userId: USER,
        rows: [
          {
            id: "00000000-0000-4000-8000-000000000001",
            accountId: CHECKING,
            transactionType: "purchase",
            amountCents: 1_250n,
            occurredOn: "2026-10-20",
            description: "Corner bakery",
            bucketId: FOOD,
            transferPairId: null,
          },
        ],
      },
    ]);
  });

  it("links the two rows of a card payment to each other", async () => {
    const { transactions, service: s } = service();
    await s.add(
      USER,
      parse({ kind: "credit_card_payment", toAccountId: CARD }),
      TODAY,
    );
    const [from, to] = transactions.inserted[0]!.rows;
    expect(from).toMatchObject({ accountId: CHECKING, transferPairId: to!.id });
    expect(to).toMatchObject({ accountId: CARD, transferPairId: from!.id });
  });

  it("refuses a closed account and saves nothing", async () => {
    const { transactions, service: s } = service();
    await expect(
      s.add(USER, parse({ accountId: CLOSED }), TODAY),
    ).rejects.toEqual(new ManualEntryRefusedError("unknown_account"));
    expect(transactions.inserted).toEqual([]);
  });
});

describe("ManualTransactionService.void", () => {
  const row = (fields: Partial<VoidTarget>): VoidTarget => ({
    id: "66666666-6666-4666-8666-666666666661",
    source: "manual",
    status: "settled",
    transferPairId: null,
    ...fields,
  });

  it("voids an entry and the other side of its movement", async () => {
    const pair = "66666666-6666-4666-8666-666666666662";
    const { transactions, service: s } = service([
      row({ transferPairId: pair }),
    ]);
    expect(await s.void(USER, row({}).id)).toBe(2);
    expect(transactions.corrected).toEqual([
      { ids: [row({}).id, pair], changes: { status: "void" } },
    ]);
  });

  it("never voids an imported row, and skips one already voided", async () => {
    const { transactions, service: s } = service([
      row({ source: "csv" }),
      row({ id: "66666666-6666-4666-8666-666666666663", status: "void" }),
    ]);
    await expect(s.void(USER, row({}).id)).rejects.toEqual(
      new ManualEntryRefusedError("not_manual"),
    );
    expect(await s.void(USER, "66666666-6666-4666-8666-666666666663")).toBe(0);
    await expect(
      s.void(USER, "66666666-6666-4666-8666-666666666669"),
    ).rejects.toBeInstanceOf(TransactionNotFoundError);
    expect(transactions.corrected).toEqual([]);
  });
});
