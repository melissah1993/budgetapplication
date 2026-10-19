import { describe, expect, it } from "vitest";
import {
  classifyMovements,
  type ClassifiedTransaction,
  type ClassifierAccount,
  type KeyedTransaction,
} from "@/domain/ingestion/classify-movements";

// Synthetic accounts, merchants, and amounts only.
const CHECKING: ClassifierAccount = {
  id: "acct-checking",
  accountType: "checking",
  role: "spending",
  maskedIdentifier: "1234",
};
const RESERVE: ClassifierAccount = {
  id: "acct-reserve",
  accountType: "savings",
  role: "reserve",
  maskedIdentifier: "5678",
};
const EMERGENCY: ClassifierAccount = {
  id: "acct-emergency",
  accountType: "hysa",
  role: "emergency",
  maskedIdentifier: "9012",
};
const CARD: ClassifierAccount = {
  id: "acct-card",
  accountType: "credit_card",
  role: "debt",
  maskedIdentifier: "3456",
};
const MORTGAGE: ClassifierAccount = {
  id: "acct-mortgage",
  accountType: "mortgage",
  role: "debt",
  maskedIdentifier: null,
};
const ACCOUNTS = [CHECKING, RESERVE, EMERGENCY, CARD, MORTGAGE];

let counter = 0;
function tx(
  account: ClassifierAccount,
  occurredOn: string,
  direction: "inflow" | "outflow",
  dollars: number,
  rawDescription: string,
  extra: Partial<KeyedTransaction> = {},
): KeyedTransaction {
  counter += 1;
  return {
    key: `k${counter}`,
    accountId: account.id,
    source: "csv",
    externalId: null,
    occurredOn,
    amountCents: BigInt(Math.round(dollars * 100)),
    direction,
    rawDescription,
    pending: false,
    ...extra,
  };
}

function classify(
  transactions: KeyedTransaction[],
  overrides?: Map<string, never>,
) {
  const result = classifyMovements({
    transactions,
    accounts: ACCOUNTS,
    overrides,
  });
  return new Map(result.map((row) => [row.key, row]));
}

function pick(row: ClassifiedTransaction | undefined) {
  return (
    row && {
      type: row.transactionType,
      movement: row.movement,
      pair: row.pairKey,
      purpose: row.transferPurpose,
      obligation: row.obligationKind,
      reasons: row.reasons,
    }
  );
}

describe("matched transfers (T6, T9)", () => {
  it("T6: checking → reserve on the next day is one savings contribution, no spending", () => {
    const out = tx(
      CHECKING,
      "2026-10-01",
      "outflow",
      816,
      "ONLINE TRANSFER TO SAV 5678",
    );
    const inn = tx(
      RESERVE,
      "2026-10-02",
      "inflow",
      816,
      "TRANSFER FROM CHK 1234",
    );
    const rows = classify([out, inn]);
    expect(pick(rows.get(out.key))).toEqual({
      type: "transfer_out",
      movement: "transfer",
      pair: inn.key,
      purpose: "savings_contribution",
      obligation: null,
      reasons: ["matched_transfer"],
    });
    expect(pick(rows.get(inn.key))).toMatchObject({
      type: "transfer_in",
      movement: "transfer",
      pair: out.key,
    });
  });

  it("names a withdrawal from protected savings as one", () => {
    const out = tx(EMERGENCY, "2026-10-03", "outflow", 300, "TRANSFER TO CHK");
    const inn = tx(CHECKING, "2026-10-03", "inflow", 300, "TRANSFER FROM HYSA");
    expect(classify([out, inn]).get(out.key)?.transferPurpose).toBe(
      "savings_withdrawal",
    );
  });

  it("T9: two equal transfers on one day go to their own accounts by last four digits", () => {
    const toReserve = tx(
      CHECKING,
      "2026-10-05",
      "outflow",
      200,
      "TRANSFER TO 5678",
    );
    const toEmergency = tx(
      CHECKING,
      "2026-10-05",
      "outflow",
      200,
      "TRANSFER TO 9012",
    );
    const atEmergency = tx(
      EMERGENCY,
      "2026-10-05",
      "inflow",
      200,
      "TRANSFER FROM 1234",
    );
    const atReserve = tx(
      RESERVE,
      "2026-10-05",
      "inflow",
      200,
      "TRANSFER FROM 1234",
    );
    const rows = classify([toReserve, toEmergency, atEmergency, atReserve]);
    expect(rows.get(toReserve.key)?.pairKey).toBe(atReserve.key);
    expect(rows.get(toEmergency.key)?.pairKey).toBe(atEmergency.key);
  });

  it("prefers the closest date, and allows the inflow to post a day early", () => {
    const out = tx(CHECKING, "2026-10-10", "outflow", 50, "TRANSFER");
    const late = tx(RESERVE, "2026-10-13", "inflow", 50, "TRANSFER");
    const early = tx(RESERVE, "2026-10-09", "inflow", 50, "TRANSFER");
    const rows = classify([out, late, early]);
    expect(rows.get(out.key)?.pairKey).toBe(early.key);
    expect(rows.get(late.key)?.movement).toBe("needs_review");
  });

  it("never pairs outside the window", () => {
    const out = tx(CHECKING, "2026-10-01", "outflow", 75, "TRANSFER");
    const inn = tx(RESERVE, "2026-10-05", "inflow", 75, "TRANSFER");
    expect(classify([out, inn]).get(out.key)?.pairKey).toBeNull();
  });

  it("never hides a purchase as a transfer: an equal inflow elsewhere is not enough without a cue", () => {
    const purchase = tx(
      CHECKING,
      "2026-10-01",
      "outflow",
      50,
      "CORNER BOOKSHOP",
    );
    const unrelated = tx(RESERVE, "2026-10-01", "inflow", 50, "DEPOSIT");
    const rows = classify([purchase, unrelated]);
    expect(pick(rows.get(purchase.key))).toMatchObject({
      type: "purchase",
      movement: "spending",
      pair: null,
    });
    expect(rows.get(unrelated.key)?.movement).toBe("needs_review");
  });
});

describe("card payments (T7, T8)", () => {
  it("T7: a checking payment matched to the card is not spending; the purchases are, once", () => {
    const books = tx(CARD, "2026-09-12", "outflow", 320, "CORNER BOOKSHOP");
    const dinner = tx(CARD, "2026-09-20", "outflow", 180, "HARBOR BISTRO");
    const pay = tx(
      CHECKING,
      "2026-10-05",
      "outflow",
      500,
      "CARD SERVICES PAYMENT",
    );
    const received = tx(CARD, "2026-10-06", "inflow", 500, "PAYMENT THANK YOU");
    const rows = classify([books, dinner, pay, received]);

    expect(pick(rows.get(pay.key))).toMatchObject({
      type: "credit_card_payment",
      movement: "card_payment",
      pair: received.key,
      reasons: ["matched_card_payment"],
    });
    expect(pick(rows.get(received.key))).toMatchObject({
      type: "credit_card_payment",
      movement: "card_payment",
      pair: pay.key,
    });
    const spending = [...rows.values()].filter(
      (r) => r.movement === "spending",
    );
    expect(spending.reduce((sum, r) => sum + r.amountCents, 0n)).toBe(50000n);
  });

  it("T8: a card payment with no card imported is excluded and flagged", () => {
    const pay = tx(
      CHECKING,
      "2026-10-05",
      "outflow",
      500,
      "AMEX EPAYMENT ACH PMT",
    );
    expect(pick(classify([pay]).get(pay.key))).toMatchObject({
      type: "credit_card_payment",
      movement: "card_payment",
      reasons: ["card_payment_cue", "card_spending_not_visible"],
    });
  });

  it("an unmatched payment inflow on the card is still a card payment", () => {
    const received = tx(CARD, "2026-10-06", "inflow", 120, "ONLINE PAYMENT");
    expect(classify([received]).get(received.key)?.movement).toBe(
      "card_payment",
    );
  });
});

describe("refunds (T10, T11)", () => {
  it("T10: a credit from the same merchant within 90 days is a refund of that purchase", () => {
    const purchase = tx(CARD, "2026-09-10", "outflow", 80, "SQ *STORE X #0412");
    const refund = tx(CARD, "2026-09-25", "inflow", 30, "STORE X 0412");
    const rows = classify([purchase, refund]);
    expect(pick(rows.get(refund.key))).toMatchObject({
      type: "refund",
      movement: "refund",
      pair: purchase.key,
      reasons: ["refund_of_earlier_purchase"],
    });
  });

  it("T11: refunds can add up to the purchase and no further", () => {
    const purchase = tx(CARD, "2026-09-01", "outflow", 100, "STORE X");
    const first = tx(CARD, "2026-09-02", "inflow", 60, "STORE X");
    const second = tx(CARD, "2026-09-03", "inflow", 40, "STORE X");
    const third = tx(CARD, "2026-09-04", "inflow", 1, "STORE X REFUND");
    const rows = classify([purchase, first, second, third]);
    expect(rows.get(first.key)?.pairKey).toBe(purchase.key);
    expect(rows.get(second.key)?.pairKey).toBe(purchase.key);
    expect(pick(rows.get(third.key))).toMatchObject({
      movement: "needs_review",
      reasons: ["refund_cue_without_purchase"],
    });
  });

  it("is not a refund after 90 days, from another merchant, or on another account", () => {
    const purchase = tx(CARD, "2026-01-01", "outflow", 80, "STORE X");
    const late = tx(CARD, "2026-04-15", "inflow", 10, "STORE X");
    const elsewhere = tx(CHECKING, "2026-01-05", "inflow", 10, "STORE X");
    const other = tx(CARD, "2026-01-05", "inflow", 10, "STORE Y");
    const rows = classify([purchase, late, elsewhere, other]);
    for (const key of [late.key, elsewhere.key, other.key]) {
      expect(rows.get(key)?.movement).toBe("needs_review");
    }
  });
});

describe("inflows that are not clearly anything (T12)", () => {
  it("pay with a payroll cue is income", () => {
    const pay = tx(
      CHECKING,
      "2026-10-01",
      "inflow",
      2000,
      "SYNTHETIC CO PAYROLL DIR DEP",
    );
    expect(pick(classify([pay]).get(pay.key))).toMatchObject({
      type: "income",
      movement: "income",
      reasons: ["payroll_cue"],
    });
  });

  it("T12: a person-to-person credit goes to review, never income", () => {
    const zelle = tx(CHECKING, "2026-10-02", "inflow", 60, "ZELLE FROM J");
    expect(pick(classify([zelle]).get(zelle.key))).toMatchObject({
      type: "other",
      movement: "needs_review",
      reasons: ["unexplained_inflow"],
    });
  });

  it("the user's decision wins, including a reimbursement linked to its expense", () => {
    const dinner = tx(CHECKING, "2026-10-01", "outflow", 120, "HARBOR BISTRO");
    const zelle = tx(CHECKING, "2026-10-02", "inflow", 60, "ZELLE FROM J");
    const overrides = new Map([
      [
        zelle.key,
        {
          movement: "reimbursement",
          transactionType: "reimbursement",
          pairKey: dinner.key,
        },
      ],
    ]);
    const rows = classifyMovements({
      transactions: [dinner, zelle],
      accounts: ACCOUNTS,
      overrides: overrides as never,
    });
    expect(pick(rows.find((r) => r.key === zelle.key))).toMatchObject({
      type: "reimbursement",
      movement: "reimbursement",
      pair: dinner.key,
      reasons: ["user_decision"],
    });
  });

  it("interest earned is income; interest charged is spending", () => {
    const earned = tx(RESERVE, "2026-10-31", "inflow", 1.23, "INTEREST PAID");
    const charged = tx(
      CARD,
      "2026-10-31",
      "outflow",
      12.5,
      "INTEREST CHARGE ON PURCHASES",
    );
    const rows = classify([earned, charged]);
    expect(pick(rows.get(earned.key))).toMatchObject({
      type: "interest",
      movement: "income",
    });
    expect(pick(rows.get(charged.key))).toMatchObject({
      type: "interest",
      movement: "spending",
    });
  });
});

describe("obligations (T13)", () => {
  it("T13: a mortgage payment matched to the mortgage account is a housing obligation, not spending", () => {
    const pay = tx(CHECKING, "2026-10-01", "outflow", 1650, "MORTGAGE PMT");
    const received = tx(
      MORTGAGE,
      "2026-10-02",
      "inflow",
      1650,
      "PAYMENT RECEIVED",
    );
    const rows = classify([pay, received]);
    expect(pick(rows.get(pay.key))).toMatchObject({
      type: "debt_payment",
      movement: "obligation",
      obligation: "housing",
      pair: received.key,
      reasons: ["matched_loan_payment"],
    });
    expect(rows.get(received.key)?.movement).toBe("transfer");
  });

  it("an unmatched loan payment is a debt-payments obligation", () => {
    const pay = tx(CHECKING, "2026-10-01", "outflow", 250, "AUTO LOAN PMT");
    expect(pick(classify([pay]).get(pay.key))).toMatchObject({
      movement: "obligation",
      obligation: "debt_payments",
    });
  });
});

describe("cash, fees, and the rest (T26)", () => {
  it("T26: a cash withdrawal waits for the user and counts once confirmed", () => {
    const atm = tx(
      CHECKING,
      "2026-10-04",
      "outflow",
      100,
      "ATM WITHDRAWAL 0412",
    );
    expect(pick(classify([atm]).get(atm.key))).toMatchObject({
      type: "cash_withdrawal",
      movement: "needs_review",
      reasons: ["cash_withdrawal_unconfirmed"],
    });
    const overrides = new Map([
      [atm.key, { movement: "spending", transactionType: "cash_withdrawal" }],
    ]);
    const confirmed = classifyMovements({
      transactions: [atm],
      accounts: ACCOUNTS,
      overrides: overrides as never,
    });
    expect(confirmed[0]).toMatchObject({
      movement: "spending",
      reasons: ["user_decision"],
    });
  });

  it("a transfer to an account that was not imported goes to review", () => {
    const out = tx(
      CHECKING,
      "2026-10-04",
      "outflow",
      400,
      "ONLINE TRANSFER TO OTHER BANK",
    );
    expect(pick(classify([out]).get(out.key))).toMatchObject({
      type: "transfer_out",
      movement: "needs_review",
      reasons: ["transfer_to_unimported_account"],
    });
  });

  it("fees are spending with their own type; everything else that goes out is a purchase", () => {
    const fee = tx(CHECKING, "2026-10-04", "outflow", 35, "OVERDRAFT FEE");
    const buy = tx(CHECKING, "2026-10-04", "outflow", 9, "CORNER CAFE");
    const rows = classify([fee, buy]);
    expect(pick(rows.get(fee.key))).toMatchObject({
      type: "fee",
      movement: "spending",
    });
    expect(pick(rows.get(buy.key))).toMatchObject({
      type: "purchase",
      movement: "spending",
      reasons: ["purchase"],
    });
  });

  it("leaves pending rows out and keeps input order", () => {
    const a = tx(CHECKING, "2026-10-05", "outflow", 1, "CAFE");
    const pending = tx(CHECKING, "2026-10-04", "outflow", 2, "CAFE", {
      pending: true,
    });
    const b = tx(CHECKING, "2026-10-01", "outflow", 3, "CAFE");
    const result = classifyMovements({
      transactions: [a, pending, b],
      accounts: ACCOUNTS,
    });
    expect(result.map((r) => r.key)).toEqual([a.key, b.key]);
  });

  it("is deterministic (T25 for this stage)", () => {
    const rows = [
      tx(CHECKING, "2026-10-01", "outflow", 816, "TRANSFER TO 5678"),
      tx(RESERVE, "2026-10-02", "inflow", 816, "TRANSFER"),
      tx(CARD, "2026-10-03", "outflow", 20, "STORE X"),
      tx(CARD, "2026-10-04", "inflow", 5, "STORE X"),
      tx(CHECKING, "2026-10-05", "inflow", 60, "ZELLE FROM J"),
    ];
    expect(
      classifyMovements({ transactions: rows, accounts: ACCOUNTS }),
    ).toEqual(classifyMovements({ transactions: rows, accounts: ACCOUNTS }));
  });
});
