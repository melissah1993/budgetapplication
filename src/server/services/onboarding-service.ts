/**
 * Statement-first onboarding's save (ONB-9; statement-onboarding.md §4):
 * the approved plan and the approved transactions, written together by
 * `complete_statement_onboarding` — both, or neither.
 */
import type { CategoryKey } from "@/domain/categorization/categories";
import { isoDateInTimeZone } from "@/lib/dates/time-zone";
import { parseUtcDate } from "@/lib/dates/utc";
import type { ImportBatchInput } from "@/lib/validation/import";
import type { ValidatedSetupPlan } from "@/lib/validation/setup-plan";
import {
  SupabaseAccountsRepository,
  type AccountsRepository,
} from "@/server/repositories/accounts-repository";
import {
  SupabaseProfilesRepository,
  type ProfilesRepository,
} from "@/server/repositories/profiles-repository";
import {
  SupabaseSetupRepository,
  type OnboardingCommitOutcome,
  type OnboardingRepository,
  type SetupPlanRows,
} from "@/server/repositories/setup-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";
import { buildImportBatch, type ImportBatchError } from "./import-batch";
import { buildSetupPlanRows } from "./setup-service";

/** The approved rows failed a server check; nothing was written. */
export class ImportBatchRejectedError extends Error {
  constructor(readonly detail: ImportBatchError) {
    super("The imported rows could not be verified.");
    this.name = "ImportBatchRejectedError";
  }
}

/**
 * Category → database bucket id. `buildSetupPlanRows` maps the plan's
 * buckets in order, so the i-th plan bucket is the i-th row.
 */
export function bucketIdByCategory(
  plan: ValidatedSetupPlan,
  rows: SetupPlanRows,
): Map<CategoryKey, string> {
  const map = new Map<CategoryKey, string>();
  plan.buckets.forEach((bucket, index) => {
    for (const category of bucket.categoryKeys ?? []) {
      map.set(category, rows.buckets[index]!.id);
    }
  });
  return map;
}

export class OnboardingService {
  constructor(
    private readonly onboarding: OnboardingRepository,
    private readonly profiles: ProfilesRepository,
    private readonly accounts: AccountsRepository,
  ) {}

  static withSupabaseClient(client: AppSupabaseClient): OnboardingService {
    return new OnboardingService(
      new SupabaseSetupRepository(client),
      new SupabaseProfilesRepository(client),
      new SupabaseAccountsRepository(client),
    );
  }

  /**
   * `batch` null is "Use for setup only" (D1): the plan without the rows.
   * `now` is passed in so the month and the import label are testable.
   */
  async complete(
    userId: string,
    plan: ValidatedSetupPlan,
    batch: ImportBatchInput | null,
    now: Date,
  ): Promise<OnboardingCommitOutcome> {
    const rows = buildSetupPlanRows(plan);
    const { timeZone } = await this.profiles.getSettings(userId);
    const todayIso = isoDateInTimeZone(now, timeZone);
    const today = parseUtcDate(todayIso);

    let payload = null;
    if (batch) {
      const open = (await this.accounts.listAccounts(userId)).filter(
        (account) => account.closedAt === null,
      );
      const built = await buildImportBatch(batch, {
        accountIds: new Set(open.map((account) => account.id)),
        bucketIdByCategory: bucketIdByCategory(plan, rows),
        label: `Statements imported during setup, ${todayIso}`,
        purpose: "onboarding",
      });
      if (!built.ok) throw new ImportBatchRejectedError(built.error);
      payload = built.payload;
    }

    return this.onboarding.completeStatementOnboarding(rows, payload, {
      year: today.getUTCFullYear(),
      month: today.getUTCMonth() + 1,
    });
  }
}
