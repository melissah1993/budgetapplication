import { describe, expect, it } from "vitest";
import { newResetGrantToken, resetGrantHash } from "@/lib/auth/reset-grant";

describe("reset grant", () => {
  it("hashes the cookie and does not return the cookie", () => {
    const token = newResetGrantToken();
    const hash = resetGrantHash(token);

    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toBe(token);
    expect(resetGrantHash(token)).toBe(hash);
  });

  it("rejects a value this app did not issue", () => {
    expect(resetGrantHash(undefined)).toBeNull();
    expect(resetGrantHash("short")).toBeNull();
    expect(resetGrantHash(`${"ab".repeat(32)}zz`)).toBeNull();
  });
});
