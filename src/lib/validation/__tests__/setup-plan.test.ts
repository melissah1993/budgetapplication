import { describe, expect, it } from "vitest";
import {
  SETUP_MAX_BUCKETS,
  SETUP_MAX_DOLLARS,
  setupFieldErrors,
  setupPlanSchema,
} from "@/lib/validation/setup-plan";

/** Synthetic plan; amounts are illustrative only. */
function validPlan() {
  return {
    buckets: [
      {
        id: "b1",
        name: "Groceries",
        monthlyTarget: 650,
        type: "essential",
        limitMode: "soft",
      },
      {
        id: "b2",
        name: "Travel",
        monthlyTarget: 200,
        type: "savings",
        limitMode: "none",
      },
    ],
    goals: [
      {
        id: "g1",
        name: "Trip",
        type: "travel",
        targetAmount: 2000,
        currentAmount: 0,
        targetDate: "2027-06-01",
        priority: "medium",
        fundingBucketId: "b2",
      },
    ],
  };
}

/** The single field error a payload produces, or null when it is valid. */
function firstError(
  payload: unknown,
): { path: string; message: string } | null {
  const parsed = setupPlanSchema.safeParse(payload);
  if (parsed.success) return null;
  return setupFieldErrors(parsed.error, payload)[0] ?? null;
}

function withBucket(patch: Record<string, unknown>) {
  const plan = validPlan();
  plan.buckets[0] = { ...plan.buckets[0]!, ...patch } as never;
  return plan;
}

function withGoal(patch: Record<string, unknown>) {
  const plan = validPlan();
  plan.goals[0] = { ...plan.goals[0]!, ...patch } as never;
  return plan;
}

describe("setupPlanSchema", () => {
  it("accepts a well-formed plan and trims names", () => {
    const plan = withBucket({ name: "  Groceries  " });
    const parsed = setupPlanSchema.parse(plan);
    expect(parsed.buckets[0]?.name).toBe("Groceries");
  });

  it("accepts an empty target date as 'no target date'", () => {
    expect(firstError(withGoal({ targetDate: "" }))).toBeNull();
  });

  it("accepts a zero amount as a real choice", () => {
    expect(firstError(withBucket({ monthlyTarget: 0 }))).toBeNull();
  });

  it.each([
    ["a negative amount", { monthlyTarget: -1 }, "monthlyTarget"],
    ["NaN", { monthlyTarget: Number.NaN }, "monthlyTarget"],
    ["Infinity", { monthlyTarget: Number.POSITIVE_INFINITY }, "monthlyTarget"],
    ["a numeric string", { monthlyTarget: "650" }, "monthlyTarget"],
    ["a null amount", { monthlyTarget: null }, "monthlyTarget"],
    ["fractions of a cent", { monthlyTarget: 12.345 }, "monthlyTarget"],
    [
      "an amount over the ceiling",
      { monthlyTarget: SETUP_MAX_DOLLARS + 1 },
      "monthlyTarget",
    ],
    ["a blank name", { name: "   " }, "name"],
    ["an overlong name", { name: "x".repeat(121) }, "name"],
    ["an unknown bucket type", { type: "goal" }, "type"],
    ["an unknown limit mode", { limitMode: "strict" }, "limitMode"],
  ])("rejects a bucket with %s", (_label, patch, field) => {
    const error = firstError(withBucket(patch));
    expect(error?.path).toBe(`buckets.0.${field}`);
  });

  it.each([
    ["a negative target", { targetAmount: -5 }, "targetAmount"],
    ["a non-numeric current amount", { currentAmount: "0" }, "currentAmount"],
    ["a malformed date", { targetDate: "06/01/2027" }, "targetDate"],
    ["an impossible date", { targetDate: "2027-02-31" }, "targetDate"],
    ["an unknown goal type", { type: "yacht" }, "type"],
    ["an unknown priority", { priority: "urgent" }, "priority"],
    [
      "a funding bucket outside the plan",
      { fundingBucketId: "missing" },
      "fundingBucketId",
    ],
  ])("rejects a goal with %s", (_label, patch, field) => {
    const error = firstError(withGoal(patch));
    expect(error?.path).toBe(`goals.0.${field}`);
  });

  it("rejects two buckets with the same name", () => {
    const plan = validPlan();
    plan.buckets[1] = { ...plan.buckets[1]!, name: "Groceries" };
    expect(firstError(plan)?.path).toBe("buckets.1.name");
  });

  it("rejects one bucket funding two goals", () => {
    const plan = validPlan();
    plan.goals.push({ ...plan.goals[0]!, id: "g2", name: "Second trip" });
    expect(firstError(plan)?.path).toBe("goals.1.fundingBucketId");
  });

  it("rejects more buckets than the plan allows", () => {
    const plan = validPlan();
    plan.buckets = Array.from({ length: SETUP_MAX_BUCKETS + 1 }, (_, i) => ({
      id: `b${i}`,
      name: `Bucket ${i}`,
      monthlyTarget: 1,
      type: "essential",
      limitMode: "none",
    }));
    plan.goals = [];
    expect(firstError(plan)?.path).toBe("buckets");
  });

  it("rejects a payload that is not a plan at all", () => {
    expect(firstError(null)).not.toBeNull();
    expect(firstError({ buckets: "nope", goals: [] })?.path).toBe("buckets");
  });
});

describe("setupFieldErrors", () => {
  it("names the entry so the user can find it", () => {
    const error = firstError(withBucket({ monthlyTarget: -1 }));
    expect(error?.message).toBe(
      "Bucket “Groceries”: monthly target must be zero or more.",
    );
  });

  it("falls back to the position when the entry has no name", () => {
    const error = firstError(withBucket({ name: "" }));
    expect(error?.message).toBe("Bucket 1: name is required.");
  });
});
