import { describe, expect, it } from "vitest";
import { resolveCommittedGoalContributions } from "@/domain/goals/resolve-goal-commitments";
import type { SafeToSpendObligation } from "@/types/finance";

const FUNDING_BUCKET = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

const periodTarget: SafeToSpendObligation = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  label: "Savings → Emergency Fund",
  amountCents: 20_000n,
  sourceBucketId: FUNDING_BUCKET,
};

function sum(obligations: SafeToSpendObligation[]): bigint {
  return obligations.reduce((total, item) => total + item.amountCents, 0n);
}

describe("resolveCommittedGoalContributions", () => {
  it("reserves the full period target when the funding bucket has nothing scheduled", () => {
    const result = resolveCommittedGoalContributions({
      recurringFundingTargets: [periodTarget],
      scheduledBucketAllocations: [],
      oneOffGoalAllocations: [],
    });

    expect(result).toHaveLength(1);
    expect(sum(result)).toBe(20_000n);
  });

  it("drops the period target when the funding bucket has a scheduled allocation in the horizon", () => {
    // $200/month bucket paid $100 per biweekly paycheck: only the $100 dated
    // allocation is committed before the next paycheck, not the full $200.
    const result = resolveCommittedGoalContributions({
      recurringFundingTargets: [periodTarget],
      scheduledBucketAllocations: [
        {
          id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
          label: "Savings bucket",
          amountCents: 10_000n,
          sourceBucketId: FUNDING_BUCKET,
        },
      ],
      oneOffGoalAllocations: [],
    });

    expect(result).toHaveLength(0);
  });

  it("keeps period targets for other buckets that have nothing scheduled", () => {
    const otherTarget: SafeToSpendObligation = {
      id: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee",
      label: "Travel → Wedding",
      amountCents: 5_000n,
      sourceBucketId: "cccccccc-cccc-cccc-cccc-cccccccccccc",
    };

    const result = resolveCommittedGoalContributions({
      recurringFundingTargets: [periodTarget, otherTarget],
      scheduledBucketAllocations: [
        {
          id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
          label: "Savings bucket",
          amountCents: 10_000n,
          sourceBucketId: FUNDING_BUCKET,
        },
      ],
      oneOffGoalAllocations: [],
    });

    expect(result.map((item) => item.id)).toEqual([otherTarget.id]);
  });

  it("always includes one-off goal allocations alongside recurring funding", () => {
    const oneOff: SafeToSpendObligation = {
      id: "ffffffff-ffff-ffff-ffff-ffffffffffff",
      label: "Bonus to Emergency Fund",
      amountCents: 5_000n,
    };

    const result = resolveCommittedGoalContributions({
      recurringFundingTargets: [periodTarget],
      scheduledBucketAllocations: [],
      oneOffGoalAllocations: [oneOff],
    });

    expect(result).toHaveLength(2);
    expect(sum(result)).toBe(25_000n);
  });

  it("keeps a one-off contribution even when its goal's bucket is scheduled", () => {
    const oneOff: SafeToSpendObligation = {
      id: "ffffffff-ffff-ffff-ffff-ffffffffffff",
      label: "Bonus to Emergency Fund",
      amountCents: 5_000n,
    };

    const result = resolveCommittedGoalContributions({
      recurringFundingTargets: [periodTarget],
      scheduledBucketAllocations: [
        {
          id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
          label: "Savings bucket",
          amountCents: 10_000n,
          sourceBucketId: FUNDING_BUCKET,
        },
      ],
      oneOffGoalAllocations: [oneOff],
    });

    expect(result.map((item) => item.id)).toEqual([oneOff.id]);
  });

  it("reserves a recurring target that carries no source bucket", () => {
    const result = resolveCommittedGoalContributions({
      recurringFundingTargets: [{ ...periodTarget, sourceBucketId: undefined }],
      scheduledBucketAllocations: [
        {
          id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
          label: "Savings bucket",
          amountCents: 10_000n,
          sourceBucketId: FUNDING_BUCKET,
        },
      ],
      oneOffGoalAllocations: [],
    });

    expect(sum(result)).toBe(20_000n);
  });
});
