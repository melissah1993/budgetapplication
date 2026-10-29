import { describe, expect, it } from "vitest";
import { seedTarget } from "../seed-target";

// Made-up project refs; neither is a real project.
const STAGING = "abcdefghijklmnopqrst";
const OTHER = "zyxwvutsrqponmlkjihg";

describe("seedTarget", () => {
  it("allows local Supabase", () => {
    expect(seedTarget("http://127.0.0.1:54321", undefined)).toEqual({
      ok: true,
      kind: "local",
    });
    expect(seedTarget("http://localhost:54321", "")).toEqual({
      ok: true,
      kind: "local",
    });
  });

  it("allows only the hosted project named as staging", () => {
    expect(seedTarget(`https://${STAGING}.supabase.co`, STAGING)).toEqual({
      ok: true,
      kind: "staging",
    });
    expect(seedTarget(`https://${OTHER}.supabase.co`, STAGING).ok).toBe(false);
  });

  it("refuses any hosted project when no staging project is named", () => {
    const result = seedTarget(`https://${STAGING}.supabase.co`, undefined);
    expect(result.ok).toBe(false);
    expect(seedTarget(`https://${STAGING}.supabase.co`, "  ").ok).toBe(false);
    if (!result.ok) expect(result.reason).not.toContain(STAGING);
  });

  it("refuses a look-alike host and an unreadable URL", () => {
    expect(
      seedTarget(`https://${STAGING}.supabase.co.example.test`, STAGING).ok,
    ).toBe(false);
    expect(seedTarget("not a url", STAGING).ok).toBe(false);
  });
});
