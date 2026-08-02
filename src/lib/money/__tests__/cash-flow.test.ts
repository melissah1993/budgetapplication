import { describe, expect, it } from "vitest";
import {
  calculateNetRevolvingDebtChange,
  reportCreditCardActivity,
  summarizeMonthlyCashFlow,
} from "@/lib/money/cash-flow";

describe("summarizeMonthlyCashFlow", () => {
  it("excludes transfers from income and spending", () => {
    const summary = summarizeMonthlyCashFlow([
      {
        id: "1",
        transactionType: "income",
        amountCents: 200_000,
        occurredAt: "2026-08-01T12:00:00.000Z",
        accountId: "a",
      },
      {
        id: "2",
        transactionType: "expense",
        amountCents: 50_000,
        occurredAt: "2026-08-02T12:00:00.000Z",
        accountId: "a",
      },
      {
        id: "3",
        transactionType: "transfer_out",
        amountCents: 10_000,
        occurredAt: "2026-08-03T12:00:00.000Z",
        accountId: "a",
      },
    ]);

    expect(summary.incomeCents).toBe(200_000);
    expect(summary.spendingCents).toBe(50_000);
    expect(summary.transferVolumeCents).toBe(10_000);
    expect(summary.netCashFlowCents).toBe(150_000);
  });
});

describe("reportCreditCardActivity", () => {
  it("separates purchases and payments", () => {
    const activity = reportCreditCardActivity([
      {
        id: "1",
        transactionType: "credit_card_purchase",
        amountCents: 8_000,
        occurredAt: "2026-08-01T12:00:00.000Z",
        accountId: "cc",
      },
      {
        id: "2",
        transactionType: "credit_card_payment",
        amountCents: 12_000,
        occurredAt: "2026-08-02T12:00:00.000Z",
        accountId: "cc",
      },
    ]);

    expect(activity.purchasesCents).toBe(8_000);
    expect(activity.paymentsCents).toBe(12_000);
    expect(activity.netChangeCents).toBe(-4_000);
  });
});

describe("calculateNetRevolvingDebtChange", () => {
  it("detects declining balance without new charges", () => {
    const result = calculateNetRevolvingDebtChange({
      openingBalanceCents: 50_000,
      closingBalanceCents: 40_000,
      purchasesCents: 0,
      paymentsCents: 10_000,
    });

    expect(result.isDecliningWithoutNewCharges).toBe(true);
    expect(result.reportedChangeCents).toBe(-10_000);
  });
});
