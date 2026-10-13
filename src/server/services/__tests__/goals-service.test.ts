import { describe, expect, it } from "vitest";
import { resolveEffectiveTarget } from "@/domain/budgets/resolve-effective-target";
import { GoalsService } from "@/server/services/goals-service";
import type {
  GoalFundingTarget,
  GoalsRepository,
} from "@/server/repositories/goals-repository";
import type { GoalRecord, SafeToSpendObligation } from "@/types/finance";

const SAVINGS_GOAL: GoalRecord = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  name: "Emergency Fund",
  goalType: "emergency_fund",
  amounts: { kind: "savings", targetCents: 100_000n, fundedCents: 20_000n },
  status: "active",
  priority: 1,
  targetDate: "2027-01-01",
};

const DEBT_GOAL: GoalRecord = {
  id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  name: "Pay off card",
  goalType: "debt_payoff",
  amounts: {
    kind: "debt",
    startingBalanceCents: 340_000n,
    paidDownCents: 50_000n,
  },
  status: "active",
  priority: 1,
  targetDate: "2026-12-01",
};

class FakeGoalsRepository implements GoalsRepository {
  constructor(
    private readonly goals: GoalRecord[],
    private readonly funding: GoalFundingTarget[],
  ) {}

  async listActiveGoals(): Promise<GoalRecord[]> {
    return this.goals;
  }
  async getGoal(_userId: string, goalId: string): Promise<GoalRecord | null> {
    return this.goals.find((goal) => goal.id === goalId) ?? null;
  }
  async listFundingTargetsForActivePeriod(): Promise<GoalFundingTarget[]> {
    return this.funding;
  }
  async listRecurringFundingCommitments(): Promise<SafeToSpendObligation[]> {
    return [];
  }
}

describe("GoalsService", () => {
  it("attaches a linear trajectory for non-debt goals funded by a bucket", async () => {
    const service = new GoalsService(
      new FakeGoalsRepository(
        [SAVINGS_GOAL],
        [
          {
            bucketId: "cccccccc-cccc-cccc-cccc-cccccccccccc",
            bucketName: "Savings",
            bucketType: "savings",
            fundedGoalId: SAVINGS_GOAL.id,
            targetId: "dddddddd-dddd-dddd-dddd-dddddddddddd",
            plannedCents: 20_000n,
          },
        ],
      ),
    );

    const [goal] = await service.listActive("user-1", "2026-08-22");
    expect(goal?.fundingBuckets).toHaveLength(1);
    expect(goal?.trajectory?.status).toBe("on_track");
    expect(goal?.trajectory?.projectedCompletionDate).toBe("2026-12-22");
  });

  it("exposes the funding link and funded amount for debt-payoff goals with no forecast", async () => {
    const service = new GoalsService(
      new FakeGoalsRepository(
        [DEBT_GOAL],
        [
          {
            bucketId: "cccccccc-cccc-cccc-cccc-cccccccccccc",
            bucketName: "Debt Payoff",
            bucketType: "debt",
            fundedGoalId: DEBT_GOAL.id,
            targetId: "dddddddd-dddd-dddd-dddd-dddddddddddd",
            plannedCents: 40_000n,
          },
        ],
      ),
    );

    const [goal] = await service.listActive("user-1", "2026-08-22");
    expect(goal?.fundingBuckets[0]?.bucketName).toBe("Debt Payoff");
    expect(goal?.amounts).toEqual({
      kind: "debt",
      startingBalanceCents: 340_000n,
      paidDownCents: 50_000n,
    });
    expect(goal?.trajectory).toBeNull();
  });

  it("stays on track when the funding bucket has a default but no period target row", async () => {
    const effective = resolveEffectiveTarget(null, {
      defaultMonthlyTargetCents: 20_000n,
      defaultCapType: "none",
    });
    const service = new GoalsService(
      new FakeGoalsRepository(
        [SAVINGS_GOAL],
        [
          {
            bucketId: "cccccccc-cccc-cccc-cccc-cccccccccccc",
            bucketName: "Savings",
            bucketType: "savings",
            fundedGoalId: SAVINGS_GOAL.id,
            targetId: "cccccccc-cccc-cccc-cccc-cccccccccccc",
            plannedCents: effective.plannedCents,
          },
        ],
      ),
    );

    const [goal] = await service.listActive("user-1", "2026-09-01");
    expect(goal?.trajectory?.status).toBe("on_track");
    expect(goal?.trajectory?.recurringCommittedCents).toBe(20_000n);
  });
});
