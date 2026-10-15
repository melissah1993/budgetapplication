import { describe, expect, it } from "vitest";
import { z } from "@/lib/validation/zod";
import { accountFormSchema } from "@/lib/validation/account";
import { setupFieldErrors, setupPlanSchema } from "@/lib/validation/setup-plan";

// A synthetic value that must never come back in a message.
const SECRET = "PRIVATE-VALUE-4417";

function messages(schema: z.ZodTypeAny, input: unknown): string[] {
  const result = schema.safeParse(input);
  expect(result.success).toBe(false);
  return result.success ? [] : result.error.issues.map((i) => i.message);
}

describe("value-free validation messages", () => {
  it.each<[string, z.ZodTypeAny, unknown]>([
    ["enum", z.enum(["a", "b"]), SECRET],
    ["literal", z.literal("a"), SECRET],
    ["union", z.union([z.literal("a"), z.number()]), SECRET],
    ["wrong type", z.number(), SECRET],
    ["string format", z.string().uuid(), SECRET],
    ["string length", z.string().max(3), SECRET],
    ["unknown keys", z.object({}).strict(), { [SECRET]: 1 }],
    ["date", z.date(), new Date("not a date")],
  ])("%s never repeats the input", (_label, schema, input) => {
    for (const message of messages(schema, input)) {
      expect(message).not.toContain(SECRET);
      expect(message).not.toMatch(/received/i);
    }
  });

  it("describes what was expected using the schema's own bounds", () => {
    expect(messages(z.string().max(3), "abcd")).toEqual([
      "must be at most 3 characters",
    ]);
    expect(messages(z.array(z.number()).min(2), [1])).toEqual([
      "must have at least 2 entries",
    ]);
    expect(messages(z.number(), undefined)).toEqual(["is required"]);
    expect(messages(z.enum(["a"]), "b")).toEqual([
      "is not one of the allowed values",
    ]);
  });

  it("keeps messages written on the schema", () => {
    expect(messages(z.string().min(1, "is required"), "")).toEqual([
      "is required",
    ]);
  });

  it("applies to the app's schemas", () => {
    const account = accountFormSchema.safeParse({
      id: null,
      name: "Checking",
      accountType: SECRET,
      role: "spending",
      institutionName: "",
      lastFour: "",
      balance: "10",
    });
    expect(account.success).toBe(false);
    // Messages only: a raw issue keeps `received`, so issues themselves are
    // never logged or returned.
    expect(account.error?.issues.map((i) => i.message).join(" ")).not.toContain(
      SECRET,
    );

    const plan = {
      buckets: [
        {
          id: "b1",
          name: "Food",
          monthlyTarget: 1,
          type: SECRET,
          limitMode: "none",
        },
      ],
      goals: [],
    };
    const parsed = setupPlanSchema.safeParse(plan);
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const shown = setupFieldErrors(parsed.error, plan).map((e) => e.message);
      expect(shown).toEqual([
        "Bucket “Food”: type is not one of the allowed values.",
      ]);
    }
  });
});
