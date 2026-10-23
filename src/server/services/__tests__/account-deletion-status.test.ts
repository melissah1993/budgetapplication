import { describe, expect, it } from "vitest";
import { accountDeletionError } from "@/server/services/account-deletion-status";

describe("accountDeletionError", () => {
  it("names a wrong password and a locked window", () => {
    expect(accountDeletionError("password_mismatch")).toBe(
      "That password does not match.",
    );
    expect(accountDeletionError("too_many_attempts")).toBe(
      "Too many attempts. Try again in 15 minutes.",
    );
  });

  it("says nothing was removed for anything else", () => {
    expect(accountDeletionError(null)).toBe(
      "Could not delete the account. Nothing was removed.",
    );
    expect(accountDeletionError("unexpected")).toBe(
      "Could not delete the account. Nothing was removed.",
    );
  });
});
