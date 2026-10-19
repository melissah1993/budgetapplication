import { describe, expect, it } from "vitest";
import { buildImportBatch } from "@/server/services/import-batch";
import { importBatchSchema } from "@/lib/validation/import";
import {
  analyzeStatements,
  categorizeUncategorized,
  commitBatch,
  coverageRunsFor,
  decide,
  merchantsIn,
  NO_CHOICES,
  prepareStatements,
  recategorizeMerchant,
} from "@/features/onboarding";
import {
  CARD,
  CARD_ROWS,
  CHECKING,
  CHECKING_ROWS,
  CLASSIFIER,
  DRAFTS,
  MONTHS,
  SAVINGS,
  SAVINGS_ROWS,
  noneSaved,
  statement,
} from "./synthetic-statements";

describe("prepareStatements", () => {
  it("hashes every row and keeps the confirmed periods as coverage", async () => {
    const prepared = await prepareStatements(DRAFTS, noneSaved);
    expect(prepared.rowsRead).toBe(
      CHECKING_ROWS.length + SAVINGS_ROWS.length + CARD_ROWS.length,
    );
    expect(prepared.rows).toHaveLength(prepared.rowsRead);
    expect(prepared.overlapping).toBe(0);
    expect(prepared.coverage).toEqual([
      { accountId: CHECKING, start: "2026-07-01", end: "2026-09-30" },
      { accountId: SAVINGS, start: "2026-07-01", end: "2026-09-30" },
      { accountId: CARD, start: "2026-07-01", end: "2026-09-30" },
    ]);
  });

  it("keeps an overlapping statement's shared rows once (T5)", async () => {
    const overlap = statement(
      "checking-sep",
      CHECKING,
      CHECKING_ROWS.filter(([date]) => date!.startsWith("2026-09")),
      "2026-09-01",
      "2026-09-30",
    );
    const prepared = await prepareStatements([...DRAFTS, overlap], noneSaved);
    // September: five monthly rows, the cash withdrawal, and the purchase.
    expect(prepared.overlapping).toBe(7);
    expect(prepared.rows).toHaveLength(prepared.rowsRead - 7);
  });

  it("leaves out rows the ledger already has, and survives a failed check", async () => {
    const first = await prepareStatements(DRAFTS, noneSaved);
    const saved = first.rows[0]!.dedupHash;
    const prepared = await prepareStatements(DRAFTS, async (_, hashes) =>
      hashes.filter((hash) => hash === saved),
    );
    expect(prepared.alreadySaved).toBe(1);
    expect(prepared.rows).toHaveLength(first.rows.length - 1);

    const failed = await prepareStatements(DRAFTS, async () => null);
    expect(failed.ledgerCheckFailed).toBe(true);
    expect(failed.rows).toHaveLength(first.rows.length);
  });

  it("joins touching periods of one account and reports a gap between others", async () => {
    const runs = coverageRunsFor([
      statement(
        "a",
        CHECKING,
        [["2026-07-03", "CITY GROCERY", "-1.00"]],
        "2026-07-01",
        "2026-07-31",
      ),
      statement(
        "b",
        CHECKING,
        [["2026-08-03", "CITY GROCERY", "-1.00"]],
        "2026-08-01",
        "2026-08-31",
      ),
      statement(
        "c",
        CHECKING,
        [["2026-10-03", "CITY GROCERY", "-1.00"]],
        "2026-10-01",
        "2026-10-31",
      ),
    ]);
    expect(runs).toEqual([
      { accountId: CHECKING, start: "2026-07-01", end: "2026-08-31" },
      { accountId: CHECKING, start: "2026-10-01", end: "2026-10-31" },
    ]);

    const prepared = await prepareStatements(
      [
        statement(
          "a",
          CHECKING,
          [["2026-07-03", "CITY GROCERY", "-1.00"]],
          "2026-07-01",
          "2026-08-31",
        ),
        statement(
          "c",
          CHECKING,
          [["2026-10-03", "CITY GROCERY", "-1.00"]],
          "2026-10-01",
          "2026-10-31",
        ),
      ],
      noneSaved,
    );
    // Averages use the longest unbroken run; the gap is reported.
    expect(prepared.coverage).toEqual([
      { accountId: CHECKING, start: "2026-07-01", end: "2026-08-31" },
    ]);
    expect(prepared.statementGaps).toEqual([
      { accountId: CHECKING, from: "2026-08-31", to: "2026-10-01", days: 31 },
    ]);
  });
});

describe("analyzeStatements", () => {
  it("matches transfers and card payments and queues what the user must decide", async () => {
    const prepared = await prepareStatements(DRAFTS, noneSaved);
    const analysis = analyzeStatements(prepared, CLASSIFIER, NO_CHOICES);

    expect(analysis.summary).toMatchObject({
      duplicatesSkipped: 0,
      transfersMatched: 3,
      cardPaymentsMatched: 3,
      refundsMatched: 0,
      toReview: 3,
      reviewed: 0,
    });
    expect(analysis.months.complete).toEqual(MONTHS);
    expect(
      analysis.queue.map((item) => [item.kind, item.merchantDisplay]),
    ).toEqual([
      ["inflow", expect.stringMatching(/zelle/i)],
      ["cash", expect.stringMatching(/atm/i)],
      ["uncategorized", expect.stringMatching(/acme/i)],
    ]);
  });

  it("applies a decision, its category, and remembers it when asked", async () => {
    const prepared = await prepareStatements(DRAFTS, noneSaved);
    let analysis = analyzeStatements(prepared, CLASSIFIER, NO_CHOICES);
    const zelle = analysis.queue.find((item) => item.kind === "inflow")!;

    const choices = decide(
      NO_CHOICES,
      analysis.queue,
      zelle,
      { kind: "reimbursement", categoryKey: "dining_coffee" },
      { remember: true },
    );
    analysis = analyzeStatements(prepared, CLASSIFIER, choices);

    const row = analysis.rows.find((r) => r.key === zelle.key)!;
    expect(row.movement).toBe("reimbursement");
    expect(row.assignment).toEqual({
      kind: "category",
      categoryKey: "dining_coffee",
    });
    expect(analysis.queue.find((i) => i.key === zelle.key)!.resolved).toBe(
      true,
    );
    expect(analysis.summary.toReview).toBe(2);
    expect(choices.remember).toEqual({ [zelle.merchantKey]: "dining_coffee" });
  });

  it("counts confirmed cash as cash spending, and an uncategorized purchase once categorized", async () => {
    const prepared = await prepareStatements(DRAFTS, noneSaved);
    let analysis = analyzeStatements(prepared, CLASSIFIER, NO_CHOICES);
    const cash = analysis.queue.find((item) => item.kind === "cash")!;
    const acme = analysis.queue.find((item) => item.kind === "uncategorized")!;

    let choices = decide(NO_CHOICES, analysis.queue, cash, {
      kind: "spending",
      categoryKey: "cash_spending",
    });
    choices = decide(choices, analysis.queue, acme, {
      kind: "spending",
      categoryKey: "shopping",
    });
    analysis = analyzeStatements(prepared, CLASSIFIER, choices);

    expect(analysis.rows.find((r) => r.key === cash.key)).toMatchObject({
      movement: "spending",
      transactionType: "cash_withdrawal",
      assignment: { kind: "category", categoryKey: "cash_spending" },
    });
    // The purchase keeps its movement; only its category is set.
    expect(choices.decisions[acme.key]).toBeUndefined();
    expect(analysis.rows.find((r) => r.key === acme.key)!.assignment).toEqual({
      kind: "category",
      categoryKey: "shopping",
    });
    expect(analysis.summary.toReview).toBe(1);

    // Clearing an answer puts the item back in the queue.
    choices = decide(choices, analysis.queue, cash, null);
    expect(
      analyzeStatements(prepared, CLASSIFIER, choices).summary.toReview,
    ).toBe(2);
  });

  it("answers every unresolved item from one merchant at once", async () => {
    const drafts = [
      statement("checking", CHECKING, [
        ["2026-07-03", "ZELLE FROM J", "25.00"],
        ["2026-08-03", "ZELLE FROM J", "25.00"],
        ["2026-08-09", "MYSTERY CREDIT", "10.00"],
      ]),
    ];
    const prepared = await prepareStatements(drafts, noneSaved);
    const analysis = analyzeStatements(prepared, CLASSIFIER, NO_CHOICES);
    const first = analysis.queue[0]!;
    const choices = decide(
      NO_CHOICES,
      analysis.queue,
      first,
      { kind: "other_income" },
      { allFromMerchant: true },
    );
    expect(Object.keys(choices.decisions)).toHaveLength(2);
    expect(
      analyzeStatements(prepared, CLASSIFIER, choices).summary.toReview,
    ).toBe(1);
  });

  it("keeps the card-not-visible warning when a lone card payment is confirmed", async () => {
    const prepared = await prepareStatements(
      [
        statement("checking", CHECKING, [
          ["2026-07-10", "CARD SERVICES PAYMENT", "-500.00"],
        ]),
      ],
      noneSaved,
    );
    const analysis = analyzeStatements(prepared, CLASSIFIER, NO_CHOICES);
    const item = analysis.queue[0]!;
    expect(item.kind).toBe("card_payment");

    const after = analyzeStatements(
      prepared,
      CLASSIFIER,
      decide(NO_CHOICES, analysis.queue, item, { kind: "card_payment" }),
    );
    expect(after.queue[0]!.resolved).toBe(true);
    expect(after.rows[0]!.reasons).toContain("card_spending_not_visible");
  });
});

describe("recategorizing", () => {
  it("moves a merchant's rows to another category and lists merchants by total", async () => {
    const prepared = await prepareStatements(DRAFTS, noneSaved);
    let analysis = analyzeStatements(prepared, CLASSIFIER, NO_CHOICES);
    const dining = merchantsIn(analysis.rows, "dining_coffee", MONTHS, {});
    expect(dining).toEqual([
      expect.objectContaining({ count: 3, totalCents: 12000n }),
    ]);

    const choices = recategorizeMerchant(
      NO_CHOICES,
      analysis.rows,
      dining[0]!.merchantKey,
      "dining_coffee",
      "entertainment",
      true,
    );
    analysis = analyzeStatements(prepared, CLASSIFIER, choices);
    expect(merchantsIn(analysis.rows, "dining_coffee", MONTHS, {})).toEqual([]);
    expect(
      merchantsIn(analysis.rows, "entertainment", MONTHS, choices.remember),
    ).toEqual([expect.objectContaining({ count: 3, remembered: true })]);
  });

  it("files every uncategorized purchase under one category", async () => {
    const prepared = await prepareStatements(DRAFTS, noneSaved);
    const analysis = analyzeStatements(prepared, CLASSIFIER, NO_CHOICES);
    const choices = categorizeUncategorized(
      NO_CHOICES,
      analysis.rows,
      "miscellaneous",
    );
    const after = analyzeStatements(prepared, CLASSIFIER, choices);
    expect(
      after.rows.filter(
        (row) => row.movement === "spending" && row.assignment === null,
      ),
    ).toEqual([]);
  });
});

describe("commitBatch", () => {
  it("sends normalized fields only, and the server's re-check accepts it", async () => {
    const prepared = await prepareStatements(DRAFTS, noneSaved);
    let analysis = analyzeStatements(prepared, CLASSIFIER, NO_CHOICES);
    const zelle = analysis.queue.find((item) => item.kind === "inflow")!;
    const choices = decide(
      NO_CHOICES,
      analysis.queue,
      zelle,
      { kind: "refund", categoryKey: "shopping" },
      { remember: true },
    );
    analysis = analyzeStatements(prepared, CLASSIFIER, choices);

    const batch = commitBatch(prepared, analysis, choices);
    expect(importBatchSchema.safeParse(batch).success).toBe(true);
    expect(batch.transactions).toHaveLength(analysis.rows.length);
    expect(Object.keys(batch.transactions[0]!).sort()).toEqual(
      [
        "accountId",
        "amountCents",
        "bucketId",
        "categoryKey",
        "dedupHash",
        "direction",
        "key",
        "movement",
        "occurredOn",
        "ordinal",
        "pairKey",
        "rawDescription",
        "transactionType",
      ].sort(),
    );
    expect(
      batch.transactions.filter((row) => row.pairKey !== null),
    ).toHaveLength(12);
    expect(batch.remember).toEqual([
      { matchPattern: zelle.merchantKey, categoryKey: "shopping" },
    ]);

    const built = await buildImportBatch(batch, {
      accountIds: new Set([CHECKING, SAVINGS, CARD]),
      bucketIdByCategory: new Map(),
      label: "Synthetic",
      purpose: "onboarding",
    });
    expect(built.ok).toBe(true);
  });
});

describe("saved rules (imports after onboarding)", () => {
  it("file a merchant's rows into the rule's bucket and send that bucket", async () => {
    const bucket = "55555555-5555-4555-8555-555555555555";
    const prepared = await prepareStatements(DRAFTS, noneSaved);
    const rules = [
      {
        id: "r1",
        matchType: "contains" as const,
        matchPattern: "city grocery",
        priority: 100,
        bucketId: bucket,
        isActive: true,
      },
    ];
    const analysis = analyzeStatements(prepared, CLASSIFIER, NO_CHOICES, rules);
    const grocery = analysis.rows.filter((row) =>
      row.rawDescription.includes("CITY GROCERY"),
    );
    expect(grocery).toHaveLength(3);
    for (const row of grocery) {
      expect(row.assignment).toEqual({ kind: "bucket", bucketId: bucket });
    }

    const batch = commitBatch(prepared, analysis, NO_CHOICES);
    expect(importBatchSchema.safeParse(batch).success).toBe(true);
    const sent = batch.transactions.filter((row) =>
      row.rawDescription.includes("CITY GROCERY"),
    );
    expect(sent.map((row) => [row.bucketId, row.categoryKey])).toEqual([
      [bucket, null],
      [bucket, null],
      [bucket, null],
    ]);
  });
});
