import { describe, expect, it } from "vitest";
import { goalFormFieldErrors, goalFormSchema } from "@/lib/validation/goal";

const GOAL_ID = "11111111-1111-4111-8111-111111111111";
const BUCKET_ID = "33333333-3333-4333-8333-333333333333";

function form(overrides: Record<string, unknown> = {}) {
  return {
    id: null,
    name: "Trip",
    goalType: "travel",
    goalAmount: "2000",
    progressAmount: "0",
    targetDate: "",
    priority: "medium",
    fundingBucketId: null,
    ...overrides,
  };
}

function errorsFor(overrides: Record<string, unknown>) {
  const parsed = goalFormSchema.safeParse(form(overrides));
  return parsed.success ? null : goalFormFieldErrors(parsed.error);
}

describe("goalFormSchema", () => {
  it("turns typed amounts into integer cents and an empty date into null", () => {
    expect(
      goalFormSchema.parse(
        form({
          name: "  Trip ",
          goalAmount: "2,000.50",
          progressAmount: "$300",
        }),
      ),
    ).toEqual({
      id: null,
      name: "Trip",
      goalType: "travel",
      goalAmount: 200_050n,
      progressAmount: 30_000n,
      targetDate: null,
      priority: "medium",
      fundingBucketId: null,
      linkedDebtId: null,
    });
  });

  it("accepts an edit with a date and a funding bucket", () => {
    const parsed = goalFormSchema.parse(
      form({
        id: GOAL_ID,
        targetDate: "2027-06-01",
        fundingBucketId: BUCKET_ID,
      }),
    );
    expect(parsed).toMatchObject({
      id: GOAL_ID,
      targetDate: "2027-06-01",
      fundingBucketId: BUCKET_ID,
    });
  });

  it("accepts zero amounts as real choices", () => {
    expect(errorsFor({ goalAmount: "0", progressAmount: "0" })).toBeNull();
  });

  it.each([
    ["goalAmount", ""],
    ["goalAmount", "-5"],
    ["goalAmount", "12.345"],
    ["progressAmount", "lots"],
    ["progressAmount", "1e3"],
  ])("rejects %s of %j without coercing it", (field, value) => {
    expect(errorsFor({ [field]: value })).toEqual({
      [field]: "Enter an amount such as 2000 or 2000.50.",
    });
  });

  it("rejects an amount over the ceiling", () => {
    expect(errorsFor({ goalAmount: "100000000.01" })).toEqual({
      goalAmount: "That amount is larger than Mission Control supports.",
    });
  });

  it.each([["06/01/2027"], ["2027-02-31"], ["2027-13-01"], ["tomorrow"]])(
    "rejects the target date %j",
    (targetDate) => {
      expect(errorsFor({ targetDate })).toHaveProperty("targetDate");
    },
  );

  it("rejects a blank or overlong name", () => {
    expect(errorsFor({ name: "  " })).toEqual({ name: "Enter a name." });
    expect(errorsFor({ name: "x".repeat(121) })).toEqual({
      name: "Use 120 characters or fewer.",
    });
  });

  it("rejects an unknown type, priority, or bucket id", () => {
    expect(errorsFor({ goalType: "yacht" })).toEqual({
      goalType: "Choose a goal type.",
    });
    expect(errorsFor({ priority: "urgent" })).toEqual({
      priority: "Choose a priority.",
    });
    expect(errorsFor({ fundingBucketId: "not-a-uuid" })).toEqual({
      fundingBucketId: "Choose a bucket from the list.",
    });
  });

  it("reports every invalid field at once", () => {
    expect(
      Object.keys(
        errorsFor({ name: "", goalAmount: "x", priority: "?" }) ?? {},
      ),
    ).toEqual(["name", "goalAmount", "priority"]);
  });
});
