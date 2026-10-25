import { describe, expect, it } from "vitest";
import {
  buildLedgerViewModel,
  type LedgerSource,
  type LedgerSourceRecord,
} from "@/features/transactions";

// Synthetic accounts, merchants, and amounts.
const CHECKING = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a61";
const CARD = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a63";
const GROCERIES = "55555555-5555-4555-8555-555555555555";

function row(
  id: string,
  fields: Partial<LedgerSourceRecord>,
): LedgerSourceRecord {
  return {
    id,
    accountId: CHECKING,
    bucketId: null,
    transactionType: "purchase",
    status: "settled",
    amountCents: 1000n,
    occurredOn: "2026-09-10",
    description: null,
    rawDescription: null,
    isExcludedFromSpending: false,
    transferPairId: null,
    source: "csv",
    ...fields,
  };
}

const SOURCE: LedgerSource = {
  today: "2026-10-24",
  span: { first: "2026-07-01", last: "2026-10-15" },
  filter: { month: "2026-09", accountId: null, bucket: null, show: "all" },
  truncated: false,
  accounts: [
    {
      id: CHECKING,
      name: "Everyday checking",
      accountType: "checking",
      maskedIdentifier: "1234",
      closedAt: null,
    },
    {
      id: CARD,
      name: "Travel card",
      accountType: "credit_card",
      maskedIdentifier: null,
      closedAt: "2026-10-01T00:00:00Z",
    },
  ],
  buckets: [{ id: GROCERIES, name: "Groceries", archived: false }],
  records: [
    row("grocery", {
      bucketId: GROCERIES,
      amountCents: 12000n,
      description: "City Grocery",
      rawDescription: "CITY GROCERY #0042",
    }),
    row("pay", {
      transactionType: "income",
      amountCents: 200000n,
      description: "Synthetic Payroll",
      rawDescription: "Synthetic Payroll",
    }),
    row("payment-out", {
      transactionType: "credit_card_payment",
      amountCents: 50000n,
      description: "Card Services Payment",
    }),
    row("payment-in", {
      accountId: CARD,
      transactionType: "credit_card_payment",
      amountCents: 50000n,
      description: "Payment Thank You",
    }),
    row("refund", {
      transactionType: "refund",
      bucketId: GROCERIES,
      amountCents: 2000n,
      description: "City Grocery",
    }),
    row("zelle", {
      transactionType: "other",
      status: "pending_categorization",
      amountCents: 6000n,
      rawDescription: "ZELLE FROM J",
    }),
    row("transfer", {
      transactionType: "transfer_out",
      amountCents: 30000n,
      description: "Transfer To Savings",
    }),
  ],
};

describe("buildLedgerViewModel", () => {
  const model = buildLedgerViewModel(SOURCE);
  const byId = new Map(model.rows.map((r) => [r.id, r]));

  it("shows the merchant, the bank's own text when it differs, and the account by last four", () => {
    expect(byId.get("grocery")).toMatchObject({
      date: "Sep 10, 2026",
      merchant: "City Grocery",
      raw: "CITY GROCERY #0042",
      account: "Everyday checking •••• 1234",
      type: "Purchase",
      bucket: "Groceries",
      amount: "−$120.00",
      direction: "out",
      flag: null,
    });
    expect(byId.get("pay")!.raw).toBeNull();
    expect(byId.get("pay")!.amount).toBe("+$2,000.00");
  });

  it("signs a card payment by the account it's on, and gives it no bucket", () => {
    expect(byId.get("payment-out")).toMatchObject({
      amount: "−$500.00",
      bucket: null,
    });
    expect(byId.get("payment-in")).toMatchObject({
      account: "Travel card",
      amount: "+$500.00",
    });
  });

  it("flags rows awaiting review and falls back to the bank's text", () => {
    expect(byId.get("zelle")).toMatchObject({
      merchant: "ZELLE FROM J",
      flag: { label: "Needs review", status: "warning" },
      amount: "$60.00",
      direction: null,
      bucket: null,
    });
    expect(byId.get("refund")!.bucket).toBe("Groceries");
  });

  it("totals the month with the shared definition of spending", () => {
    expect(model.summary.map((s) => [s.label, s.value])).toEqual([
      ["Income", "$2,000.00"],
      // $120 grocery − $20 refund; card payments and transfers never count.
      ["Spending", "$100.00"],
      ["Moved between accounts", "$300.00"],
    ]);
  });

  it("offers every month with data, newest first, and links to the months around it", () => {
    expect(model.monthLabel).toBe("September 2026");
    expect(model.options.months.map((m) => m.value)).toEqual([
      "2026-10",
      "2026-09",
      "2026-08",
      "2026-07",
    ]);
    expect(model.previousMonthHref).toBe("/transactions?month=2026-08");
    expect(model.nextMonthHref).toBe("/transactions?month=2026-10");
    expect(model.options.accounts.map((a) => a.label)).toEqual([
      "Everyday checking •••• 1234",
      "Travel card (closed)",
    ]);
    expect(model.options.buckets[0]).toEqual({
      value: "none",
      label: "No bucket",
    });
  });

  it("makes search text from the merchant and the bank's text, lowercased", () => {
    expect(byId.get("grocery")!.searchText).toBe(
      "city grocery city grocery #0042",
    );
  });

  it("counts a transfer between two shown accounts once, and one side when the other is filtered out", () => {
    const SAVINGS = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a62";
    const pair = [
      row("out", {
        transactionType: "transfer_out",
        amountCents: 30000n,
        transferPairId: "in",
      }),
      row("in", {
        accountId: SAVINGS,
        transactionType: "transfer_in",
        amountCents: 30000n,
        transferPairId: "out",
      }),
    ];
    const moved = (records: LedgerSourceRecord[]) =>
      buildLedgerViewModel({ ...SOURCE, records }).summary.find(
        (s) => s.label === "Moved between accounts",
      )!.value;
    expect(moved(pair)).toBe("$300.00");
    expect(moved([pair[1]!])).toBe("$300.00");
  });

  it("gives each row what the edit dialog needs", () => {
    const grocery = byId.get("grocery")!.edit;
    expect(grocery.type).toBe("purchase");
    expect(grocery.typeOptions[0]).toEqual({
      value: "purchase",
      label: "Purchase",
    });
    expect(grocery.typeOptions.map((o) => o.value)).not.toContain("income");
    expect(grocery.typeLockedReason).toBeNull();
    expect(grocery.merchantKey).toBe("CITY GROCERY");
    expect(byId.get("zelle")!.edit.needsReview).toBe(true);

    const paired = buildLedgerViewModel({
      ...SOURCE,
      records: [
        row("out", { transactionType: "transfer_out", transferPairId: "in" }),
      ],
      buckets: [
        { id: GROCERIES, name: "Groceries", archived: false },
        { id: "old", name: "Old", archived: true },
      ],
    });
    expect(paired.rows[0]!.edit.typeOptions).toHaveLength(1);
    expect(paired.rows[0]!.edit.typeLockedReason).toMatch(/Matched/);
    expect(paired.editBuckets).toEqual([
      { value: GROCERIES, label: "Groceries" },
    ]);
  });

  it("knows when nothing has been imported", () => {
    const empty = buildLedgerViewModel({
      ...SOURCE,
      span: null,
      filter: { ...SOURCE.filter, month: null },
      records: [],
    });
    expect(empty.hasTransactions).toBe(false);
    expect(empty.summary).toEqual([]);
    expect(empty.monthLabel).toBeNull();
  });
});

describe("manual entry (rules.md Transactions #14)", () => {
  const SAVINGS = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a62";
  const OPEN_CARD = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a64";

  it("offers only open accounts, and a movement only when it has somewhere to go", () => {
    const entry = buildLedgerViewModel(SOURCE).entry!;
    expect(entry.today).toBe("2026-10-24");
    expect(entry.accounts.map((a) => a.label)).toEqual([
      "Everyday checking •••• 1234",
    ]);
    const kinds = entry.accounts[0]!.kinds.map((k) => k.value);
    expect(kinds).toContain("purchase");
    expect(kinds).not.toContain("transfer");
    expect(kinds).not.toContain("credit_card_payment");
  });

  it("lists the accounts a transfer or card payment can reach", () => {
    const entry = buildLedgerViewModel({
      ...SOURCE,
      accounts: [
        ...SOURCE.accounts,
        {
          id: SAVINGS,
          name: "Rainy day",
          accountType: "savings",
          maskedIdentifier: null,
          closedAt: null,
        },
        {
          id: OPEN_CARD,
          name: "Everyday card",
          accountType: "credit_card",
          maskedIdentifier: "9876",
          closedAt: null,
        },
      ],
    }).entry!;
    expect(entry.targets.transfer.map((t) => t.value)).toEqual([
      CHECKING,
      SAVINGS,
    ]);
    expect(entry.targets.credit_card_payment.map((t) => t.value)).toEqual([
      OPEN_CARD,
    ]);
    expect(entry.targets.debt_payment).toEqual([]);
    const checking = entry.accounts.find((a) => a.value === CHECKING)!;
    expect(checking.kinds.find((k) => k.value === "transfer")).toEqual({
      value: "transfer",
      label: "Transfer to another account",
      movement: true,
      takesBucket: false,
    });
    expect(checking.kinds.map((k) => k.value)).not.toContain("debt_payment");
    const card = entry.accounts.find((a) => a.value === OPEN_CARD)!;
    expect(card.kinds.map((k) => k.value)).toEqual([
      "purchase",
      "fee",
      "interest",
      "cash_withdrawal",
      "refund",
    ]);
  });

  it("has nothing to offer without an open account", () => {
    expect(
      buildLedgerViewModel({ ...SOURCE, accounts: [SOURCE.accounts[1]!] })
        .entry,
    ).toBeNull();
  });

  it("marks a row the user added as voidable until it is voided", () => {
    const model = buildLedgerViewModel({
      ...SOURCE,
      records: [
        row("typed", { source: "manual", description: "Corner bakery" }),
        row("gone", { source: "manual", status: "void" }),
        row("imported", {}),
      ],
    });
    expect(
      model.rows.map((r) => [r.id, r.edit.entered, r.edit.voidable]),
    ).toEqual([
      ["typed", true, true],
      ["gone", true, false],
      ["imported", false, false],
    ]);
  });
});
