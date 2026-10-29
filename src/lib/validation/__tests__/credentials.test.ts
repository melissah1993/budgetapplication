import { describe, expect, it } from "vitest";
import {
  signInSchema,
  signUpErrorMessage,
  signUpSchema,
} from "@/lib/validation/credentials";

const EMAIL = "person@example.test";
const PASSWORD = "synthetic-password-1";

function signUpMessage(input: unknown): string {
  const result = signUpSchema.safeParse(input);
  expect(result.success).toBe(false);
  return result.success ? "" : signUpErrorMessage(result.error);
}

describe("signInSchema", () => {
  it("accepts an email and a password", () => {
    expect(
      signInSchema.safeParse({ email: ` ${EMAIL} `, password: PASSWORD }).data,
    ).toEqual({ email: EMAIL, password: PASSWORD });
  });

  it("refuses missing or non-text fields", () => {
    expect(signInSchema.safeParse({ email: EMAIL }).success).toBe(false);
    expect(
      signInSchema.safeParse({ email: EMAIL, password: { length: 9 } }).success,
    ).toBe(false);
    expect(
      signInSchema.safeParse({ email: "", password: PASSWORD }).success,
    ).toBe(false);
  });
});

describe("signUpSchema", () => {
  it("accepts a password of at least 8 characters", () => {
    expect(
      signUpSchema.safeParse({ email: EMAIL, password: PASSWORD }).success,
    ).toBe(true);
  });

  it("refuses a short password with the form's own wording", () => {
    const message = signUpMessage({ email: EMAIL, password: "short12" });
    expect(message).toBe("Choose a stronger password: at least 8 characters.");
    expect(message).not.toContain("short12");
  });

  it("refuses a password longer than 72 bytes", () => {
    expect(signUpMessage({ email: EMAIL, password: "é".repeat(40) })).toBe(
      "Choose a password of at most 72 characters.",
    );
  });

  it("asks for the minimum when the password is missing", () => {
    expect(signUpMessage({ email: EMAIL, password: null })).toBe(
      "Choose a stronger password: at least 8 characters.",
    );
  });

  it("refuses an invalid email without repeating it", () => {
    const message = signUpMessage({
      email: "not-an-email",
      password: PASSWORD,
    });
    expect(message).toBe("Enter a valid email address.");
  });
});
