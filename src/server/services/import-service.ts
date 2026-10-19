import {
  CATEGORIES,
  CATEGORY_KEYS,
  type CategoryKey,
} from "@/domain/categorization/categories";
import { isoDateInTimeZone } from "@/lib/dates/time-zone";
import type { ImportBatchInput } from "@/lib/validation/import";
import type { AccountsRepository } from "@/server/repositories/accounts-repository";
import type { BudgetsRepository } from "@/server/repositories/budgets-repository";
import {
  SupabaseImportsRepository,
  type ImportCommitOutcome,
  type ImportRecord,
  type ImportsRepository,
} from "@/server/repositories/imports-repository";
import type { ProfilesRepository } from "@/server/repositories/profiles-repository";
import { SupabaseAccountsRepository } from "@/server/repositories/accounts-repository";
import { SupabaseBudgetsRepository } from "@/server/repositories/budgets-repository";
import { SupabaseProfilesRepository } from "@/server/repositories/profiles-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";
import type { CategorizationRule } from "@/types/finance";
import { buildImportBatch } from "./import-batch";
import { ImportBatchRejectedError } from "./onboarding-service";

/** What committing an import needs besides the imports themselves. */
export interface ImportCommitDependencies {
  accounts: Pick<AccountsRepository, "listAccounts">;
  buckets: Pick<BudgetsRepository, "listActiveBuckets">;
  profiles: Pick<ProfilesRepository, "getSettings">;
}

/**
 * Category → bucket for an import after onboarding: the active bucket whose
 * name is the category's name. Suggested buckets keep their category's name
 * unless the user renamed or merged them; rows that find no bucket are saved
 * without one, and saved rules (which name a bucket) still apply.
 */
export function bucketIdByCategoryName(
  buckets: ReadonlyArray<{ id: string; name: string }>,
): Map<CategoryKey, string> {
  const byName = new Map(
    buckets.map((bucket) => [bucket.name.trim().toLowerCase(), bucket.id]),
  );
  const map = new Map<CategoryKey, string>();
  for (const key of CATEGORY_KEYS) {
    const id = byName.get(CATEGORIES[key].label.toLowerCase());
    if (id) map.set(key, id);
  }
  return map;
}

/**
 * The server side of imports. It does no parsing: statements are read,
 * mapped, normalized, and hashed in the browser (statement-onboarding.md §2).
 */
export class ImportService {
  constructor(
    private readonly imports: ImportsRepository,
    private readonly commitDeps?: ImportCommitDependencies,
  ) {}

  static withSupabaseClient(client: AppSupabaseClient): ImportService {
    return new ImportService(new SupabaseImportsRepository(client), {
      accounts: new SupabaseAccountsRepository(client),
      buckets: new SupabaseBudgetsRepository(client),
      profiles: new SupabaseProfilesRepository(client),
    });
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

  async listImports(userId: string): Promise<ImportRecord[]> {
    return this.imports.listImports(userId);
  }

  async listRules(userId: string): Promise<CategorizationRule[]> {
    return this.imports.listRules(userId);
  }

  /**
   * Saves an import made after onboarding (ONB-14). Every row is re-checked
   * against the user's open accounts and active buckets before anything is
   * written; rows already in the ledger are skipped by the database.
   */
  async commitBatch(
    userId: string,
    batch: ImportBatchInput,
    now: Date,
  ): Promise<ImportCommitOutcome> {
    if (!this.commitDeps) {
      throw new Error("ImportService was built without commit dependencies.");
    }
    const { accounts, buckets, profiles } = this.commitDeps;
    const [open, active, settings] = await Promise.all([
      accounts.listAccounts(userId),
      buckets.listActiveBuckets(userId),
      profiles.getSettings(userId),
    ]);
    const built = await buildImportBatch(batch, {
      accountIds: new Set(
        open.filter((a) => a.closedAt === null).map((a) => a.id),
      ),
      bucketIdByCategory: bucketIdByCategoryName(active),
      bucketIds: new Set(active.map((bucket) => bucket.id)),
      label: `Statements imported ${isoDateInTimeZone(now, settings.timeZone)}`,
      purpose: "import",
    });
    if (!built.ok) throw new ImportBatchRejectedError(built.error);
    return this.imports.commitImportBatch(built.payload);
  }
}
