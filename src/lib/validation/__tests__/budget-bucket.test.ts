import { describe, expect, it } from "vitest";
import {
  bucketFormFieldErrors,
  bucketFormSchema,
} from "@/lib/validation/budget-bucket";

const BUCKET_ID = "33333333-3333-3333-3333-333333333333";

function form(overrides: Record<string, unknown> = {}) {
  return {
    id: null,
    name: "Groceries",
    bucketType: "essential",
    monthlyTarget: "650",
    capType: "soft",
    ...overrides,
  };
}

function errorsFor(overrides: Record<string, unknown>) {
  const parsed = bucketFormSchema.safeParse(form(overrides));
  return parsed.success ? null : bucketFormFieldErrors(parsed.error);
}

describe("bucketFormSchema", () => {
  it("turns the typed amount into integer cents and trims the name", () => {
    expect(
      bucketFormSchema.parse(
        form({ name: "  Groceries ", monthlyTarget: "1,250.5" }),
      ),
    ).toEqual({
      id: null,
      name: "Groceries",
      bucketType: "essential",
      monthlyTarget: 125_050n,
      capType: "soft",
    });
  });

  it("accepts an id for an edit and zero as a real amount", () => {
    const parsed = bucketFormSchema.parse(
      form({ id: BUCKET_ID, monthlyTarget: "0" }),
    );
    expect(parsed.id).toBe(BUCKET_ID);
    expect(parsed.monthlyTarget).toBe(0n);
  });

  it.each([
    ["an empty amount", ""],
    ["a negative amount", "-5"],
    ["fractions of a cent", "12.345"],
    ["words", "a lot"],
    ["scientific notation", "1e3"],
  ])("rejects %s without coercing it", (_label, monthlyTarget) => {
    expect(errorsFor({ monthlyTarget })).toEqual({
      monthlyTarget: "Enter an amount such as 650 or 650.50.",
    });
  });

  it("rejects an amount over the ceiling", () => {
    expect(errorsFor({ monthlyTarget: "100000000.01" })).toEqual({
      monthlyTarget: "That amount is larger than Mission Control supports.",
    });
  });

  it("rejects an amount that is not text", () => {
    expect(errorsFor({ monthlyTarget: 650 })).toHaveProperty("monthlyTarget");
  });

  it("rejects a blank or overlong name", () => {
    expect(errorsFor({ name: "   " })).toEqual({ name: "Enter a name." });
    expect(errorsFor({ name: "x".repeat(121) })).toEqual({
      name: "Use 120 characters or fewer.",
    });
  });

  it("rejects an unknown type, limit, or id", () => {
    expect(errorsFor({ bucketType: "luxury" })).toEqual({
      bucketType: "Choose a bucket type.",
    });
    expect(errorsFor({ capType: "strict" })).toEqual({
      capType: "Choose a limit.",
    });
    expect(bucketFormSchema.safeParse(form({ id: "not-a-uuid" })).success).toBe(
      false,
    );
  });

  it("reports every invalid field at once", () => {
    expect(errorsFor({ name: "", monthlyTarget: "x" })).toEqual({
      name: "Enter a name.",
      monthlyTarget: "Enter an amount such as 650 or 650.50.",
    });
  });
});
