import { describe, expect, it } from "vitest";
import {
  LEDGER_GROUP_TYPES,
  ledgerDirection,
  ledgerFlag,
  takesBucket,
} from "@/domain/cash-flow/ledger";
import type { TransactionType } from "@/types/finance";

describe("ledgerDirection", () => {
  it("reads fixed types the same on every account", () => {
    expect(ledgerDirection("purchase", false)).toBe("out");
    expect(ledgerDirection("purchase", true)).toBe("out");
    expect(ledgerDirection("refund", true)).toBe("in");
    expect(ledgerDirection("transfer_in", false)).toBe("in");
  });

  it("reads a payment as money in on the debt and money out elsewhere", () => {
    expect(ledgerDirection("credit_card_payment", true)).toBe("in");
    expect(ledgerDirection("credit_card_payment", false)).toBe("out");
    expect(ledgerDirection("debt_payment", true)).toBe("in");
    expect(ledgerDirection("debt_payment", false)).toBe("out");
  });

  it("reads interest as charged on a debt and earned on cash", () => {
    expect(ledgerDirection("interest", true)).toBe("out");
    expect(ledgerDirection("interest", false)).toBe("in");
  });

  it("leaves 'other' unsigned", () => {
    expect(ledgerDirection("other", false)).toBeNull();
  });
});

describe("ledger groups", () => {
  it("puts every type in exactly one group", () => {
    const all: TransactionType[] = [
      "purchase",
      "income",
      "transfer_in",
      "transfer_out",
      "credit_card_payment",
      "debt_payment",
      "refund",
      "fee",
      "interest",
      "reimbursement",
      "cash_withdrawal",
      "other",
    ];
    const grouped = Object.values(LEDGER_GROUP_TYPES).flat();
    expect([...grouped].sort()).toEqual([...all].sort());
  });

  it("never files transfers or card payments as spending (rules.md Transactions #2, #3)", () => {
    for (const type of LEDGER_GROUP_TYPES.movement) {
      expect(LEDGER_GROUP_TYPES.spending).not.toContain(type);
    }
  });

  it("flags review, pending, void, and excluded rows, in that order", () => {
    expect(ledgerFlag("pending_categorization", true)).toBe("needs_review");
    expect(ledgerFlag("pending", false)).toBe("pending");
    expect(ledgerFlag("void", false)).toBe("void");
    expect(ledgerFlag("settled", true)).toBe("excluded");
    expect(ledgerFlag("settled", false)).toBeNull();
  });

  it("gives buckets only to rows that can belong in one", () => {
    expect(takesBucket("purchase")).toBe(true);
    expect(takesBucket("refund")).toBe(true);
    expect(takesBucket("debt_payment")).toBe(true);
    expect(takesBucket("transfer_out")).toBe(false);
    expect(takesBucket("credit_card_payment")).toBe(false);
    expect(takesBucket("income")).toBe(false);
  });
});
