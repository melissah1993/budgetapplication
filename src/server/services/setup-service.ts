import {
  bucketGoalCompatibilityError,
  isDebtPurposeGoalType,
} from "@/domain/goals/bucket-goal-compatibility";
import { WIZARD_GOAL_TYPE_TO_CANONICAL } from "@/features/setup/wizard-goal-types";
import { isoDateInTimeZone } from "@/lib/dates/time-zone";
import { parseUtcDate } from "@/lib/dates/utc";
import { dollarsToCents } from "@/lib/money/serialize";
import type { GoalAmounts } from "@/types/finance";
import type { ValidatedSetupPlan } from "@/lib/validation/setup-plan";
import {
  SupabaseProfilesRepository,
  type ProfilesRepository,
} from "@/server/repositories/profiles-repository";
import {
  SupabaseSetupRepository,
  type SetupPlanOutcome,
  type SetupPlanRows,
  type SetupRepository,
} from "@/server/repositories/setup-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

/** A plan that is well-formed but breaks a product rule; safe to show as-is. */
export class SetupPlanRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SetupPlanRuleError";
  }
}

/** Lower integers rank higher; the wizard exposes three tiers. */
const PRIORITY_RANK: Record<
  ValidatedSetupPlan["goals"][number]["priority"],
  number
> = {
  high: 1,
  medium: 2,
  low: 3,
};

/**
 * Maps the validated wizard payload onto the rows the database stores.
 *
 * Ids are generated here so each bucket can carry its goal link directly;
 * nothing is paired by array position or by the order rows come back in.
 * `newId` is injectable so tests can assert on exact ids.
 */
export function buildSetupPlanRows(
  plan: ValidatedSetupPlan,
  newId: () => string = () => crypto.randomUUID(),
): SetupPlanRows {
  const bucketByClientId = new Map(
    plan.buckets.map((bucket) => [bucket.id, bucket]),
  );
  const goalIdByBucketClientId = new Map<string, string>();

  const goals = plan.goals.map((goal) => {
    const id = newId();
    const goalType = WIZARD_GOAL_TYPE_TO_CANONICAL[goal.type];
    const isDebt = isDebtPurposeGoalType(goalType);

    if (goal.fundingBucketId !== null) {
      const bucket = bucketByClientId.get(goal.fundingBucketId);
      // The schema already rejects a link to a bucket outside the plan.
      if (bucket) {
        const incompatible = bucketGoalCompatibilityError(
          bucket.type,
          goalType,
        );
        if (incompatible) {
          throw new SetupPlanRuleError(
            `“${bucket.name}” cannot fund “${goal.name}”: ${incompatible}`,
          );
        }
        goalIdByBucketClientId.set(bucket.id, id);
      }
    }

    // The wizard collects a debt goal's balance in `currentAmount` ("Current
    // balance") and has no target for it — the target is a $0 balance.
    const amounts: GoalAmounts = isDebt
      ? {
          kind: "debt",
          startingBalanceCents: dollarsToCents(goal.currentAmount),
          paidDownCents: 0n,
        }
      : {
          kind: "savings",
          targetCents: dollarsToCents(goal.targetAmount),
          fundedCents: dollarsToCents(goal.currentAmount),
        };

    return {
      id,
      name: goal.name,
      goalType,
      amounts,
      targetDate: goal.targetDate === "" ? null : goal.targetDate,
      priority: PRIORITY_RANK[goal.priority],
    };
  });

  const buckets = plan.buckets.map((bucket, index) => ({
    id: newId(),
    name: bucket.name,
    bucketType: bucket.type,
    fundedGoalId: goalIdByBucketClientId.get(bucket.id) ?? null,
    monthlyTargetCents: dollarsToCents(bucket.monthlyTarget),
    capType: bucket.limitMode,
    sortOrder: index,
  }));

  return { goals, buckets };
}

/**
 * First-run setup: resolves which month the plan starts in, then hands the
 * whole plan to the repository as a single all-or-nothing write.
 */
export class SetupService {
  constructor(
    private readonly setup: SetupRepository,
    private readonly profiles: ProfilesRepository,
  ) {}

  static withSupabaseClient(client: AppSupabaseClient): SetupService {
    return new SetupService(
      new SupabaseSetupRepository(client),
      new SupabaseProfilesRepository(client),
    );
  }

  /** `now` is passed in so the month boundary is testable. */
  async savePlan(
    userId: string,
    plan: ValidatedSetupPlan,
    now: Date,
  ): Promise<SetupPlanOutcome> {
    const rows = buildSetupPlanRows(plan);
    const { timeZone } = await this.profiles.getSettings(userId);
    const today = parseUtcDate(isoDateInTimeZone(now, timeZone));

    return this.setup.savePlan(rows, {
      year: today.getUTCFullYear(),
      month: today.getUTCMonth() + 1,
    });
  }
}
