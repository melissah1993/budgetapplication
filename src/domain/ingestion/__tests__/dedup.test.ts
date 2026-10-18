import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  computeDedupHash,
  dedupHashInput,
  dedupHashesByAccount,
  excludeAlreadyImported,
  normalizeDescriptionForDedup,
  prepareImportBatch,
  DEDUP_HASH_PATTERN,
} from "@/domain/ingestion/dedup";
import type { IngestedTransaction } from "@/domain/ingestion/types";

// Synthetic rows: fictional merchants, invented amounts.
const CHECKING = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a6b";
const CARD = "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";

function txn(
  overrides: Partial<IngestedTransaction> = {},
): IngestedTransaction {
  return {
    accountId: CHECKING,
    source: "csv",
    externalId: null,
    occurredOn: "2026-08-10",
    amountCents: 450n,
    direction: "outflow",
    rawDescription: "CORNER CAFE #12",
    pending: false,
    ...overrides,
  };
}

/** A month of distinct rows for one account, one per day. */
function month(yyyyMm: string, days: number[]): IngestedTransaction[] {
  return days.map((day) =>
    txn({
      occurredOn: `${yyyyMm}-${String(day).padStart(2, "0")}`,
      amountCents: BigInt(1_000 + day),
      rawDescription: `GREENLEAF MARKET ${day}`,
    }),
  );
}

describe("normalizeDescriptionForDedup", () => {
  it("collapses whitespace, trims, and ignores case", () => {
    expect(normalizeDescriptionForDedup("  Corner\tCafe   #12 \n")).toBe(
      "corner cafe #12",
    );
  });

  it("treats composed and decomposed accents as the same text", () => {
    expect(normalizeDescriptionForDedup("CAFÉ")).toBe(
      normalizeDescriptionForDedup("CAFÉ"),
    );
  });

  it("keeps digits and punctuation, which merchant matching may strip later", () => {
    expect(normalizeDescriptionForDedup("SQ *CAFE 0042")).toBe("sq *cafe 0042");
  });
});

describe("computeDedupHash", () => {
  it("matches a fixed vector, so a stored hash never silently changes", async () => {
    expect(await computeDedupHash(txn(), 0)).toBe(
      "05638a702ff41c4caee21158c9ccb85c89c97992a203754fac149ac2094fd95f",
    );
  });

  it("agrees with an independent SHA-256 of the documented input (browser and server)", async () => {
    const rows = [
      txn(),
      txn({ direction: "inflow", rawDescription: "Refund — Café Ñ" }),
      txn({
        accountId: CARD,
        amountCents: 1_234_567n,
        occurredOn: "2026-02-28",
      }),
    ];
    for (const [ordinal, row] of rows.entries()) {
      const expected = createHash("sha256")
        .update(dedupHashInput(row, ordinal), "utf8")
        .digest("hex");
      expect(await computeDedupHash(row, ordinal)).toBe(expected);
    }
  });

  it("is lowercase hex of 64 characters", async () => {
    expect(await computeDedupHash(txn(), 3)).toMatch(DEDUP_HASH_PATTERN);
  });

  it("changes with every identity field and with the ordinal", async () => {
    const base = await computeDedupHash(txn(), 0);
    const variants = await Promise.all([
      computeDedupHash(txn({ accountId: CARD }), 0),
      computeDedupHash(txn({ occurredOn: "2026-08-11" }), 0),
      computeDedupHash(txn({ direction: "inflow" }), 0),
      computeDedupHash(txn({ amountCents: 451n }), 0),
      computeDedupHash(txn({ rawDescription: "CORNER CAFE #13" }), 0),
      computeDedupHash(txn(), 1),
    ]);
    expect(new Set([base, ...variants]).size).toBe(7);
  });

  it("ignores source, pending, and differences normalization removes", async () => {
    const base = await computeDedupHash(txn(), 0);
    expect(
      await computeDedupHash(
        txn({
          accountId: CHECKING.toUpperCase(),
          rawDescription: " corner  cafe #12 ",
          source: "plaid",
        }),
        0,
      ),
    ).toBe(base);
  });

  it("cannot be collided by a description that imitates the field separator", () => {
    const a = dedupHashInput(txn({ rawDescription: 'x","outflow' }), 0);
    const b = dedupHashInput(txn({ rawDescription: "x" }), 0);
    expect(a).not.toBe(b);
    expect(JSON.parse(a)).toHaveLength(7);
  });

  it("rejects rows that break the canonical invariants", async () => {
    await expect(computeDedupHash(txn({ amountCents: 0n }), 0)).rejects.toThrow(
      RangeError,
    );
    await expect(
      computeDedupHash(txn({ occurredOn: "08/10/2026" }), 0),
    ).rejects.toThrow(RangeError);
    await expect(computeDedupHash(txn(), -1)).rejects.toThrow(RangeError);
    await expect(computeDedupHash(txn(), 0.5)).rejects.toThrow(RangeError);
  });
});

describe("prepareImportBatch", () => {
  it("T4: keeps two identical purchases on one day as ordinals 0 and 1", async () => {
    const batch = await prepareImportBatch([[txn(), txn()]]);
    expect(batch.rows.map((r) => r.ordinal)).toEqual([0, 1]);
    expect(new Set(batch.rows.map((r) => r.dedupHash)).size).toBe(2);
    expect(batch.overlapping).toEqual([]);
  });

  it("T4: re-importing the same file adds 0", async () => {
    const file = [txn(), txn(), txn({ amountCents: 1_299n })];
    const first = await prepareImportBatch([file]);
    const ledger = dedupHashesByAccount(first.rows);

    const again = await prepareImportBatch([file]);
    const result = excludeAlreadyImported(
      again.rows,
      new Map([...ledger].map(([id, hashes]) => [id, new Set(hashes)])),
    );
    expect(result.newRows).toEqual([]);
    expect(result.alreadyImported).toHaveLength(3);
  });

  it("T5: overlapping statements Jul–Sep and Aug–Oct keep August and September once", async () => {
    const jul = month("2026-07", [3, 17]);
    const aug = month("2026-08", [4, 18]);
    const sep = month("2026-09", [2, 21]);
    const oct = month("2026-10", [6, 20]);
    // Two identical coffees in August appear in both statements.
    const coffees = [txn(), txn()];

    const batch = await prepareImportBatch([
      [...jul, ...aug, ...coffees, ...sep],
      [...aug, ...coffees, ...sep, ...oct],
    ]);

    const months = batch.rows.map((r) => r.transaction.occurredOn.slice(0, 7));
    expect(months.filter((m) => m === "2026-07")).toHaveLength(2);
    expect(months.filter((m) => m === "2026-08")).toHaveLength(4);
    expect(months.filter((m) => m === "2026-09")).toHaveLength(2);
    expect(months.filter((m) => m === "2026-10")).toHaveLength(2);
    expect(batch.overlapping).toHaveLength(6);
    expect(batch.overlapping.every((r) => r.statement === 1)).toBe(true);
  });

  it("T5: keeps the extra copy when a later statement has more identical rows", async () => {
    const batch = await prepareImportBatch([
      [txn(), txn()],
      [txn(), txn(), txn()],
    ]);
    expect(batch.rows).toHaveLength(3);
    expect(batch.rows[2]).toMatchObject({ statement: 1, row: 2, ordinal: 2 });
    expect(batch.overlapping).toHaveLength(2);
  });

  it("does not treat the same purchase on two accounts as a duplicate", async () => {
    const batch = await prepareImportBatch([
      [txn()],
      [txn({ accountId: CARD })],
    ]);
    expect(batch.rows).toHaveLength(2);
    expect(batch.overlapping).toEqual([]);
  });

  it("holds pending rows apart and leaves them out of the ordinals", async () => {
    const batch = await prepareImportBatch([
      [txn({ pending: true }), txn(), txn({ pending: true })],
    ]);
    expect(batch.pending.map((p) => p.row)).toEqual([0, 2]);
    expect(batch.rows).toHaveLength(1);
    expect(batch.rows[0]).toMatchObject({ row: 1, ordinal: 0 });
    // The posted row hashes as it would once the pending ones had gone.
    expect(batch.rows[0]?.dedupHash).toBe(await computeDedupHash(txn(), 0));
  });

  it("numbers identical rows the same whatever else the file contains", async () => {
    const alone = await prepareImportBatch([[txn(), txn()]]);
    const mixed = await prepareImportBatch([
      [txn(), ...month("2026-08", [1, 2, 3]), txn()],
    ]);
    expect(
      mixed.rows.filter((r) => r.transaction.amountCents === 450n),
    ).toEqual(
      expect.arrayContaining(
        alone.rows.map((r) =>
          expect.objectContaining({ dedupHash: r.dedupHash }),
        ),
      ),
    );
  });

  it("is deterministic", async () => {
    const statements = [[txn(), txn(), ...month("2026-08", [5, 9])]];
    expect(await prepareImportBatch(statements)).toEqual(
      await prepareImportBatch(statements),
    );
  });

  it("handles an empty batch", async () => {
    expect(await prepareImportBatch([])).toEqual({
      rows: [],
      overlapping: [],
      pending: [],
    });
  });
});

describe("dedupHashesByAccount and excludeAlreadyImported", () => {
  it("groups hashes by lowercase account id", async () => {
    const batch = await prepareImportBatch([
      [txn(), txn({ accountId: CARD.toUpperCase() })],
    ]);
    const grouped = dedupHashesByAccount(batch.rows);
    expect([...grouped.keys()].sort()).toEqual([CHECKING, CARD].sort());
    expect(grouped.get(CARD)).toEqual([batch.rows[1]?.dedupHash]);
  });

  it("skips only rows whose hash the ledger has for that same account", async () => {
    const batch = await prepareImportBatch([[txn(), txn({ accountId: CARD })]]);
    const checkingHash = batch.rows[0]!.dedupHash;
    const result = excludeAlreadyImported(
      batch.rows,
      // The checking row's hash, recorded against the wrong account.
      new Map([[CARD, new Set([checkingHash])]]),
    );
    expect(result.alreadyImported).toEqual([]);
    expect(result.newRows).toHaveLength(2);
  });
});
