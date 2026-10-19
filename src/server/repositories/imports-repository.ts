import type { AppSupabaseClient } from "@/server/supabase-client";
import type { Json } from "@/types/database";
import type { CategorizationRule } from "@/types/finance";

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
  /** Writes a batch `buildImportBatch` built, in one transaction. */
  commitImportBatch(payload: Json): Promise<ImportCommitOutcome>;
  /** The user's imports, newest first. */
  listImports(userId: string): Promise<ImportRecord[]>;
  /** The user's active categorization rules. */
  listRules(userId: string): Promise<CategorizationRule[]>;
}

export interface ImportCommitOutcome {
  importId: string;
  inserted: number;
  skipped: number;
}

/** One account's part of an import: dates and a count, never row content. */
export interface ImportCoverageRecord {
  accountId: string;
  start: string;
  end: string;
  rows: number;
}

export interface ImportRecord {
  id: string;
  label: string;
  purpose: "onboarding" | "import";
  coverage: ImportCoverageRecord[];
  rowCount: number;
  createdAt: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Reads the stored coverage defensively: it is JSON, so trust nothing. */
function toCoverage(value: Json): ImportCoverageRecord[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
    const { accountId, start, end, rows } = entry as Record<string, Json>;
    if (
      typeof accountId !== "string" ||
      typeof start !== "string" ||
      typeof end !== "string" ||
      !ISO_DATE.test(start) ||
      !ISO_DATE.test(end)
    ) {
      return [];
    }
    return [
      { accountId, start, end, rows: typeof rows === "number" ? rows : 0 },
    ];
  });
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

  async commitImportBatch(payload: Json): Promise<ImportCommitOutcome> {
    const { data, error } = await this.client.rpc("commit_import_batch", {
      p_batch: payload,
    });
    const result = data as {
      import_id?: string;
      inserted?: number;
      skipped?: number;
    } | null;
    if (error || !result || typeof result.import_id !== "string") {
      throw new Error("Failed to save the import.");
    }
    return {
      importId: result.import_id,
      inserted: result.inserted ?? 0,
      skipped: result.skipped ?? 0,
    };
  }

  async listImports(userId: string): Promise<ImportRecord[]> {
    const { data, error } = await this.client
      .from("imported_files")
      .select("id, label, purpose, coverage, row_count, created_at")
      .eq("user_id", userId)
      .eq("status", "committed")
      .order("created_at", { ascending: false });
    if (error) {
      throw new Error("Failed to load imports.");
    }
    return (data ?? []).map((row) => ({
      id: row.id,
      label: row.label,
      purpose: row.purpose === "onboarding" ? "onboarding" : "import",
      coverage: toCoverage(row.coverage),
      rowCount: row.row_count,
      createdAt: row.created_at,
    }));
  }

  async listRules(userId: string): Promise<CategorizationRule[]> {
    const { data, error } = await this.client
      .from("categorization_rules")
      .select(
        "id, match_type, match_pattern, priority, transaction_type, bucket_id, merchant_id, is_active",
      )
      .eq("user_id", userId)
      .eq("is_active", true);
    if (error) {
      throw new Error("Failed to load categorization rules.");
    }
    return (data ?? []).map((row) => ({
      id: row.id,
      matchType: row.match_type,
      matchPattern: row.match_pattern,
      priority: row.priority,
      transactionType: row.transaction_type,
      bucketId: row.bucket_id,
      merchantId: row.merchant_id,
      isActive: row.is_active,
    }));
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
