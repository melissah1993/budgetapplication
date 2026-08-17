"use server";

import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import type { AppSupabaseClient } from "@/server/supabase-client";
import type { Database } from "@/types/database";
import { bucketFundedGoalLinkSchema } from "@/lib/validation/finance";

type BucketType = Database["public"]["Enums"]["bucket_type"];
type CapType = Database["public"]["Enums"]["cap_type"];
type GoalTypeDb = Database["public"]["Enums"]["goal_type"];

/** Serializable bucket sent from the setup wizard (money in whole dollars). */
export interface SetupBucketInput {
  /** Client-side id used to link goals to their funding bucket. */
  key: string;
  name: string;
  monthlyTarget: number;
  purpose: "spending" | "savings" | "debt";
  /** Only meaningful for spending buckets. */
  spendingType: "essential" | "discretionary";
  limitMode: "none" | "soft" | "hard";
}

/** Serializable goal sent from the setup wizard (money in whole dollars). */
export interface SetupGoalInput {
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
  /** Debt payoff only: annual percentage rate (e.g. 9 = 9%). */
  apr: number;
  /** Debt payoff only: minimum monthly payment in whole dollars. */
  minimumPayment: number;
  /** Client key of the bucket that funds this goal, or null. */
  fundFromKey: string | null;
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

/**
 * The wizard models a bucket's purpose (spending / savings / debt) plus a
 * spending sub-type, but the DB `bucket_type` enum is flat. Collapse the two
 * back into the single enum the schema expects.
 */
function toDbBucketType(bucket: SetupBucketInput): BucketType {
  if (bucket.purpose === "savings") return "savings";
  if (bucket.purpose === "debt") return "debt";
  return bucket.spendingType === "discretionary"
    ? "discretionary"
    : "essential";
}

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

  try {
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

    // Insert budget buckets, preserving order so we can zip targets back on.
    // Bucket names are unique per user (budget_buckets_user_id_name_key), so
    // de-dupe collisions here — otherwise two same-named picks abort the whole
    // save with an opaque constraint error.
    const usedNames = new Set<string>();
    const bucketRows = plan.buckets.map((b) => {
      const base = b.name.trim() || "Untitled bucket";
      let name = base;
      let suffix = 2;
      while (usedNames.has(name.toLowerCase())) {
        name = `${base} ${suffix}`;
        suffix += 1;
      }
      usedNames.add(name.toLowerCase());
      return {
        user_id: user.id,
        name,
        bucket_type: toDbBucketType(b),
      };
    });

    // Maps the wizard's client key for each bucket to its persisted row id, so
    // goals can later link back to the bucket that funds them.
    const bucketIdByKey = new Map<string, string>();

    if (bucketRows.length > 0) {
      const { data: insertedBuckets, error: bucketError } = await supabase
        .from("budget_buckets")
        .insert(bucketRows)
        .select("id");

      if (bucketError || !insertedBuckets) {
        return { ok: false, error: "Could not create your budget buckets." };
      }

      insertedBuckets.forEach((row, i) => {
        const key = plan.buckets[i]?.key;
        if (key) bucketIdByKey.set(key, row.id);
      });

      const targetRows = insertedBuckets.map((row, i) => ({
        user_id: user.id,
        period_id: periodId,
        bucket_id: row.id,
        planned_cents: toCents(plan.buckets[i]?.monthlyTarget ?? 0),
        cap_type: (plan.buckets[i]?.limitMode ?? "none") as CapType,
      }));

      const { error: targetError } = await supabase
        .from("budget_bucket_targets")
        .insert(targetRows);

      if (targetError) {
        return { ok: false, error: "Could not save your budget targets." };
      }
    }

    // Insert financial goals. Debt payoff goals track the balance as the target
    // and store the minimum monthly payment as the required contribution.
    const goalRows = plan.goals.map((g) => {
      const isDebt = g.type === "debt_payoff";
      const targetCents = isDebt
        ? toCents(g.currentAmount)
        : toCents(g.targetAmount);
      const currentCents = isDebt ? 0 : toCents(g.currentAmount);
      const minimumCents =
        isDebt && g.minimumPayment > 0 ? toCents(g.minimumPayment) : null;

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
        required_minimum_contribution_cents: minimumCents,
      };
    });

    if (goalRows.length > 0) {
      const { data: insertedGoals, error: goalError } = await supabase
        .from("goals")
        .insert(goalRows)
        .select("id");
      if (goalError || !insertedGoals) {
        return { ok: false, error: "Could not save your goals." };
      }

      // Link each funding bucket to the goal it pays into. A bucket funds at
      // most one goal, so the last goal referencing a bucket wins.
      const goalIdForBucket = new Map<string, string>();
      for (let i = 0; i < insertedGoals.length; i += 1) {
        const row = insertedGoals[i]!;
        const goal = plan.goals[i];
        const fundKey = goal?.fundFromKey;
        if (!fundKey) continue;
        const bucketId = bucketIdByKey.get(fundKey);
        const bucket = plan.buckets.find((item) => item.key === fundKey);
        if (!bucketId || !bucket || !goal) continue;

        const compatibility = bucketFundedGoalLinkSchema.safeParse({
          bucketType: toDbBucketType(bucket),
          goalType: GOAL_TYPE_MAP[goal.type] ?? "custom",
          fundedGoalId: row.id,
        });
        if (!compatibility.success) {
          return {
            ok: false,
            error:
              compatibility.error.issues[0]?.message ??
              "This bucket type cannot fund this goal type.",
          };
        }
        goalIdForBucket.set(bucketId, row.id);
      }

      for (const [bucketId, goalId] of goalIdForBucket) {
        const { error: linkError } = await supabase
          .from("budget_buckets")
          .update({ funded_goal_id: goalId })
          .eq("id", bucketId)
          .eq("user_id", user.id);
        if (linkError) {
          return { ok: false, error: "Could not link your funding buckets." };
        }
      }
    }

    // Mark onboarding complete so the flow isn't shown again. Upsert keeps the
    // flag durable even if the profile row wasn't pre-seeded for this user.
    const { error: onboardError } = await supabase
      .from("profiles")
      .upsert(
        { id: user.id, onboarded_at: new Date().toISOString() },
        { onConflict: "id" },
      );

    if (onboardError) {
      return { ok: false, error: "Could not finalize your setup." };
    }

    revalidatePath("/dashboard");
    return { ok: true };
  } catch (err) {
    // supabase-js normally returns errors rather than throwing, so reaching
    // here means something unexpected (network drop, serialization, cookie
    // write) rejected. Log the true cause and fail gracefully instead of
    // surfacing an opaque unhandled rejection to the wizard.
    console.error("[v0] saveSetupPlan unexpected failure", err);
    return {
      ok: false,
      error:
        "We couldn't reach the server to save your plan. Check your connection and try again.",
    };
  }
}
