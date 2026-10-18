import type { AppSupabaseClient } from "@/server/supabase-client";

/**
 * Hashes per request. Each one is 64 characters in the query string, so this
 * keeps a request URL well under common proxy limits.
 */
export const DEDUP_HASH_CHUNK_SIZE = 200;

/**
 * Persistence boundary for imports. Domain logic and components must never
 * query Supabase directly (docs/architecture.md).
 */
export interface ImportsRepository {
  /**
   * Which of `hashes` the ledger already holds for this account, among rows
   * that are not void — the same rows the dedup index covers (ONB-1).
   */
  findExistingDedupHashes(
    userId: string,
    accountId: string,
    hashes: readonly string[],
  ): Promise<Set<string>>;
  /** Deletes an import and its transactions; returns how many were removed. */
  deleteImport(importId: string): Promise<number>;
}

/** The import does not exist or is not the caller's. */
export class ImportNotFoundError extends Error {
  constructor() {
    super("Import not found.");
    this.name = "ImportNotFoundError";
  }
}

export class SupabaseImportsRepository implements ImportsRepository {
  constructor(private readonly client: AppSupabaseClient) {}

  async deleteImport(importId: string): Promise<number> {
    const { data, error } = await this.client.rpc("delete_import_batch", {
      p_import_id: importId,
    });
    if (error?.code === "P0002") throw new ImportNotFoundError();
    if (error || typeof data !== "number") {
      throw new Error("Failed to delete import.");
    }
    return data;
  }

  async findExistingDedupHashes(
    userId: string,
    accountId: string,
    hashes: readonly string[],
  ): Promise<Set<string>> {
    const found = new Set<string>();
    for (let start = 0; start < hashes.length; start += DEDUP_HASH_CHUNK_SIZE) {
      const chunk = hashes.slice(start, start + DEDUP_HASH_CHUNK_SIZE);
      const { data, error } = await this.client
        .from("transactions")
        .select("dedup_hash")
        .eq("user_id", userId)
        .eq("account_id", accountId)
        .neq("status", "void")
        .in("dedup_hash", chunk);

      if (error) {
        throw new Error("Failed to check imported transactions.");
      }
      for (const row of data ?? []) {
        if (row.dedup_hash !== null) found.add(row.dedup_hash);
      }
    }
    return found;
  }
}
