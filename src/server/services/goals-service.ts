import {
  bucketGoalCompatibilityError,
  isDebtPurposeGoalType,
} from "@/domain/goals/bucket-goal-compatibility";
import { aprInForce } from "@/domain/debt/record";
import { projectLinkedDebtPayoff } from "@/domain/goals/debt-goal-payoff";
import { projectNonDebtGoalTrajectory } from "@/domain/goals/goal-trajectory";
import { calculateRequiredMonthlyAllocation } from "@/domain/goals/required-monthly-allocation";
import type { GoalPriority, ValidatedGoalForm } from "@/lib/validation/goal";
import type {
  GoalAmounts,
  GoalForecast,
  GoalRecord,
  GoalStatus,
  GoalSummary,
} from "@/types/finance";
import {
  SupabaseBudgetsRepository,
  type BudgetsRepository,
} from "@/server/repositories/budgets-repository";
import type { DebtRecord } from "@/server/repositories/debts-repository";
import { SupabaseDebtsRepository } from "@/server/repositories/debts-repository";
import {
  FundingBucketTakenError,
  GoalNotFoundError,
  SupabaseGoalsRepository,
  type GoalFundingTarget,
  type GoalsRepository,
} from "@/server/repositories/goals-repository";
import { BucketGoalFundingError } from "@/server/services/budgets-service";
import type { AppSupabaseClient } from "@/server/supabase-client";

/** A goal edit that is well-formed but not allowed; safe to show as-is. */
export class GoalRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoalRuleError";
  }
}

export interface GoalStatusResult {
  /** The bucket that stopped funding the goal, if completing or archiving released one. */
  releasedBucketId: string | null;
}

/** Lower integers rank higher; the product exposes three tiers. */
const PRIORITY_RANK: Record<GoalPriority, number> = {
  high: 1,
  medium: 2,
  low: 3,
};

interface GoalDebtSource {
  listDebts(userId: string): Promise<DebtRecord[]>;
}

export class GoalsService {
  constructor(
    private readonly goals: GoalsRepository,
    private readonly budgets: BudgetsRepository,
    private readonly debts?: GoalDebtSource,
  ) {}

  /**
   * `goals` may be passed in so a caller rendering this alongside
   * SafeToSpendService shares one repository and its request-scoped cache.
   */
  static withSupabaseClient(
    client: AppSupabaseClient,
    goals?: GoalsRepository,
  ): GoalsService {
    return new GoalsService(
      goals ?? new SupabaseGoalsRepository(client),
      new SupabaseBudgetsRepository(client),
      new SupabaseDebtsRepository(client),
    );
  }

  /** Active goals with their funding and forecast, highest priority first. */
  async listActive(userId: string, asOfDate: string): Promise<GoalSummary[]> {
    const [goals, fundingTargets, debts] = await Promise.all([
      this.goals.listActiveGoals(userId),
      this.goals.listFundingTargetsForActivePeriod(userId, asOfDate),
      this.loadDebts(userId),
    ]);
    return goals.map((goal) =>
      summarize(goal, fundingTargets, asOfDate, debts),
    );
  }

  /** Every goal in every status, for the Goals tab. */
  async listAll(userId: string, asOfDate: string): Promise<GoalSummary[]> {
    const [goals, fundingTargets, debts] = await Promise.all([
      this.goals.listGoals(userId),
      this.goals.listFundingTargetsForActivePeriod(userId, asOfDate),
      this.loadDebts(userId),
    ]);
    return goals.map((goal) =>
      summarize(goal, fundingTargets, asOfDate, debts),
    );
  }

  private loadDebts(userId: string): Promise<DebtRecord[]> {
    return this.debts ? this.debts.listDebts(userId) : Promise.resolve([]);
  }

  /**
   * Creates a goal or edits one, and sets which bucket funds it, in a single
   * save. Editing a goal never changes a bucket's amount: the bucket's monthly
   * amount is what funds the goal, and only the link is set here.
   *
   * The link is validated here because a UI filter is not enforcement
   * (rules.md Savings and goals #10): the bucket must be in the plan, of a
   * type that can fund this goal, and not already funding a different goal.
   */
  async saveGoal(userId: string, input: ValidatedGoalForm): Promise<string> {
    const kind = isDebtPurposeGoalType(input.goalType) ? "debt" : "savings";

    if (input.id !== null) {
      const existing = await this.goals.getGoal(userId, input.id);
      if (
        !existing ||
        (existing.status !== "active" && existing.status !== "paused")
      ) {
        throw new GoalNotFoundError();
      }
      // The two stored amounts mean different things for each kind, so a
      // change of kind would silently reinterpret them.
      if (existing.amounts.kind !== kind) {
        throw new GoalRuleError(
          "A savings goal cannot be changed into a debt goal, or the reverse. Create a new goal instead.",
        );
      }
    }

    let linkedDebtId: string | null = null;
    if (kind === "debt" && input.linkedDebtId !== null) {
      const debts = await this.loadDebts(userId);
      if (!debts.some((debt) => debt.id === input.linkedDebtId)) {
        throw new GoalRuleError("Choose one of your debts.");
      }
      linkedDebtId = input.linkedDebtId;
    }

    if (input.fundingBucketId !== null) {
      const bucket = await this.budgets.getBucket(
        userId,
        input.fundingBucketId,
      );
      if (!bucket || bucket.archivedAt !== null) {
        throw new BucketGoalFundingError(
          "That bucket is no longer in your plan. Choose another.",
        );
      }
      const incompatible = bucketGoalCompatibilityError(
        bucket.bucketType,
        input.goalType,
      );
      if (incompatible) {
        throw new BucketGoalFundingError(
          `"${bucket.name}" cannot fund "${input.name}". ${incompatible}`,
        );
      }
      if (bucket.fundedGoalId !== null && bucket.fundedGoalId !== input.id) {
        const other = await this.goals.getGoal(userId, bucket.fundedGoalId);
        throw new BucketGoalFundingError(
          `"${bucket.name}" already funds "${other?.name ?? "another goal"}". A bucket funds one goal at a time.`,
        );
      }
    }

    const amounts: GoalAmounts =
      kind === "debt"
        ? {
            kind: "debt",
            startingBalanceCents: input.goalAmount,
            paidDownCents: input.progressAmount,
          }
        : {
            kind: "savings",
            targetCents: input.goalAmount,
            fundedCents: input.progressAmount,
          };

    try {
      return await this.goals.saveGoal({
        id: input.id,
        name: input.name,
        goalType: input.goalType,
        amounts,
        targetDate: input.targetDate,
        priority: PRIORITY_RANK[input.priority],
        fundingBucketId: input.fundingBucketId,
        linkedDebtId,
      });
    } catch (error) {
      // Another save can claim the bucket between the check and the write.
      if (error instanceof FundingBucketTakenError) {
        throw new BucketGoalFundingError(
          "That bucket was just linked to another goal. Choose another.",
        );
      }
      throw error;
    }
  }

  /**
   * Pauses, resumes, completes, archives, or reactivates a goal. Completing
   * or archiving releases its funding bucket, which stays in the plan
   * unassigned; pausing keeps the link, because the money is still budgeted.
   */
  async setStatus(
    userId: string,
    goalId: string,
    status: GoalStatus,
  ): Promise<GoalStatusResult> {
    const existing = await this.goals.getGoal(userId, goalId);
    if (!existing) {
      throw new GoalNotFoundError();
    }
    const releasedBucketId = await this.goals.setGoalStatus(goalId, status);
    return { releasedBucketId };
  }
}

function summarize(
  goal: GoalRecord,
  fundingTargets: GoalFundingTarget[],
  asOfDate: string,
  debts: DebtRecord[],
): GoalSummary {
  const funding = fundingTargets.filter(
    (target) => target.fundedGoalId === goal.id,
  );
  const linked = goal.linkedDebtId
    ? (debts.find((debt) => debt.id === goal.linkedDebtId) ?? null)
    : null;
  return {
    ...goal,
    fundingBuckets: funding.map((target) => ({
      bucketId: target.bucketId,
      bucketName: target.bucketName,
      bucketType: target.bucketType,
      recurringCommittedCents: target.plannedCents,
    })),
    linkedDebt: linked
      ? { name: linked.name, balanceCents: linked.balanceCents }
      : null,
    forecast: forecastFor(goal, funding, asOfDate, linked),
    requiredMonthly: requiredMonthlyFor(goal, asOfDate),
  };
}

/**
 * The monthly amount a savings goal needs to reach its target date. Shown
 * beside the bucket's actual amount, so a moved target date reads as a change
 * in what is needed — never as a change to the bucket. Debt goals get none for
 * the same reason they get no forecast; closed goals need nothing.
 */
function requiredMonthlyFor(goal: GoalRecord, asOfDate: string) {
  if (goal.amounts.kind === "debt") return null;
  if (goal.status === "completed" || goal.status === "cancelled") return null;
  return calculateRequiredMonthlyAllocation({
    targetCents: goal.amounts.targetCents,
    currentCents: goal.amounts.fundedCents,
    asOfDate,
    targetDate: goal.targetDate ?? null,
  });
}

/**
 * Decides whether a goal gets a projection at all, before any is computed.
 * The order matters: each reason reads differently to the user, and the most
 * fundamental one wins.
 */
function forecastFor(
  goal: GoalRecord,
  funding: GoalFundingTarget[],
  asOfDate: string,
  linked: DebtRecord | null,
): GoalForecast {
  if (goal.status === "completed" || goal.status === "cancelled") {
    return { status: "unavailable", reason: "not_active" };
  }
  // A paused goal's bucket keeps its amount, but the goal is not on track.
  if (goal.status === "paused") {
    return { status: "unavailable", reason: "paused" };
  }
  // A debt goal reads the linked debt. Without that link there is no
  // balance or rate to project from (rules.md Savings and goals #14).
  if (goal.amounts.kind === "debt") {
    if (!linked) {
      return { status: "unavailable", reason: "debt_requires_rate_history" };
    }
    if (funding.length === 0) {
      return { status: "unavailable", reason: "no_funding_source" };
    }
    const monthlyPaymentCents = funding.reduce(
      (sum, target) => sum + target.plannedCents,
      0n,
    );
    return {
      status: "available",
      trajectory: projectLinkedDebtPayoff({
        balanceCents: linked.balanceCents,
        aprBasisPoints: aprInForce(
          linked.rates,
          linked.storedAprBasisPoints,
          asOfDate,
        ),
        monthlyPaymentCents,
        asOfDate,
        targetDate: goal.targetDate,
      }),
    };
  }
  // Archived buckets are not funding targets, so a goal whose bucket was
  // archived lands here rather than keeping its last-known projection.
  if (funding.length === 0) {
    return { status: "unavailable", reason: "no_funding_source" };
  }

  return {
    status: "available",
    trajectory: projectNonDebtGoalTrajectory({
      targetCents: goal.amounts.targetCents,
      currentCents: goal.amounts.fundedCents,
      recurringCommittedCents: funding.reduce(
        (sum, target) => sum + target.plannedCents,
        0n,
      ),
      asOfDate,
      targetDate: goal.targetDate,
    }),
  };
}
