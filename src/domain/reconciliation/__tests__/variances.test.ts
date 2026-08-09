import { describe, expect, it } from "vitest";
import {
  buildReconciliationVariance,
  summarizeUnexplained,
} from "@/domain/reconciliation/variances";

describe("buildReconciliationVariance", () => {
  it("flags unexplained variances above threshold", () => {
    const variance = buildReconciliationVariance({
      kind: "paycheck",
      expectedCents: 200_000n,
      actualCents: 195_000n,
      thresholdCents: 1_000n,
      references: { paycheckId: "p1" },
    });

    expect(variance.varianceCents).toBe(-5_000n);
    expect(variance.unexplained).toBe(true);
    expect(summarizeUnexplained([variance]).count).toBe(1);
  });
});
