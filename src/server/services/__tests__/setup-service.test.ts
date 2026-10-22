import { describe, expect, it } from "vitest";
import {
  setupPlanSchema,
  type ValidatedSetupPlan,
} from "@/lib/validation/setup-plan";
import {
  SetupPlanRuleError,
  SetupService,
  buildSetupPlanRows,
} from "@/server/services/setup-service";
import type {
  ProfileSettings,
  ProfilesRepository,
} from "@/server/repositories/profiles-repository";
import type {
  SetupPlanOutcome,
  SetupPlanRows,
  SetupRepository,
} from "@/server/repositories/setup-repository";

const USER = "11111111-1111-1111-1111-111111111111";

/** Synthetic plan; amounts are illustrative only. */
function plan(overrides: Partial<ValidatedSetupPlan> = {}): ValidatedSetupPlan {
  return setupPlanSchema.parse({
    buckets: [
      {
        id: "client-housing",
        name: "Housing",
        monthlyTarget: 1200,
        type: "essential",
        limitMode: "hard",
      },
      {
        id: "client-travel",
        name: "Travel",
        monthlyTarget: 80.5,
        type: "savings",
        limitMode: "none",
      },
      {
        id: "client-debt",
        name: "Debt Payments",
        monthlyTarget: 250,
        type: "debt",
        limitMode: "none",
      },
    ],
    goals: [
      {
        id: "client-trip",
        name: "Trip",
        type: "travel",
        targetAmount: 2000,
        currentAmount: 300,
        targetDate: "2027-06-01",
        priority: "medium",
        fundingBucketId: "client-travel",
      },
      {
        id: "client-card",
        name: "Pay Off Card",
        type: "debt_payoff",
        targetAmount: 0,
        currentAmount: 3400,
        targetDate: "",
        priority: "high",
        fundingBucketId: "client-debt",
      },
    ],
    ...overrides,
  });
}

function sequentialIds(): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `id-${next}`;
  };
}

class RecordingSetupRepository implements SetupRepository {
  calls: Array<{
    rows: SetupPlanRows;
    period: { year: number; month: number };
  }> = [];

  constructor(private readonly outcome: SetupPlanOutcome = "saved") {}

  async savePlan(
    rows: SetupPlanRows,
    period: { year: number; month: number },
  ): Promise<SetupPlanOutcome> {
    this.calls.push({ rows, period });
    return this.outcome;
  }
}

class FixedProfilesRepository implements ProfilesRepository {
  constructor(private readonly timeZone: string) {}
  async getRequiredCashBufferCents(): Promise<bigint> {
    return 0n;
  }
  async setRequiredCashBufferCents(): Promise<void> {
    throw new Error("unused");
  }
  async getSettings(): Promise<ProfileSettings> {
    return { timeZone: this.timeZone, onboardedAt: null };
  }
}

describe("buildSetupPlanRows", () => {
  it("keeps each bucket's monthly amount on that bucket's own row", () => {
    const rows = buildSetupPlanRows(plan(), sequentialIds());

    const byName = new Map(rows.buckets.map((row) => [row.name, row]));
    expect(byName.get("Housing")).toMatchObject({
      bucketType: "essential",
      monthlyTargetCents: 120_000n,
      capType: "hard",
      sortOrder: 0,
    });
    expect(byName.get("Travel")).toMatchObject({
      monthlyTargetCents: 8_050n,
      capType: "none",
      sortOrder: 1,
    });
  });

  it("links a funding bucket to its goal by generated id", () => {
    const rows = buildSetupPlanRows(plan(), sequentialIds());

    const trip = rows.goals.find((goal) => goal.name === "Trip");
    const card = rows.goals.find((goal) => goal.name === "Pay Off Card");
    const byName = new Map(rows.buckets.map((row) => [row.name, row]));

    expect(byName.get("Travel")?.fundedGoalId).toBe(trip?.id);
    expect(byName.get("Debt Payments")?.fundedGoalId).toBe(card?.id);
    expect(byName.get("Housing")?.fundedGoalId).toBeNull();
  });

  it("stores a savings goal's target and funded amount as entered", () => {
    const rows = buildSetupPlanRows(plan(), sequentialIds());

    expect(rows.goals.find((goal) => goal.name === "Trip")).toMatchObject({
      goalType: "travel",
      amounts: {
        kind: "savings",
        targetCents: 200_000n,
        fundedCents: 30_000n,
      },
      targetDate: "2027-06-01",
      priority: 2,
    });
  });

  it("stores a debt goal's balance as the amount to eliminate", () => {
    const rows = buildSetupPlanRows(plan(), sequentialIds());

    expect(
      rows.goals.find((goal) => goal.name === "Pay Off Card"),
    ).toMatchObject({
      goalType: "debt_payoff",
      amounts: {
        kind: "debt",
        startingBalanceCents: 340_000n,
        paidDownCents: 0n,
      },
      targetDate: null,
      priority: 1,
    });
  });

  it("rejects a savings goal funded by a debt bucket, naming both", () => {
    const base = plan();
    const mismatched = plan({
      goals: [{ ...base.goals[0]!, fundingBucketId: "client-debt" }],
    });

    expect(() => buildSetupPlanRows(mismatched)).toThrow(SetupPlanRuleError);
    expect(() => buildSetupPlanRows(mismatched)).toThrow(/Debt Payments/);
    expect(() => buildSetupPlanRows(mismatched)).toThrow(/Trip/);
  });

  it("rejects a goal funded by an essential bucket", () => {
    const base = plan();
    const mismatched = plan({
      goals: [{ ...base.goals[0]!, fundingBucketId: "client-housing" }],
    });

    expect(() => buildSetupPlanRows(mismatched)).toThrow(SetupPlanRuleError);
  });
});

describe("SetupService.savePlan", () => {
  it("hands the whole plan to the repository in a single call", async () => {
    const setup = new RecordingSetupRepository();
    const service = new SetupService(
      setup,
      new FixedProfilesRepository("America/New_York"),
    );

    const outcome = await service.savePlan(
      USER,
      plan(),
      new Date("2026-10-13T15:00:00.000Z"),
    );

    expect(outcome).toBe("saved");
    expect(setup.calls).toHaveLength(1);
    expect(setup.calls[0]?.rows.buckets).toHaveLength(3);
    expect(setup.calls[0]?.rows.goals).toHaveLength(2);
    expect(setup.calls[0]?.period).toEqual({ year: 2026, month: 10 });
  });

  it("opens the plan in the user's current month, not the UTC month", async () => {
    const setup = new RecordingSetupRepository();
    const service = new SetupService(
      setup,
      new FixedProfilesRepository("America/Los_Angeles"),
    );

    // 02:00 UTC on Nov 1 is still the evening of Oct 31 in Los Angeles.
    await service.savePlan(USER, plan(), new Date("2026-11-01T02:00:00.000Z"));

    expect(setup.calls[0]?.period).toEqual({ year: 2026, month: 10 });
  });

  it("rolls the year when the user's month is January", async () => {
    const setup = new RecordingSetupRepository();
    const service = new SetupService(
      setup,
      new FixedProfilesRepository("Pacific/Auckland"),
    );

    // 12:00 UTC on Dec 31 is already Jan 1 in Auckland.
    await service.savePlan(USER, plan(), new Date("2026-12-31T12:00:00.000Z"));

    expect(setup.calls[0]?.period).toEqual({ year: 2027, month: 1 });
  });

  it("reports an already-onboarded user without treating it as an error", async () => {
    const service = new SetupService(
      new RecordingSetupRepository("already_onboarded"),
      new FixedProfilesRepository("UTC"),
    );

    await expect(
      service.savePlan(USER, plan(), new Date("2026-10-13T15:00:00.000Z")),
    ).resolves.toBe("already_onboarded");
  });

  it("writes nothing when the plan breaks a funding rule", async () => {
    const setup = new RecordingSetupRepository();
    const service = new SetupService(setup, new FixedProfilesRepository("UTC"));
    const base = plan();
    const mismatched = plan({
      goals: [{ ...base.goals[0]!, fundingBucketId: "client-housing" }],
    });

    await expect(
      service.savePlan(USER, mismatched, new Date("2026-10-13T15:00:00.000Z")),
    ).rejects.toBeInstanceOf(SetupPlanRuleError);
    expect(setup.calls).toHaveLength(0);
  });
});
