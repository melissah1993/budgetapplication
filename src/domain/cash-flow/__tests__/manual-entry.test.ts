import { describe, expect, it } from "vitest";
import {
  manualKindsFor,
  movementTargetFits,
  planManualEntry,
  type ManualEntry,
  type ManualEntryContext,
} from "@/domain/cash-flow/manual-entry";

const CHECKING = "11111111-1111-4111-8111-111111111111";
const SAVINGS = "22222222-2222-4222-8222-222222222222";
const CARD = "33333333-3333-4333-8333-333333333333";
const LOAN = "44444444-4444-4444-8444-444444444444";
const BUCKET = "55555555-5555-4555-8555-555555555555";

const context: ManualEntryContext = {
  accounts: [
    { id: CHECKING, accountType: "checking" },
    { id: SAVINGS, accountType: "savings" },
    { id: CARD, accountType: "credit_card" },
    { id: LOAN, accountType: "loan" },
  ],
  activeBucketIds: new Set([BUCKET]),
  today: "2026-10-24",
};

const entry = (overrides: Partial<ManualEntry>): ManualEntry => ({
  kind: "purchase",
  accountId: CHECKING,
  toAccountId: null,
  occurredOn: "2026-10-20",
  amountCents: 1_250n,
  description: "Corner bakery",
  bucketId: null,
  ...overrides,
});

describe("manualKindsFor", () => {
  it("starts payments and transfers only from cash accounts", () => {
    expect(manualKindsFor("checking")).toContain("credit_card_payment");
    expect(manualKindsFor("credit_card")).not.toContain("credit_card_payment");
    expect(manualKindsFor("credit_card")).not.toContain("income");
    expect(manualKindsFor("credit_card")).toContain("interest");
    expect(manualKindsFor("savings")).not.toContain("interest");
  });

  it("sends card payments to cards and loan payments to loans", () => {
    expect(movementTargetFits("credit_card_payment", "credit_card")).toBe(true);
    expect(movementTargetFits("credit_card_payment", "loan")).toBe(false);
    expect(movementTargetFits("debt_payment", "mortgage")).toBe(true);
    expect(movementTargetFits("transfer", "savings")).toBe(true);
    expect(movementTargetFits("transfer", "credit_card")).toBe(false);
  });
});

describe("planManualEntry (rules.md Transactions #14)", () => {
  it("records spending as one row in its bucket", () => {
    const plan = planManualEntry(entry({ bucketId: BUCKET }), context);
    expect(plan).toEqual({
      ok: true,
      rows: [
        {
          side: "from",
          accountId: CHECKING,
          transactionType: "purchase",
          amountCents: 1_250n,
          occurredOn: "2026-10-20",
          description: "Corner bakery",
          bucketId: BUCKET,
          pairedWith: null,
        },
      ],
    });
  });

  it("records a transfer as two linked rows, out and in", () => {
    const plan = planManualEntry(
      entry({ kind: "transfer", toAccountId: SAVINGS }),
      context,
    );
    if (!plan.ok) throw new Error(plan.problem);
    expect(
      plan.rows.map((row) => [
        row.accountId,
        row.transactionType,
        row.pairedWith,
      ]),
    ).toEqual([
      [CHECKING, "transfer_out", "to"],
      [SAVINGS, "transfer_in", "from"],
    ]);
  });

  it("records a card or loan payment on both accounts with the payment type", () => {
    for (const [kind, target] of [
      ["credit_card_payment", CARD],
      ["debt_payment", LOAN],
    ] as const) {
      const plan = planManualEntry(
        entry({ kind, toAccountId: target }),
        context,
      );
      if (!plan.ok) throw new Error(plan.problem);
      expect(plan.rows.map((row) => row.transactionType)).toEqual([kind, kind]);
      expect(plan.rows.map((row) => row.bucketId)).toEqual([null, null]);
    }
  });

  it("refuses what the rules don't allow", () => {
    const cases: Array<[Partial<ManualEntry>, string]> = [
      [
        { accountId: "66666666-6666-4666-8666-666666666666" },
        "unknown_account",
      ],
      [{ accountId: CARD, kind: "income" }, "kind_not_allowed"],
      [{ kind: "transfer" }, "missing_target"],
      [{ kind: "transfer", toAccountId: CHECKING }, "same_account"],
      [{ kind: "transfer", toAccountId: CARD }, "target_not_allowed"],
      [
        { kind: "credit_card_payment", toAccountId: LOAN },
        "target_not_allowed",
      ],
      [
        { kind: "transfer", toAccountId: SAVINGS, bucketId: BUCKET },
        "bucket_not_allowed",
      ],
      [{ kind: "income", bucketId: BUCKET }, "bucket_not_allowed"],
      [{ bucketId: "77777777-7777-4777-8777-777777777777" }, "unknown_bucket"],
      [{ toAccountId: SAVINGS }, "kind_not_allowed"],
      [{ occurredOn: "2026-10-25" }, "future_date"],
      [{ amountCents: 0n }, "not_positive"],
    ];
    for (const [overrides, problem] of cases) {
      expect(planManualEntry(entry(overrides), context)).toEqual({
        ok: false,
        problem,
      });
    }
  });

  it("allows today and matches ids whatever their case", () => {
    const plan = planManualEntry(
      entry({
        occurredOn: "2026-10-24",
        accountId: CHECKING.toUpperCase(),
        bucketId: BUCKET.toUpperCase(),
      }),
      context,
    );
    expect(plan.ok).toBe(true);
  });
});
