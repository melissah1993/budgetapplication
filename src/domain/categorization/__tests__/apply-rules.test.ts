import { describe, expect, it } from "vitest";
import { applyCategorizationRules } from "@/domain/categorization/apply-rules";

describe("applyCategorizationRules", () => {
  it("applies highest-priority matching rule", () => {
    const suggestion = applyCategorizationRules("STARBUCKS STORE 123", [
      {
        id: "low",
        matchType: "contains",
        matchPattern: "STARBUCKS",
        priority: 1,
        transactionType: "purchase",
        bucketId: "dining",
        merchantId: null,
        isActive: true,
      },
      {
        id: "high",
        matchType: "contains",
        matchPattern: "STARBUCKS",
        priority: 10,
        transactionType: "purchase",
        bucketId: "coffee",
        merchantId: "m1",
        isActive: true,
      },
    ]);

    expect(suggestion.matchedRuleId).toBe("high");
    expect(suggestion.bucketId).toBe("coffee");
    expect(suggestion.merchantId).toBe("m1");
  });
});
