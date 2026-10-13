import { projectNonDebtGoalTrajectory } from "@/domain/goals/goal-trajectory";
import type { GoalSummary } from "@/types/finance";
import {
  SupabaseGoalsRepository,
  type GoalsRepository,
} from "@/server/repositories/goals-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

export class GoalsService {
  constructor(private readonly goals: GoalsRepository) {}

  static withSupabaseClient(
    client: AppSupabaseClient,
    goals?: GoalsRepository,
  ): GoalsService {
    return new GoalsService(goals ?? new SupabaseGoalsRepository(client));
  }

  async listActive(userId: string, asOfDate: string): Promise<GoalSummary[]> {
    const [goals, fundingTargets] = await Promise.all([
      this.goals.listActiveGoals(userId),
      this.goals.listFundingTargetsForActivePeriod(userId, asOfDate),
    ]);

    return goals.map((goal) => {
      const funding = fundingTargets.filter(
        (target) => target.fundedGoalId === goal.id,
      );
      const recurringCommittedCents = funding.reduce(
        (sum, target) => sum + target.plannedCents,
        0n,
      );
      const fundingBuckets = funding.map((target) => ({
        bucketId: target.bucketId,
        bucketName: target.bucketName,
        bucketType: target.bucketType,
        recurringCommittedCents: target.plannedCents,
      }));

      return {
        ...goal,
        fundingBuckets,
        // Debt goals get no projection: an honest one needs interest, and
        // therefore rate history (rules.md Savings and goals #14).
        trajectory:
          goal.amounts.kind === "debt"
            ? null
            : projectNonDebtGoalTrajectory({
                targetCents: goal.amounts.targetCents,
                currentCents: goal.amounts.fundedCents,
                recurringCommittedCents,
                asOfDate,
                targetDate: goal.targetDate,
              }),
      };
    });
  }
}
