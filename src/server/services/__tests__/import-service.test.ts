import { describe, expect, it } from "vitest";
import { existingHashesSchema, IMPORT_MAX_ROWS } from "@/lib/validation/import";
import {
  DEDUP_HASH_CHUNK_SIZE,
  SupabaseImportsRepository,
  type ImportsRepository,
} from "@/server/repositories/imports-repository";
import { ImportService } from "@/server/services/import-service";
import type { AppSupabaseClient } from "@/server/supabase-client";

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
}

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
