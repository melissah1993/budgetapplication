"use server";

import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import {
  BucketGoalFundingError,
  BudgetsService,
} from "@/server/services/budgets-service";
import type { AppSupabaseClient } from "@/server/supabase-client";
import type { Database } from "@/types/database";

type GoalTypeDb = Database["public"]["Enums"]["goal_type"];

/** Serializable bucket sent from the setup wizard (money in whole dollars). */
export interface SetupBucketInput {
  id: string;
  name: string;
  monthlyTarget: number;
  type: "essential" | "discretionary" | "savings" | "debt";
  limitMode: "none" | "soft" | "hard";
}

/** Serializable goal sent from the setup wizard (money in whole dollars). */
export interface SetupGoalInput {
  id: string;
  name: string;
  type:
    | "emergency_fund"
    | "debt_payoff"
    | "savings"
    | "future_purchase"
    | "travel"
    | "home_project"
    | "retirement"
    | "custom";
  targetAmount: number;
  currentAmount: number;
  targetDate: string;
  priority: "high" | "medium" | "low";
  fundingBucketId: string | null;
}

export interface SetupPlanInput {
  buckets: SetupBucketInput[];
  goals: SetupGoalInput[];
}

export type SaveSetupResult =
  { ok: true; alreadyOnboarded?: boolean } | { ok: false; error: string };

/** Wizard goal types map onto the DB goal_type enum. */
const GOAL_TYPE_MAP: Record<SetupGoalInput["type"], GoalTypeDb> = {
  emergency_fund: "emergency_fund",
  debt_payoff: "debt_payoff",
  savings: "sinking_fund",
  future_purchase: "future_purchase",
  travel: "travel",
  home_project: "home_maintenance",
  retirement: "retirement",
  custom: "custom",
};

/** Lower integers rank higher; the wizard exposes three tiers. */
const PRIORITY_MAP: Record<SetupGoalInput["priority"], number> = {
  high: 1,
  medium: 2,
  low: 3,
};

function toCents(dollars: number): number {
  const safe = Number.isFinite(dollars) ? dollars : 0;
  return Math.max(0, Math.round(safe * 100));
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Persists the first-run "flight plan" (budget buckets + monthly targets and
 * financial goals) for the signed-in user. Idempotent: if the user already has
 * budget buckets we treat them as onboarded and make no changes.
 */
export async function saveSetupPlan(
  plan: SetupPlanInput,
): Promise<SaveSetupResult> {
  const user = await getUser();
  if (!user) {
    return { ok: false, error: "You must be signed in to save your plan." };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;

  // Idempotency guard — a trigger seeds default buckets on signup, so "has
  // buckets" can't signal completion. Use the explicit onboarding flag instead.
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("onboarded_at")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    return { ok: false, error: "Could not verify your existing setup." };
  }
  if (profile?.onboarded_at) {
    return { ok: true, alreadyOnboarded: true };
  }

  // Replace the trigger-seeded starter buckets with the user's chosen plan.
  // Targets cascade on delete; a brand-new account has no transactions yet.
  const { error: clearError } = await supabase
    .from("budget_buckets")
    .delete()
    .eq("user_id", user.id);

  if (clearError) {
    return { ok: false, error: "Could not reset your starter buckets." };
  }

  // Resolve (or create) the current monthly budget period.
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const startsOn = `${year}-${pad(month)}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const endsOn = `${year}-${pad(month)}-${pad(lastDay)}`;

  let periodId: string;
  const { data: period, error: periodFindError } = await supabase
    .from("budget_periods")
    .select("id")
    .eq("user_id", user.id)
    .eq("period_type", "monthly")
    .eq("year", year)
    .eq("month", month)
    .maybeSingle();

  if (periodFindError) {
    return { ok: false, error: "Could not load your budget period." };
  }

  if (period) {
    periodId = period.id;
  } else {
    const { data: created, error: periodError } = await supabase
      .from("budget_periods")
      .insert({
        user_id: user.id,
        period_type: "monthly",
        year,
        month,
        starts_on: startsOn,
        ends_on: endsOn,
      })
      .select("id")
      .single();

    if (periodError || !created) {
      return { ok: false, error: "Could not create your budget period." };
    }
    periodId = created.id;
  }

  // Insert financial goals first so buckets can set funded_goal_id.
  const goalRows = plan.goals.map((g) => {
    const isDebt = g.type === "debt_payoff";
    const targetCents = isDebt
      ? toCents(g.currentAmount)
      : toCents(g.targetAmount);
    const currentCents = isDebt ? 0 : toCents(g.currentAmount);

    return {
      user_id: user.id,
      name: g.name.trim() || "Untitled goal",
      goal_type: GOAL_TYPE_MAP[g.type] ?? "custom",
      target_cents: targetCents,
      current_cents: currentCents,
      is_emergency: g.type === "emergency_fund",
      target_date: g.targetDate ? g.targetDate : null,
      priority: PRIORITY_MAP[g.priority] ?? 2,
      status: "active" as const,
    };
  });

  const goalDbIdByClientId = new Map<string, string>();
  if (goalRows.length > 0) {
    const { data: insertedGoals, error: goalError } = await supabase
      .from("goals")
      .insert(goalRows)
      .select("id");

    if (goalError || !insertedGoals) {
      return { ok: false, error: "Could not save your goals." };
    }

    for (let i = 0; i < insertedGoals.length; i += 1) {
      const clientId = plan.goals[i]?.id;
      const dbId = insertedGoals[i]?.id;
      if (clientId && dbId) goalDbIdByClientId.set(clientId, dbId);
    }
  }

  const claimedBuckets = new Set<string>();
  for (const goal of plan.goals) {
    if (!goal.fundingBucketId) continue;
    if (claimedBuckets.has(goal.fundingBucketId)) {
      return { ok: false, error: "A bucket can fund at most one goal." };
    }
    claimedBuckets.add(goal.fundingBucketId);
  }

  const fundedGoalIdByBucketClientId = new Map<string, string>();
  for (const goal of plan.goals) {
    if (!goal.fundingBucketId) continue;
    const goalDbId = goalDbIdByClientId.get(goal.id);
    if (goalDbId) {
      fundedGoalIdByBucketClientId.set(goal.fundingBucketId, goalDbId);
    }
  }

  const budgetsService = BudgetsService.withSupabaseClient(supabase);

  if (plan.buckets.length > 0) {
    try {
      const insertedBuckets = await budgetsService.createBuckets(
        user.id,
        plan.buckets.map((b) => ({
          name: b.name.trim() || "Untitled bucket",
          bucketType: b.type,
          fundedGoalId: fundedGoalIdByBucketClientId.get(b.id) ?? null,
        })),
      );

      await budgetsService.createTargets(
        user.id,
        periodId,
        insertedBuckets.map((row, i) => ({
          bucketId: row.id,
          plannedCents: toCents(plan.buckets[i]?.monthlyTarget ?? 0),
          capType: plan.buckets[i]?.limitMode ?? "none",
        })),
      );
    } catch (error) {
      const insertedGoalIds = [...goalDbIdByClientId.values()];
      if (insertedGoalIds.length > 0) {
        await supabase
          .from("goals")
          .delete()
          .eq("user_id", user.id)
          .in("id", insertedGoalIds);
      }
      if (error instanceof BucketGoalFundingError) {
        return { ok: false, error: error.message };
      }
      return { ok: false, error: "Could not create your budget buckets." };
    }
  }

  // Mark onboarding complete so the flow isn't shown again.
  const { error: onboardError } = await supabase
    .from("profiles")
    .update({ onboarded_at: new Date().toISOString() })
    .eq("id", user.id);

  if (onboardError) {
    return { ok: false, error: "Could not finalize your setup." };
  }

  revalidatePath("/dashboard");
  return { ok: true };
}
