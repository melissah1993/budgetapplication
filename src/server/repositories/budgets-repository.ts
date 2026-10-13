import type {
  BucketType,
  BudgetBucketTargetInput,
  BudgetSpendEntry,
  MoneyCents,
} from "@/types/finance";
import { formatUtcDate, monthBounds, parseUtcDate } from "@/lib/dates/utc";
import { toDbCents } from "@/lib/money/serialize";
import type { CapType } from "@/domain/budgets/resolve-effective-target";
import type { AppSupabaseClient } from "@/server/supabase-client";

/** The name is already used by another of the user's active buckets. */
export class BucketNameTakenError extends Error {
  constructor() {
    super("An active bucket already has this name.");
    this.name = "BucketNameTakenError";
  }
}

/** No such bucket for this user in the state the operation needs. */
export class BucketNotFoundError extends Error {
  constructor() {
    super("Budget bucket not found.");
    this.name = "BucketNotFoundError";
  }
}

const UNIQUE_VIOLATION = "23505";
const NO_DATA_FOUND = "P0002";

function bucketWriteError(code: string | undefined, fallback: string): Error {
  if (code === UNIQUE_VIOLATION) return new BucketNameTakenError();
  if (code === NO_DATA_FOUND) return new BucketNotFoundError();
  return new Error(fallback);
}

const BUCKET_COLUMNS =
  "id, name, bucket_type, funded_goal_id, default_monthly_target_cents, default_cap_type, archived_at";

export interface BudgetBucketRecord {
  id: string;
  name: string;
  bucketType: BucketType;
  fundedGoalId: string | null;
  defaultMonthlyTargetCents: MoneyCents;
  defaultCapType: CapType;
  archivedAt: string | null;
}

export interface BudgetBucketWrite {
  id?: string;
  name: string;
  bucketType: BucketType;
  fundedGoalId: string | null;
  defaultMonthlyTargetCents?: MoneyCents;
  defaultCapType?: CapType;
}

/** One bucket and its monthly amount, saved together. */
export interface BudgetBucketSave {
  /** Null creates a bucket; an id edits that bucket. */
  id: string | null;
  name: string;
  bucketType: BucketType;
  monthlyTargetCents: MoneyCents;
  capType: CapType;
}

export interface BudgetBucketTargetWrite {
  bucketId: string;
  plannedCents: MoneyCents;
  capType: "none" | "soft" | "hard";
}

export interface BudgetPeriodRecord {
  id: string;
  startsOn: string;
  endsOn: string;
}

export interface BudgetsRepository {
  getCurrentMonthlyPeriod(
    userId: string,
    asOfDate: string,
  ): Promise<BudgetPeriodRecord | null>;
  listTargetsForPeriod(
    userId: string,
    periodId: string,
  ): Promise<BudgetBucketTargetInput[]>;
  listSpendEntriesForPeriod(
    userId: string,
    startsOn: string,
    endsOn: string,
  ): Promise<BudgetSpendEntry[]>;
  getBucket(
    userId: string,
    bucketId: string,
  ): Promise<BudgetBucketRecord | null>;
  /** Buckets already pointing at `goalId` — at most one is allowed. */
  listBucketsFundingGoal(
    userId: string,
    goalId: string,
  ): Promise<BudgetBucketRecord[]>;
  insertBuckets(
    userId: string,
    rows: BudgetBucketWrite[],
  ): Promise<BudgetBucketRecord[]>;
  updateBucket(
    userId: string,
    bucketId: string,
    patch: Partial<BudgetBucketWrite>,
  ): Promise<BudgetBucketRecord>;
  insertTargets(
    userId: string,
    periodId: string,
    rows: BudgetBucketTargetWrite[],
  ): Promise<void>;
  findActiveBucketByName(
    userId: string,
    name: string,
  ): Promise<BudgetBucketRecord | null>;
  listActiveBuckets(userId: string): Promise<BudgetBucketRecord[]>;
  listPeriodTargetOverrides(
    userId: string,
    periodId: string,
  ): Promise<
    Array<{ bucketId: string; plannedCents: MoneyCents; capType: CapType }>
  >;
  ensureMonthlyPeriod(
    userId: string,
    asOfDate: string,
  ): Promise<BudgetPeriodRecord>;
  /** Archived buckets the user created; signup starter buckets are left out. */
  listArchivedBuckets(userId: string): Promise<BudgetBucketRecord[]>;
  /**
   * Creates or edits a bucket and sets its monthly amount for the given month
   * and every later one, in one transaction. Returns the bucket id. The owner
   * is the authenticated session.
   */
  saveBucket(
    input: BudgetBucketSave,
    period: { year: number; month: number },
  ): Promise<string>;
  /**
   * Archives or restores a bucket and records an audit event, in one
   * transaction. Archiving clears any goal link and returns that goal's id.
   */
  setBucketArchived(
    bucketId: string,
    archived: boolean,
  ): Promise<string | null>;
}

function toBucketRecord(row: {
  id: string;
  name: string;
  bucket_type: BucketType;
  funded_goal_id: string | null;
  default_monthly_target_cents: number;
  default_cap_type: CapType;
  archived_at: string | null;
}): BudgetBucketRecord {
  return {
    id: row.id,
    name: row.name,
    bucketType: row.bucket_type,
    fundedGoalId: row.funded_goal_id,
    defaultMonthlyTargetCents: BigInt(row.default_monthly_target_cents),
    defaultCapType: row.default_cap_type,
    archivedAt: row.archived_at,
  };
}

export class SupabaseBudgetsRepository implements BudgetsRepository {
  constructor(private readonly client: AppSupabaseClient) {}

  async getCurrentMonthlyPeriod(
    userId: string,
    asOfDate: string,
  ): Promise<BudgetPeriodRecord | null> {
    const { data, error } = await this.client
      .from("budget_periods")
      .select("id, starts_on, ends_on")
      .eq("user_id", userId)
      .eq("period_type", "monthly")
      .lte("starts_on", asOfDate)
      .gte("ends_on", asOfDate)
      .maybeSingle();

    if (error) {
      throw new Error("Failed to load budget period.");
    }
    if (!data) return null;

    return {
      id: data.id,
      startsOn: data.starts_on,
      endsOn: data.ends_on,
    };
  }

  async listTargetsForPeriod(
    userId: string,
    periodId: string,
  ): Promise<BudgetBucketTargetInput[]> {
    const { data: targets, error } = await this.client
      .from("budget_bucket_targets")
      .select("bucket_id, planned_cents")
      .eq("user_id", userId)
      .eq("period_id", periodId);

    if (error) {
      throw new Error("Failed to load budget targets.");
    }

    const bucketIds = (targets ?? []).map((row) => row.bucket_id);
    if (bucketIds.length === 0) return [];

    // Archived buckets keep their target rows as history but drop out of the
    // plan: setup archives the signup starter buckets rather than deleting
    // them, and their rows must not resurface as $0 lines.
    const { data: buckets, error: bucketError } = await this.client
      .from("budget_buckets")
      .select("id, name, bucket_type")
      .eq("user_id", userId)
      .is("archived_at", null)
      .in("id", bucketIds);

    if (bucketError) {
      throw new Error("Failed to load budget buckets.");
    }

    const bucketById = new Map(
      (buckets ?? []).map((bucket) => [bucket.id, bucket]),
    );

    return (targets ?? []).flatMap((row) => {
      const bucket = bucketById.get(row.bucket_id);
      if (!bucket) return [];
      return [
        {
          bucketId: row.bucket_id,
          name: bucket.name,
          bucketType: bucket.bucket_type,
          plannedCents: BigInt(row.planned_cents),
        },
      ];
    });
  }

  async listSpendEntriesForPeriod(
    userId: string,
    startsOn: string,
    endsOn: string,
  ): Promise<BudgetSpendEntry[]> {
    const { data, error } = await this.client
      .from("transactions")
      .select(
        "bucket_id, amount_cents, transaction_type, status, is_excluded_from_spending, occurred_at",
      )
      .eq("user_id", userId)
      .gte("occurred_at", `${startsOn}T00:00:00.000Z`)
      .lte("occurred_at", `${endsOn}T23:59:59.999Z`);

    if (error) {
      throw new Error("Failed to load period transactions.");
    }

    return (data ?? [])
      .filter((row) => row.bucket_id)
      .map((row) => ({
        bucketId: row.bucket_id as string,
        amountCents: BigInt(row.amount_cents),
        transactionType: row.transaction_type,
        status: row.status,
        isExcludedFromSpending: row.is_excluded_from_spending,
      }));
  }

  async getBucket(
    userId: string,
    bucketId: string,
  ): Promise<BudgetBucketRecord | null> {
    const { data, error } = await this.client
      .from("budget_buckets")
      .select(BUCKET_COLUMNS)
      .eq("user_id", userId)
      .eq("id", bucketId)
      .maybeSingle();

    if (error) {
      throw new Error("Failed to load budget bucket.");
    }
    if (!data) return null;
    return toBucketRecord(data);
  }

  async listBucketsFundingGoal(
    userId: string,
    goalId: string,
  ): Promise<BudgetBucketRecord[]> {
    const { data, error } = await this.client
      .from("budget_buckets")
      .select(BUCKET_COLUMNS)
      .eq("user_id", userId)
      .eq("funded_goal_id", goalId);

    if (error) {
      throw new Error("Failed to load buckets funding this goal.");
    }

    return (data ?? []).map(toBucketRecord);
  }

  async insertBuckets(
    userId: string,
    rows: BudgetBucketWrite[],
  ): Promise<BudgetBucketRecord[]> {
    if (rows.length === 0) return [];

    const { data, error } = await this.client
      .from("budget_buckets")
      .insert(
        rows.map((row) => ({
          ...(row.id ? { id: row.id } : {}),
          user_id: userId,
          name: row.name,
          bucket_type: row.bucketType,
          funded_goal_id: row.fundedGoalId,
          ...(row.defaultMonthlyTargetCents !== undefined
            ? {
                default_monthly_target_cents: toDbCents(
                  row.defaultMonthlyTargetCents,
                ),
              }
            : {}),
          ...(row.defaultCapType !== undefined
            ? { default_cap_type: row.defaultCapType }
            : {}),
        })),
      )
      .select(BUCKET_COLUMNS);

    if (error || !data) {
      throw new Error("Failed to create budget buckets.");
    }

    return data.map(toBucketRecord);
  }

  async updateBucket(
    userId: string,
    bucketId: string,
    patch: Partial<BudgetBucketWrite>,
  ): Promise<BudgetBucketRecord> {
    const update: {
      name?: string;
      bucket_type?: BucketType;
      funded_goal_id?: string | null;
      default_monthly_target_cents?: number;
      default_cap_type?: CapType;
    } = {};
    if (patch.name !== undefined) update.name = patch.name;
    if (patch.bucketType !== undefined) update.bucket_type = patch.bucketType;
    if (patch.fundedGoalId !== undefined)
      update.funded_goal_id = patch.fundedGoalId;
    if (patch.defaultMonthlyTargetCents !== undefined) {
      update.default_monthly_target_cents = toDbCents(
        patch.defaultMonthlyTargetCents,
      );
    }
    if (patch.defaultCapType !== undefined)
      update.default_cap_type = patch.defaultCapType;

    const { data, error } = await this.client
      .from("budget_buckets")
      .update(update)
      .eq("user_id", userId)
      .eq("id", bucketId)
      .select(BUCKET_COLUMNS)
      .single();

    if (error || !data) {
      throw new Error("Failed to update budget bucket.");
    }

    return toBucketRecord(data);
  }

  async insertTargets(
    userId: string,
    periodId: string,
    rows: BudgetBucketTargetWrite[],
  ): Promise<void> {
    if (rows.length === 0) return;

    const { error } = await this.client.from("budget_bucket_targets").insert(
      rows.map((row) => ({
        user_id: userId,
        period_id: periodId,
        bucket_id: row.bucketId,
        planned_cents: toDbCents(row.plannedCents),
        cap_type: row.capType,
      })),
    );

    if (error) {
      throw new Error("Failed to save budget targets.");
    }
  }

  async findActiveBucketByName(
    userId: string,
    name: string,
  ): Promise<BudgetBucketRecord | null> {
    const { data, error } = await this.client
      .from("budget_buckets")
      .select(BUCKET_COLUMNS)
      .eq("user_id", userId)
      .eq("name", name)
      .is("archived_at", null)
      .maybeSingle();

    if (error) {
      throw new Error("Failed to load budget bucket.");
    }
    if (!data) return null;
    return toBucketRecord(data);
  }

  async listActiveBuckets(userId: string): Promise<BudgetBucketRecord[]> {
    const { data, error } = await this.client
      .from("budget_buckets")
      .select(BUCKET_COLUMNS)
      .eq("user_id", userId)
      .eq("is_active", true)
      .is("archived_at", null)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (error) {
      throw new Error("Failed to load budget buckets.");
    }
    return (data ?? []).map(toBucketRecord);
  }

  async listPeriodTargetOverrides(
    userId: string,
    periodId: string,
  ): Promise<
    Array<{ bucketId: string; plannedCents: MoneyCents; capType: CapType }>
  > {
    const { data, error } = await this.client
      .from("budget_bucket_targets")
      .select("bucket_id, planned_cents, cap_type")
      .eq("user_id", userId)
      .eq("period_id", periodId);

    if (error) {
      throw new Error("Failed to load budget targets.");
    }

    return (data ?? []).map((row) => ({
      bucketId: row.bucket_id,
      plannedCents: BigInt(row.planned_cents),
      capType: row.cap_type,
    }));
  }

  async ensureMonthlyPeriod(
    userId: string,
    asOfDate: string,
  ): Promise<BudgetPeriodRecord> {
    const asOf = parseUtcDate(asOfDate);
    const year = asOf.getUTCFullYear();
    const month = asOf.getUTCMonth() + 1;
    const { data, error } = await this.client.rpc("ensure_monthly_period", {
      p_user_id: userId,
      p_year: year,
      p_month: month,
    });

    if (error || !data) {
      throw new Error("Failed to ensure budget period.");
    }

    const bounds = monthBounds(year, month);
    return {
      id: data,
      startsOn: formatUtcDate(bounds.start),
      endsOn: formatUtcDate(bounds.end),
    };
  }

  async listArchivedBuckets(userId: string): Promise<BudgetBucketRecord[]> {
    const { data, error } = await this.client
      .from("budget_buckets")
      .select(BUCKET_COLUMNS)
      .eq("user_id", userId)
      .eq("is_system", false)
      .not("archived_at", "is", null)
      .order("archived_at", { ascending: false });

    if (error) {
      throw new Error("Failed to load archived buckets.");
    }
    return (data ?? []).map(toBucketRecord);
  }

  async saveBucket(
    input: BudgetBucketSave,
    period: { year: number; month: number },
  ): Promise<string> {
    const { data, error } = await this.client.rpc("save_budget_bucket", {
      p_name: input.name,
      p_bucket_type: input.bucketType,
      p_monthly_target_cents: toDbCents(input.monthlyTargetCents),
      p_cap_type: input.capType,
      p_year: period.year,
      p_month: period.month,
      ...(input.id === null ? {} : { p_bucket_id: input.id }),
    });

    if (error || !data) {
      throw bucketWriteError(error?.code, "Failed to save budget bucket.");
    }
    return data;
  }

  async setBucketArchived(
    bucketId: string,
    archived: boolean,
  ): Promise<string | null> {
    const { data, error } = await this.client.rpc(
      "set_budget_bucket_archived",
      { p_bucket_id: bucketId, p_archived: archived },
    );

    if (error) {
      throw bucketWriteError(error.code, "Failed to update budget bucket.");
    }
    return data ?? null;
  }
}
