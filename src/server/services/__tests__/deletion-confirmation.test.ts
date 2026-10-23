import { describe, expect, it } from "vitest";
import {
  DELETION_CONFIRMATION,
  isSafeMailbox,
} from "@/server/services/deletion-confirmation";

describe("deletion confirmation", () => {
  it("names the record and leaves out financial content", () => {
    expect(DELETION_CONFIRMATION.subject).toBe("Your account has been deleted");
    expect(DELETION_CONFIRMATION.text).toContain("hash of the account id");
    expect(DELETION_CONFIRMATION.text).not.toMatch(/\$|\d/);
  });

  it("rejects an address that could break the envelope", () => {
    expect(isSafeMailbox("person@example.test")).toBe(true);
    expect(isSafeMailbox("person@example.test\r\nBCC:other@example.test")).toBe(
      false,
    );
    expect(isSafeMailbox("not an email")).toBe(false);
  });
});
