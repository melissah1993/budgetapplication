import { describe, expect, it } from "vitest";
import { assessSafeToSpendReadiness } from "@/domain/cash-flow/safe-to-spend-readiness";
import type { AccountBalance } from "@/types/finance";

const checking: AccountBalance = {
  accountId: "11111111-1111-1111-1111-111111111111",
  balanceCents: 150_000n,
  isEmergencySavings: false,
  accountType: "checking",
};

describe("assessSafeToSpendReadiness", () => {
  it("is ready when an account, a paycheck, and a bill all exist", () => {
    expect(
      assessSafeToSpendReadiness({
        accounts: [checking],
        hasUpcomingPaycheck: true,
        activeRecurringBillCount: 1,
      }),
    ).toEqual({ ready: true, missing: [] });
  });

  it("lists every missing input, in a stable order", () => {
    expect(
      assessSafeToSpendReadiness({
        accounts: [],
        hasUpcomingPaycheck: false,
        activeRecurringBillCount: 0,
      }),
    ).toEqual({
      ready: false,
      missing: ["spendable_account", "upcoming_paycheck", "recurring_bills"],
    });
  });

  it.each([
    ["a credit card", { ...checking, accountType: "credit_card" as const }],
    ["a savings account", { ...checking, accountType: "savings" as const }],
    ["emergency-fund checking", { ...checking, isEmergencySavings: true }],
  ])("does not count %s as spendable", (_label, account) => {
    expect(
      assessSafeToSpendReadiness({
        accounts: [account],
        hasUpcomingPaycheck: true,
        activeRecurringBillCount: 1,
      }).missing,
    ).toEqual(["spendable_account"]);
  });

  it("counts a zero-balance checking account as an account on file", () => {
    expect(
      assessSafeToSpendReadiness({
        accounts: [{ ...checking, balanceCents: 0n }],
        hasUpcomingPaycheck: true,
        activeRecurringBillCount: 1,
      }).ready,
    ).toBe(true);
  });
});
