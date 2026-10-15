import { describe, expect, it } from "vitest";
import {
  accountFormFieldErrors,
  accountFormSchema,
} from "@/lib/validation/account";

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111";

function form(overrides: Record<string, unknown> = {}) {
  return {
    id: null,
    name: "Everyday checking",
    accountType: "checking",
    role: "spending",
    institutionName: "",
    lastFour: "",
    balance: "1250",
    ...overrides,
  };
}

function errorsFor(overrides: Record<string, unknown>) {
  const parsed = accountFormSchema.safeParse(form(overrides));
  return parsed.success ? null : accountFormFieldErrors(parsed.error);
}

describe("accountFormSchema", () => {
  it("turns the typed balance into cents and blanks into null", () => {
    expect(
      accountFormSchema.parse(
        form({ name: "  Everyday checking ", balance: "1,250.50" }),
      ),
    ).toEqual({
      id: null,
      name: "Everyday checking",
      accountType: "checking",
      role: "spending",
      institutionName: null,
      lastFour: null,
      balance: 125_050n,
    });
  });

  it("accepts an overdrawn balance with a minus sign", () => {
    expect(accountFormSchema.parse(form({ balance: "-40.25" })).balance).toBe(
      -4_025n,
    );
  });

  it("keeps the institution and the last four digits", () => {
    expect(
      accountFormSchema.parse(
        form({ institutionName: " Example Bank ", lastFour: "1234" }),
      ),
    ).toMatchObject({ institutionName: "Example Bank", lastFour: "1234" });
  });

  it.each(["12345678", "123", "12a4", "****1234", "1234 5678"])(
    "refuses %j as an account identifier: only four digits are accepted",
    (lastFour) => {
      expect(errorsFor({ lastFour })).toEqual({
        lastFour: "Enter only the last four digits.",
      });
    },
  );

  it("requires a balance when creating an account", () => {
    expect(errorsFor({ balance: "" })).toEqual({
      balance: "Enter the current balance. Use 0 if it is empty.",
    });
  });

  it("allows no balance on an edit, meaning unchanged", () => {
    expect(
      accountFormSchema.parse(form({ id: ACCOUNT_ID, balance: "" })).balance,
    ).toBeNull();
  });

  it.each(["12.345", "abc", "1e3", "--5"])(
    "rejects the balance %j without coercing it",
    (balance) => {
      expect(errorsFor({ balance })).toEqual({
        balance: "Enter a balance such as 1250 or -40.25.",
      });
    },
  );

  it("rejects a role that does not fit the type", () => {
    expect(errorsFor({ accountType: "credit_card", role: "spending" })).toEqual(
      {
        role: "That role doesn't fit this type of account.",
      },
    );
    expect(errorsFor({ accountType: "credit_card", role: "debt" })).toBeNull();
  });

  it("rejects an unknown type or role", () => {
    expect(errorsFor({ accountType: "crypto" })).toHaveProperty("accountType");
    expect(errorsFor({ role: "vacation" })).toHaveProperty("role");
  });

  it("rejects a blank name", () => {
    expect(errorsFor({ name: " " })).toEqual({ name: "Enter a name." });
  });
});
