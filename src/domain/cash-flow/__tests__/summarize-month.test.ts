import { describe, expect, it } from "vitest";
import {
  calculateNetRevolvingDebtChange,
  reportCreditCardActivity,
  summarizeMonthlyCashFlow,
} from "@/domain/cash-flow/summarize-month";

describe("summarizeMonthlyCashFlow", () => {
  it("excludes transfers from income and spending", () => {
    const summary = summarizeMonthlyCashFlow([
      {
        id: "1",
        transactionType: "income",
        amountCents: 200_000n,
        occurredAt: "2026-08-01T12:00:00.000Z",
        accountId: "a",
      },
      {
        id: "2",
        transactionType: "expense",
        amountCents: 50_000n,
        occurredAt: "2026-08-02T12:00:00.000Z",
        accountId: "a",
      },
      {
        id: "3",
        transactionType: "transfer_out",
        amountCents: 10_000n,
        occurredAt: "2026-08-03T12:00:00.000Z",
        accountId: "a",
      },
    ]);

    expect(summary.incomeCents).toBe(200_000n);
    expect(summary.spendingCents).toBe(50_000n);
    expect(summary.transferVolumeCents).toBe(10_000n);
    expect(summary.netCashFlowCents).toBe(150_000n);
  });
});

describe("reportCreditCardActivity", () => {
  it("separates purchases and payments", () => {
    const activity = reportCreditCardActivity([
      {
        id: "1",
        transactionType: "credit_card_purchase",
        amountCents: 8_000n,
        occurredAt: "2026-08-01T12:00:00.000Z",
        accountId: "cc",
      },
      {
        id: "2",
        transactionType: "credit_card_payment",
        amountCents: 12_000n,
        occurredAt: "2026-08-02T12:00:00.000Z",
        accountId: "cc",
      },
    ]);

    expect(activity.purchasesCents).toBe(8_000n);
    expect(activity.paymentsCents).toBe(12_000n);
    expect(activity.netChangeCents).toBe(-4_000n);
  });
});

describe("calculateNetRevolvingDebtChange", () => {
  it("detects declining balance without new charges", () => {
    const result = calculateNetRevolvingDebtChange({
      openingBalanceCents: 50_000n,
      closingBalanceCents: 40_000n,
      purchasesCents: 0n,
      paymentsCents: 10_000n,
    });

    expect(result.isDecliningWithoutNewCharges).toBe(true);
    expect(result.reportedChangeCents).toBe(-10_000n);
  });
});
