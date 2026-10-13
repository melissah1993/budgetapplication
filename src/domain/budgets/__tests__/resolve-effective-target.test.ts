import { describe, expect, it } from "vitest";
import { resolveEffectiveTarget } from "@/domain/budgets/resolve-effective-target";

const bucketDefault = {
  defaultMonthlyTargetCents: 50_000n,
  defaultCapType: "soft" as const,
};

describe("resolveEffectiveTarget", () => {
  it("uses the bucket default when no period row exists", () => {
    expect(resolveEffectiveTarget(null, bucketDefault)).toEqual({
      plannedCents: 50_000n,
      capType: "soft",
    });
  });

  it("uses the period row when one exists, including a non-zero amount", () => {
    expect(
      resolveEffectiveTarget(
        { plannedCents: 12_000n, capType: "hard" },
        bucketDefault,
      ),
    ).toEqual({
      plannedCents: 12_000n,
      capType: "hard",
    });
  });

  it("treats an explicit planned_cents of 0 as a real choice, not a missing row", () => {
    expect(
      resolveEffectiveTarget(
        { plannedCents: 0n, capType: "none" },
        bucketDefault,
      ),
    ).toEqual({
      plannedCents: 0n,
      capType: "none",
    });
  });
});
