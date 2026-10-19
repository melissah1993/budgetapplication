import { describe, expect, it } from "vitest";
import { computeDedupHash } from "@/domain/ingestion/dedup";
import {
  existingHashesSchema,
  IMPORT_MAX_ROWS,
  type ImportBatchInput,
} from "@/lib/validation/import";
import {
  DEDUP_HASH_CHUNK_SIZE,
  SupabaseImportsRepository,
  type ImportCommitOutcome,
  type ImportRecord,
  type ImportsRepository,
} from "@/server/repositories/imports-repository";
import {
  ImportService,
  bucketIdByCategoryName,
  type ImportCommitDependencies,
} from "@/server/services/import-service";
import { ImportBatchRejectedError } from "@/server/services/onboarding-service";
import type { AppSupabaseClient } from "@/server/supabase-client";
import type { Json } from "@/types/database";
import type { CategorizationRule } from "@/types/finance";

const USER = "11111111-1111-4111-8111-111111111111";
const ACCOUNT = "22222222-2222-4222-8222-222222222222";

const hash = (n: number) => n.toString(16).padStart(64, "0");

class FakeImportsRepository implements ImportsRepository {
  calls: Array<{ userId: string; accountId: string; hashes: string[] }> = [];

  constructor(private readonly ledger: Set<string>) {}

  async findExistingDedupHashes(
    userId: string,
    accountId: string,
    hashes: readonly string[],
  ): Promise<Set<string>> {
    this.calls.push({ userId, accountId, hashes: [...hashes] });
    return new Set(hashes.filter((h) => this.ledger.has(h)));
  }

  deleted: string[] = [];

  async deleteImport(importId: string): Promise<number> {
    this.deleted.push(importId);
    return 3;
  }

  committed: Json[] = [];

  async commitImportBatch(payload: Json): Promise<ImportCommitOutcome> {
    this.committed.push(payload);
    return { importId: "import-1", inserted: 1, skipped: 0 };
  }

  async listImports(): Promise<ImportRecord[]> {
    return [];
  }

  async listRules(): Promise<CategorizationRule[]> {
    return [];
  }
}

const GROCERIES_BUCKET = "33333333-3333-4333-8333-333333333333";
const OTHER_USERS_BUCKET = "44444444-4444-4444-8444-444444444444";

const deps: ImportCommitDependencies = {
  accounts: {
    listAccounts: async () => [
      {
        id: ACCOUNT,
        name: "Checking",
        accountType: "checking",
        role: "spending",
        institutionName: null,
        maskedIdentifier: null,
        balanceCents: 0n,
        balanceAsOf: null,
        closedAt: null,
        source: "manual",
      },
    ],
  },
  buckets: {
    listActiveBuckets: async () => [
      {
        id: GROCERIES_BUCKET,
        name: "Groceries",
        bucketType: "essential",
        fundedGoalId: null,
        defaultMonthlyTargetCents: 12000n,
        defaultCapType: "none",
        archivedAt: null,
      },
    ],
  },
  profiles: {
    getSettings: async () => ({ timeZone: "UTC", onboardedAt: null }),
  },
} as unknown as ImportCommitDependencies;

async function batchOf(
  extra: Partial<ImportBatchInput["transactions"][number]> = {},
): Promise<ImportBatchInput> {
  const fields = {
    accountId: ACCOUNT,
    occurredOn: "2026-10-02",
    amountCents: "4550",
    direction: "outflow" as const,
    rawDescription: "CITY GROCERY",
  };
  return {
    coverage: [{ accountId: ACCOUNT, start: "2026-10-01", end: "2026-10-31" }],
    transactions: [
      {
        key: "a",
        ...fields,
        transactionType: "purchase",
        movement: "spending",
        pairKey: null,
        categoryKey: "groceries",
        ordinal: 0,
        dedupHash: await computeDedupHash(
          {
            ...fields,
            source: "csv",
            externalId: null,
            amountCents: 4550n,
            pending: false,
          },
          0,
        ),
        ...extra,
      },
    ],
    remember: [{ matchPattern: "city grocery", categoryKey: "groceries" }],
  };
}

describe("ImportService.commitBatch", () => {
  it("files a category under the bucket of the same name and labels the import", async () => {
    const repo = new FakeImportsRepository(new Set());
    const outcome = await new ImportService(repo, deps).commitBatch(
      USER,
      await batchOf(),
      new Date("2026-10-19T12:00:00Z"),
    );
    expect(outcome).toEqual({ importId: "import-1", inserted: 1, skipped: 0 });
    const payload = repo.committed[0] as {
      label: string;
      purpose: string;
      transactions: Array<{ bucket_id: string | null }>;
      rules: Array<{ bucket_id: string }>;
    };
    expect(payload.label).toBe("Statements imported 2026-10-19");
    expect(payload.purpose).toBe("import");
    expect(payload.transactions[0]!.bucket_id).toBe(GROCERIES_BUCKET);
    expect(payload.rules).toEqual([
      { match_pattern: "city grocery", bucket_id: GROCERIES_BUCKET },
    ]);
  });

  it("keeps a bucket a saved rule chose, but only one of the user's", async () => {
    const repo = new FakeImportsRepository(new Set());
    const service = new ImportService(repo, deps);
    await service.commitBatch(
      USER,
      await batchOf({ categoryKey: null, bucketId: GROCERIES_BUCKET }),
      new Date(),
    );
    expect(
      (repo.committed[0] as { transactions: Array<{ bucket_id: string }> })
        .transactions[0]!.bucket_id,
    ).toBe(GROCERIES_BUCKET);

    await expect(
      service.commitBatch(
        USER,
        await batchOf({ bucketId: OTHER_USERS_BUCKET }),
        new Date(),
      ),
    ).rejects.toBeInstanceOf(ImportBatchRejectedError);
    expect(repo.committed).toHaveLength(1);
  });

  it("matches categories to buckets by name only", () => {
    expect(
      [
        ...bucketIdByCategoryName([
          { id: "b1", name: " groceries " },
          { id: "b2", name: "Dining & Coffee" },
          { id: "b3", name: "Fun money" },
        ]),
      ].sort(),
    ).toEqual([
      ["dining_coffee", "b2"],
      ["groceries", "b1"],
    ]);
  });
});

describe("ImportService.deleteImport", () => {
  it("deletes through the repository and returns the count", async () => {
    const repo = new FakeImportsRepository(new Set());
    expect(await new ImportService(repo).deleteImport(ACCOUNT)).toBe(3);
    expect(repo.deleted).toEqual([ACCOUNT]);
  });
});

describe("ImportService.existingHashes", () => {
  it("returns the hashes the ledger already holds, sorted", async () => {
    const repo = new FakeImportsRepository(new Set([hash(3), hash(1)]));
    const service = new ImportService(repo);
    expect(
      await service.existingHashes(USER, ACCOUNT, [hash(3), hash(2), hash(1)]),
    ).toEqual([hash(1), hash(3)]);
    expect(repo.calls[0]).toMatchObject({ userId: USER, accountId: ACCOUNT });
  });

  it("asks once per distinct hash", async () => {
    const repo = new FakeImportsRepository(new Set());
    await new ImportService(repo).existingHashes(USER, ACCOUNT, [
      hash(1),
      hash(1),
      hash(2),
    ]);
    expect(repo.calls[0]?.hashes).toEqual([hash(1), hash(2)]);
  });

  it("skips the database when there is nothing to check", async () => {
    const repo = new FakeImportsRepository(new Set());
    expect(
      await new ImportService(repo).existingHashes(USER, ACCOUNT, []),
    ).toEqual([]);
    expect(repo.calls).toEqual([]);
  });
});

/** Records each query's filters and answers from a fixed ledger. */
function fakeClient(ledger: string[], fail = false) {
  const queries: Array<Record<string, unknown>> = [];
  const client = {
    from(table: string) {
      const query: Record<string, unknown> = { table };
      queries.push(query);
      const builder = {
        select(columns: string) {
          query.select = columns;
          return builder;
        },
        eq(column: string, value: string) {
          query[`eq:${column}`] = value;
          return builder;
        },
        neq(column: string, value: string) {
          query[`neq:${column}`] = value;
          return builder;
        },
        in(column: string, values: string[]) {
          query[`in:${column}`] = values;
          return Promise.resolve(
            fail
              ? { data: null, error: { code: "XX000" } }
              : {
                  data: values
                    .filter((v) => ledger.includes(v))
                    .map((dedup_hash) => ({ dedup_hash })),
                  error: null,
                },
          );
        },
      };
      return builder;
    },
  };
  return { client: client as unknown as AppSupabaseClient, queries };
}

describe("SupabaseImportsRepository.findExistingDedupHashes", () => {
  it("checks only this user's non-void rows on this account", async () => {
    const { client, queries } = fakeClient([hash(1)]);
    const found = await new SupabaseImportsRepository(
      client,
    ).findExistingDedupHashes(USER, ACCOUNT, [hash(1), hash(2)]);
    expect([...found]).toEqual([hash(1)]);
    expect(queries[0]).toMatchObject({
      table: "transactions",
      select: "dedup_hash",
      "eq:user_id": USER,
      "eq:account_id": ACCOUNT,
      "neq:status": "void",
    });
  });

  it("splits a large check into chunks", async () => {
    const hashes = Array.from(
      { length: DEDUP_HASH_CHUNK_SIZE * 2 + 1 },
      (_, i) => hash(i),
    );
    const { client, queries } = fakeClient([hash(0), hashes.at(-1)!]);
    const found = await new SupabaseImportsRepository(
      client,
    ).findExistingDedupHashes(USER, ACCOUNT, hashes);
    expect(queries).toHaveLength(3);
    expect((queries[2]?.["in:dedup_hash"] as string[]).length).toBe(1);
    expect(found.size).toBe(2);
  });

  it("fails without echoing anything from the database", async () => {
    const { client } = fakeClient([], true);
    await expect(
      new SupabaseImportsRepository(client).findExistingDedupHashes(
        USER,
        ACCOUNT,
        [hash(1)],
      ),
    ).rejects.toThrow("Failed to check imported transactions.");
  });
});

describe("existingHashesSchema", () => {
  it("accepts an account id and dedup hashes", () => {
    expect(
      existingHashesSchema.safeParse({ accountId: ACCOUNT, hashes: [hash(1)] })
        .success,
    ).toBe(true);
  });

  it("rejects anything that is not a dedup hash, without repeating it", () => {
    const result = existingHashesSchema.safeParse({
      accountId: ACCOUNT,
      hashes: ["GREENLEAF MARKET 12.50"],
    });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).not.toContain("GREENLEAF");
  });

  it("rejects a bad account id and too many hashes", () => {
    expect(
      existingHashesSchema.safeParse({ accountId: "acct-1", hashes: [] })
        .success,
    ).toBe(false);
    expect(
      existingHashesSchema.safeParse({
        accountId: ACCOUNT,
        hashes: Array.from({ length: IMPORT_MAX_ROWS + 1 }, () => hash(1)),
      }).success,
    ).toBe(false);
  });
});

describe("SupabaseImportsRepository.listImports", () => {
  it("reads this user's committed imports and keeps only well-formed coverage", async () => {
    const filters: Record<string, unknown> = {};
    const rows = [
      {
        id: "i1",
        label: "Statements imported 2026-10-19",
        purpose: "import",
        coverage: [
          {
            accountId: ACCOUNT,
            start: "2026-10-01",
            end: "2026-10-31",
            rows: 4,
          },
          { accountId: ACCOUNT, start: "not a date", end: "2026-10-31" },
          "garbage",
        ],
        row_count: 4,
        created_at: "2026-10-19T12:00:00Z",
      },
    ];
    const builder = {
      select(columns: string) {
        filters.select = columns;
        return builder;
      },
      eq(column: string, value: string) {
        filters[`eq:${column}`] = value;
        return builder;
      },
      order(column: string) {
        filters.order = column;
        return Promise.resolve({ data: rows, error: null });
      },
    };
    const client = {
      from(table: string) {
        filters.table = table;
        return builder;
      },
    } as unknown as AppSupabaseClient;

    const imports = await new SupabaseImportsRepository(client).listImports(
      USER,
    );
    expect(filters).toMatchObject({
      table: "imported_files",
      "eq:user_id": USER,
      "eq:status": "committed",
      order: "created_at",
    });
    // Never the file name: it is not even selected.
    expect(String(filters.select)).not.toContain("filename");
    expect(imports).toEqual([
      {
        id: "i1",
        label: "Statements imported 2026-10-19",
        purpose: "import",
        coverage: [
          {
            accountId: ACCOUNT,
            start: "2026-10-01",
            end: "2026-10-31",
            rows: 4,
          },
        ],
        rowCount: 4,
        createdAt: "2026-10-19T12:00:00Z",
      },
    ]);
  });
});
