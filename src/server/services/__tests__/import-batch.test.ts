import { describe, expect, it } from "vitest";
import { computeDedupHash } from "@/domain/ingestion/dedup";
import type { ImportBatchInput, ImportRowInput } from "@/lib/validation/import";
import { importBatchSchema } from "@/lib/validation/import";
import { buildImportBatch } from "@/server/services/import-batch";

// Synthetic accounts and rows only.
const CHECKING = "11111111-1111-4111-8111-111111111111";
const RESERVE = "22222222-2222-4222-8222-222222222222";
const STRANGER = "99999999-9999-4999-8999-999999999999";
const GROCERY_BUCKET = "33333333-3333-4333-8333-333333333333";

async function rowFor(
  fields: Partial<ImportRowInput> & Pick<ImportRowInput, "key">,
): Promise<ImportRowInput> {
  const base = {
    accountId: CHECKING,
    occurredOn: "2026-09-02",
    amountCents: "4550",
    direction: "outflow" as const,
    rawDescription: "CITY GROCERY #12",
    transactionType: "purchase" as const,
    movement: "spending" as const,
    pairKey: null,
    categoryKey: "groceries" as const,
    ordinal: 0,
    ...fields,
  };
  const dedupHash = await computeDedupHash(
    {
      accountId: base.accountId,
      source: "csv",
      externalId: null,
      occurredOn: base.occurredOn,
      amountCents: BigInt(base.amountCents),
      direction: base.direction,
      rawDescription: base.rawDescription,
      pending: false,
    },
    base.ordinal,
  );
  return {
    ...base,
    dedupHash,
    ...("dedupHash" in fields ? { dedupHash: fields.dedupHash! } : {}),
  };
}

function batch(
  transactions: ImportRowInput[],
  remember: ImportBatchInput["remember"] = [],
): ImportBatchInput {
  return {
    coverage: [{ accountId: CHECKING, start: "2026-07-01", end: "2026-09-30" }],
    transactions,
    remember,
  };
}

let next = 0;
const context = {
  accountIds: new Set([CHECKING, RESERVE]),
  bucketIdByCategory: new Map([["groceries" as const, GROCERY_BUCKET]]),
  label: "Statements imported during setup, 2026-10-18",
  purpose: "onboarding" as const,
  newId: () => `id-${(next += 1)}`,
};

describe("buildImportBatch", () => {
  it("builds the payload: buckets from the plan, merchant as description, counts per account", async () => {
    next = 0;
    const built = await buildImportBatch(
      batch([await rowFor({ key: "a" })]),
      context,
    );
    expect(built).toEqual({
      ok: true,
      rowCount: 1,
      payload: {
        label: "Statements imported during setup, 2026-10-18",
        purpose: "onboarding",
        coverage: [
          {
            accountId: CHECKING,
            start: "2026-07-01",
            end: "2026-09-30",
            rows: 1,
          },
        ],
        transactions: [
          {
            id: "id-1",
            account_id: CHECKING,
            transaction_type: "purchase",
            status: "settled",
            amount_cents: 4550,
            occurred_on: "2026-09-02",
            description: "City Grocery",
            raw_description: "CITY GROCERY #12",
            dedup_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
            bucket_id: GROCERY_BUCKET,
            pair_id: null,
          },
        ],
        rules: [],
      },
    });
  });

  it("links a transfer's two sides and keeps rows awaiting review for the ledger's review list", async () => {
    next = 0;
    const out = await rowFor({
      key: "out",
      amountCents: "81600",
      rawDescription: "TRANSFER TO 5678",
      transactionType: "transfer_out",
      movement: "transfer",
      pairKey: "in",
      categoryKey: null,
    });
    const inn = await rowFor({
      key: "in",
      accountId: RESERVE,
      amountCents: "81600",
      direction: "inflow",
      rawDescription: "TRANSFER FROM 1234",
      transactionType: "transfer_in",
      movement: "transfer",
      pairKey: "out",
      categoryKey: null,
    });
    const zelle = await rowFor({
      key: "z",
      amountCents: "6000",
      direction: "inflow",
      rawDescription: "ZELLE FROM J",
      transactionType: "other",
      movement: "needs_review",
      categoryKey: null,
    });
    const built = await buildImportBatch(batch([out, inn, zelle]), context);
    if (!built.ok) throw new Error(built.error.reason);
    const rows = (
      built.payload as { transactions: Array<Record<string, unknown>> }
    ).transactions;
    expect(rows.map((r) => [r.id, r.pair_id, r.status, r.bucket_id])).toEqual([
      ["id-1", "id-2", "settled", null],
      ["id-2", "id-1", "settled", null],
      ["id-3", null, "pending_categorization", null],
    ]);
  });

  it("does not put transfers or income in a bucket, even with a category", async () => {
    const pay = await rowFor({
      key: "p",
      direction: "inflow",
      rawDescription: "SYNTHETIC PAYROLL",
      transactionType: "income",
      movement: "income",
      categoryKey: "groceries",
    });
    const built = await buildImportBatch(batch([pay]), context);
    if (!built.ok) throw new Error(built.error.reason);
    expect(
      (built.payload as { transactions: Array<{ bucket_id: unknown }> })
        .transactions[0]!.bucket_id,
    ).toBeNull();
  });

  it("saves remembered corrections only for categories the plan has a bucket for", async () => {
    const built = await buildImportBatch(
      batch(
        [await rowFor({ key: "a" })],
        [
          { matchPattern: "CITY GROCERY", categoryKey: "groceries" },
          { matchPattern: "CORNER CAFE", categoryKey: "dining_coffee" },
        ],
      ),
      context,
    );
    if (!built.ok) throw new Error(built.error.reason);
    expect((built.payload as { rules: unknown }).rules).toEqual([
      { match_pattern: "CITY GROCERY", bucket_id: GROCERY_BUCKET },
    ]);
  });

  it.each([
    [
      "an account that is not the user's",
      { accountId: STRANGER },
      "unknown_account",
    ],
    [
      "a purchase that flows in",
      { direction: "inflow" as const },
      "type_direction_mismatch",
    ],
  ])("refuses %s", async (_label, fields, reason) => {
    const row = await rowFor({ key: "a", ...fields });
    expect(await buildImportBatch(batch([row]), context)).toEqual({
      ok: false,
      error: { reason, row: 0 },
    });
  });

  it("refuses a row whose fields no longer match its hash", async () => {
    const row = await rowFor({ key: "a" });
    const altered = { ...row, amountCents: "1" };
    expect(await buildImportBatch(batch([altered]), context)).toEqual({
      ok: false,
      error: { reason: "hash_mismatch", row: 0 },
    });
  });

  it("refuses a lopsided or same-account pair, and a repeated key", async () => {
    const out = await rowFor({
      key: "out",
      transactionType: "transfer_out",
      movement: "transfer",
      pairKey: "in",
      categoryKey: null,
    });
    const sameAccount = await rowFor({
      key: "in",
      direction: "inflow",
      transactionType: "transfer_in",
      movement: "transfer",
      pairKey: "out",
      categoryKey: null,
    });
    expect(
      await buildImportBatch(batch([out, sameAccount]), context),
    ).toMatchObject({
      ok: false,
      error: { reason: "invalid_pair" },
    });
    const a = await rowFor({ key: "dup" });
    const b = await rowFor({ key: "dup", ordinal: 1 });
    expect(await buildImportBatch(batch([a, b]), context)).toEqual({
      ok: false,
      error: { reason: "duplicate_key", row: 1 },
    });
  });

  it("refuses coverage for an account that is not the user's", async () => {
    const input = {
      ...batch([]),
      coverage: [
        { accountId: STRANGER, start: "2026-07-01", end: "2026-09-30" },
      ],
    };
    expect(await buildImportBatch(input, context)).toEqual({
      ok: false,
      error: { reason: "coverage_account_unknown" },
    });
  });
});

describe("importBatchSchema", () => {
  it("accepts a normal batch and refuses malformed rows", async () => {
    const good = batch([await rowFor({ key: "a" })]);
    expect(importBatchSchema.safeParse(good).success).toBe(true);
    for (const bad of [
      { amountCents: "45.50" },
      { amountCents: "0" },
      { occurredOn: "09/02/2026" },
      { rawDescription: "" },
      { dedupHash: "not-a-hash" },
      { categoryKey: "made_up" },
    ]) {
      const row = { ...good.transactions[0]!, ...bad };
      expect(
        importBatchSchema.safeParse({ ...good, transactions: [row] }).success,
      ).toBe(false);
    }
  });
});
