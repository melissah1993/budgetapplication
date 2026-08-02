import { describe, expect, it } from "vitest";
import { calculateSafeToSpend } from "@/lib/money/safe-to-spend";

describe("calculateSafeToSpend", () => {
  it("excludes emergency savings and committed bills from safe-to-spend", () => {
    const result = calculateSafeToSpend({
      accounts: [
        {
          accountId: "11111111-1111-1111-1111-111111111111",
          balanceCents: 250_000,
          isEmergencySavings: false,
          accountType: "checking",
        },
        {
          accountId: "22222222-2222-2222-2222-222222222222",
          balanceCents: 100_000,
          isEmergencySavings: true,
          accountType: "savings",
        },
      ],
      committedBills: [
        {
          id: "33333333-3333-3333-3333-333333333333",
          name: "Rent",
          amountCents: 120_000,
          isCommitted: true,
        },
      ],
      reimbursements: [
        {
          id: "44444444-4444-4444-4444-444444444444",
          amountCents: 5_000,
          status: "pending",
        },
      ],
    });

    expect(result.liquidCashCents).toBe(250_000);
    expect(result.emergencySavingsCents).toBe(100_000);
    expect(result.safeToSpendCents).toBe(125_000);
    expect(result.assumptions.length).toBeGreaterThan(0);
  });
});
