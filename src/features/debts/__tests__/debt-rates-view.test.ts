import { describe, expect, it } from "vitest";
import { buildDebtsViewModel } from "@/features/debts/view-model";
import type { DebtRecord } from "@/server/repositories/debts-repository";

function promoCard(): DebtRecord {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Store card",
    debtType: "revolving",
    balanceCents: 120_000n,
    minimumPaymentCents: 3_500n,
    // Saved in October, when the 0% rate was in force.
    storedAprBasisPoints: 0,
    isActive: true,
    paidOn: null,
    accountId: null,
    rates: [
      { effectiveOn: "2026-10-01", aprBasisPoints: 0 },
      { effectiveOn: "2027-01-01", aprBasisPoints: 2999 },
    ],
  };
}

function view(today: string) {
  return buildDebtsViewModel({ debts: [promoCard()], accounts: [], today })
    .debts[0]!;
}

describe("debt rates on the debts screen", () => {
  it("shows a future rate as scheduled, not as an earlier rate", () => {
    const debt = view("2026-12-15");

    expect(debt.aprLabel).toBe("0.00%");
    expect(debt.earlierRates).toEqual([]);
    expect(debt.scheduledRates).toEqual([
      { effectiveOn: "2027-01-01", aprLabel: "29.99%" },
    ]);
  });

  it("uses the scheduled rate once its date arrives, in the label and the form", () => {
    const debt = view("2027-02-01");

    expect(debt.aprLabel).toBe("29.99%");
    expect(debt.form.apr).toBe("29.99");
    expect(debt.earlierRates).toEqual([
      { effectiveOn: "2026-10-01", aprLabel: "0.00%" },
    ]);
    expect(debt.scheduledRates).toEqual([]);
  });
});
