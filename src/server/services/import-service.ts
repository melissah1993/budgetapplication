import {
  SupabaseImportsRepository,
  type ImportsRepository,
} from "@/server/repositories/imports-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

/**
 * The server side of imports. It does no parsing: statements are read,
 * mapped, normalized, and hashed in the browser (statement-onboarding.md §2).
 * Commit and delete arrive with ONB-9.
 */
export class ImportService {
  constructor(private readonly imports: ImportsRepository) {}

  static withSupabaseClient(client: AppSupabaseClient): ImportService {
    return new ImportService(new SupabaseImportsRepository(client));
  }

  /**
   * The subset of `hashes` already in this account's ledger, sorted. The
   * user filter means another user's account id simply finds nothing.
   */
  async existingHashes(
    userId: string,
    accountId: string,
    hashes: readonly string[],
  ): Promise<string[]> {
    const wanted = new Set(hashes);
    if (wanted.size === 0) return [];
    const found = await this.imports.findExistingDedupHashes(
      userId,
      accountId,
      [...wanted],
    );
    return [...found].filter((hash) => wanted.has(hash)).sort();
  }

  /**
   * Deletes an import and its transactions (rules.md Transactions #13).
   * The database writes the audit record in the same transaction.
   */
  async deleteImport(importId: string): Promise<number> {
    return this.imports.deleteImport(importId);
  }
}
