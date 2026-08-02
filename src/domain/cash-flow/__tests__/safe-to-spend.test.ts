import { describe, expect, it } from "vitest";
import { calculateSafeToSpend } from "@/domain/cash-flow/safe-to-spend";
import type { SafeToSpendInput } from "@/types/finance";

const baseInput: SafeToSpendInput = {
  horizonStart: "2026-08-02T00:00:00.000Z",
  horizonEnd: "2026-08-15T00:00:00.000Z",
  accounts: [
    {
      accountId: "11111111-1111-1111-1111-111111111111",
      balanceCents: 250_000n,
      isEmergencySavings: false,
      accountType: "checking",
    },
    {
      accountId: "22222222-2222-2222-2222-222222222222",
      balanceCents: 100_000n,
      isEmergencySavings: true,
      accountType: "savings",
    },
  ],
  confirmedIncomeCents: 0n,
  committedBills: [
    {
      id: "33333333-3333-3333-3333-333333333333",
      label: "Rent",
      amountCents: 120_000n,
    },
  ],
  committedMinimumDebtPayments: [],
  committedExtraDebtPayments: [],
  committedSavings: [],
  committedGoalContributions: [],
  requiredCashBufferCents: 0n,
  pendingAuthorizationsCents: 0n,
};

describe("calculateSafeToSpend", () => {
  it("nets spendable cash against every committed obligation and excludes emergency savings", () => {
    const result = calculateSafeToSpend(baseInput);

    expect(result.spendableCashCents).toBe(250_000n);
    expect(result.reservedCents).toBe(120_000n);
    expect(result.amountCents).toBe(130_000n);
    expect(result.warnings).toHaveLength(0);
    expect(result.lineItems.map((item) => item.type)).toContain(
      "committed_bill",
    );
    expect(
      result.lineItems.reduce((sum, item) => sum + item.amountCents, 0n),
    ).toBe(result.amountCents);
  });

  it("allows a negative result and identifies the underfunded obligation", () => {
    const result = calculateSafeToSpend({
      ...baseInput,
      accounts: [
        {
          accountId: "11111111-1111-1111-1111-111111111111",
          balanceCents: 50_000n,
          isEmergencySavings: false,
          accountType: "checking",
        },
      ],
      committedMinimumDebtPayments: [
        {
          id: "44444444-4444-4444-4444-444444444444",
          label: "Card minimum",
          amountCents: 20_000n,
        },
      ],
    });

    expect(result.amountCents).toBe(-90_000n);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings[0]).toContain("negative");
  });

  it("only adds an emergency withdrawal when explicitly modeled", () => {
    const result = calculateSafeToSpend({
      ...baseInput,
      committedBills: [],
      emergencyWithdrawalCents: 30_000n,
    });

    expect(result.amountCents).toBe(280_000n);
    expect(
      result.warnings.some((warning) => warning.includes("emergency-fund")),
    ).toBe(true);
  });
});
