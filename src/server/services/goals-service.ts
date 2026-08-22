import { isDebtPurposeGoalType } from "@/domain/goals/bucket-goal-compatibility";
import { projectNonDebtGoalTrajectory } from "@/domain/goals/goal-trajectory";
import type { GoalSummary, SafeToSpendObligation } from "@/types/finance";
import {
  SupabaseGoalsRepository,
  type CommittedGoalContributions,
  type GoalsRepository,
} from "@/server/repositories/goals-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

export class GoalsService {
  constructor(private readonly goals: GoalsRepository) {}

  static withSupabaseClient(client: AppSupabaseClient): GoalsService {
    return new GoalsService(new SupabaseGoalsRepository(client));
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
        trajectory: isDebtPurposeGoalType(goal.goalType)
          ? null
          : projectNonDebtGoalTrajectory({
              targetCents: goal.targetCents,
              currentCents: goal.currentCents,
              recurringCommittedCents,
              asOfDate,
              targetDate: goal.targetDate,
            }),
      };
    });
  }

  listCommittedInHorizon(
    userId: string,
    asOfDate: string,
  ): Promise<CommittedGoalContributions> {
    return this.goals.listCommittedContributions(userId, asOfDate);
  }

  listCommittedObligations(
    userId: string,
    asOfDate: string,
  ): Promise<SafeToSpendObligation[]> {
    return this.listCommittedInHorizon(userId, asOfDate).then(
      (bundle) => bundle.obligations,
    );
  }
}
