import type {
  BucketType,
  GoalAmounts,
  GoalType,
  MoneyCents,
} from "@/types/finance";
import type { CapType } from "@/domain/budgets/resolve-effective-target";
import { toStoredGoalAmounts } from "@/domain/goals/goal-amounts";
import { toDbCents } from "@/lib/money/serialize";
import type { Json } from "@/types/database";
import type { AppSupabaseClient } from "@/server/supabase-client";

export interface SetupGoalRow {
  id: string;
  name: string;
  goalType: GoalType;
  amounts: GoalAmounts;
  targetDate: string | null;
  priority: number;
}

export interface SetupBucketRow {
  id: string;
  name: string;
  bucketType: BucketType;
  fundedGoalId: string | null;
  monthlyTargetCents: MoneyCents;
  capType: CapType;
  sortOrder: number;
}

export interface SetupPlanRows {
  goals: SetupGoalRow[];
  buckets: SetupBucketRow[];
}

export type SetupPlanOutcome = "saved" | "already_onboarded";

export interface SetupRepository {
  /**
   * Writes the whole first-run plan in one transaction, or nothing. The owner
   * is the authenticated session — there is no user id to pass.
   */
  savePlan(
    plan: SetupPlanRows,
    period: { year: number; month: number },
  ): Promise<SetupPlanOutcome>;
}

export interface OnboardingCommitOutcome {
  status: SetupPlanOutcome;
  /** Rows written, and rows the ledger already held. Zero when not saved. */
  inserted: number;
  skipped: number;
}

export interface OnboardingRepository {
  /**
   * The plan and the import in one transaction (complete_statement_onboarding):
   * both are saved, or neither is. `batch` null saves the plan alone (D1).
   */
  completeStatementOnboarding(
    plan: SetupPlanRows,
    batch: Json | null,
    period: { year: number; month: number },
  ): Promise<OnboardingCommitOutcome>;
}

/** The plan as `save_setup_plan` and `complete_statement_onboarding` read it. */
export function serializeSetupPlan(plan: SetupPlanRows): Json {
  return {
    goals: plan.goals.map((goal) => {
      const stored = toStoredGoalAmounts(goal.amounts);
      return {
        id: goal.id,
        name: goal.name,
        goal_type: goal.goalType,
        target_cents: toDbCents(stored.targetCents),
        current_cents: toDbCents(stored.currentCents),
        target_date: goal.targetDate,
        priority: goal.priority,
      };
    }),
    buckets: plan.buckets.map((bucket) => ({
      id: bucket.id,
      name: bucket.name,
      bucket_type: bucket.bucketType,
      funded_goal_id: bucket.fundedGoalId,
      monthly_target_cents: toDbCents(bucket.monthlyTargetCents),
      cap_type: bucket.capType,
      sort_order: bucket.sortOrder,
    })),
  };
}

export class SupabaseSetupRepository
  implements SetupRepository, OnboardingRepository
{
  constructor(private readonly client: AppSupabaseClient) {}

  async savePlan(
    plan: SetupPlanRows,
    period: { year: number; month: number },
  ): Promise<SetupPlanOutcome> {
    const { data, error } = await this.client.rpc("save_setup_plan", {
      p_plan: serializeSetupPlan(plan),
      p_year: period.year,
      p_month: period.month,
    });

    if (error || (data !== "saved" && data !== "already_onboarded")) {
      throw new Error("Failed to save setup plan.");
    }

    return data;
  }

  async completeStatementOnboarding(
    plan: SetupPlanRows,
    batch: Json | null,
    period: { year: number; month: number },
  ): Promise<OnboardingCommitOutcome> {
    const { data, error } = await this.client.rpc(
      "complete_statement_onboarding",
      {
        p_plan: serializeSetupPlan(plan),
        p_batch: batch,
        p_year: period.year,
        p_month: period.month,
      },
    );
    const result = data as {
      status?: string;
      import?: { inserted?: number; skipped?: number } | null;
    } | null;
    if (
      error ||
      !result ||
      (result.status !== "saved" && result.status !== "already_onboarded")
    ) {
      throw new Error("Failed to complete onboarding.");
    }
    return {
      status: result.status,
      inserted: result.import?.inserted ?? 0,
      skipped: result.import?.skipped ?? 0,
    };
  }
}
