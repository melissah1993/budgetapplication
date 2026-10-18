import { describe, expect, it } from "vitest";
import { summarizeMonthlyCashFlow } from "@/domain/cash-flow/summarize-month";
import {
  coverageMonths,
  coverageSpanMonths,
  gapWarnings,
} from "@/domain/plan-suggestions/coverage";
import { observeSpending } from "@/domain/plan-suggestions/observed";
import { detectRecurring } from "@/domain/plan-suggestions/recurring";
import type { TransactionRecord } from "@/types/finance";
import {
  ACCOUNTS,
  CARD,
  CHECKING,
  RESERVE,
  pipeline,
  quarter,
  row,
} from "./fixtures";

describe("coverage (T19, T20)", () => {
  it("T19: a month is complete only when every account covers all of it", () => {
    expect(
      coverageMonths([
        { accountId: CHECKING.id, start: "2026-07-01", end: "2026-09-30" },
        { accountId: CARD.id, start: "2026-07-15", end: "2026-09-30" },
      ]),
    ).toEqual({ complete: ["2026-08", "2026-09"], partial: ["2026-07"] });
  });

  it("T20: 18 days of data has no complete month", () => {
    expect(
      coverageMonths([
        { accountId: CHECKING.id, start: "2026-09-03", end: "2026-09-20" },
      ]),
    ).toEqual({ complete: [], partial: ["2026-09"] });
  });

  it("handles February, year ends, and no accounts", () => {
    expect(
      coverageMonths([
        { accountId: CHECKING.id, start: "2025-12-01", end: "2026-02-28" },
      ]).complete,
    ).toEqual(["2025-12", "2026-01", "2026-02"]);
    expect(coverageMonths([])).toEqual({ complete: [], partial: [] });
    expect(
      coverageSpanMonths([
        { accountId: "a", start: "2025-08-01", end: "2026-09-30" },
      ]),
    ).toBe(14);
  });

  it("warns about a long silence in an account that is usually busy", () => {
    const busy = [];
    for (let day = 1; day <= 10; day += 1) {
      busy.push({
        accountId: CHECKING.id,
        occurredOn: `2026-07-${String(day).padStart(2, "0")}`,
      });
      busy.push({
        accountId: CHECKING.id,
        occurredOn: `2026-07-${String(day).padStart(2, "0")}`,
      });
      busy.push({
        accountId: CHECKING.id,
        occurredOn: `2026-07-${String(day).padStart(2, "0")}`,
      });
    }
    for (let day = 1; day <= 30; day += 1) {
      busy.push({
        accountId: CHECKING.id,
        occurredOn: `2026-09-${String(day).padStart(2, "0")}`,
      });
      busy.push({
        accountId: CHECKING.id,
        occurredOn: `2026-09-${String(day).padStart(2, "0")}`,
      });
    }
    expect(gapWarnings(quarter(CHECKING), busy)).toEqual([
      {
        accountId: CHECKING.id,
        from: "2026-07-10",
        to: "2026-09-01",
        days: 53,
      },
    ]);
    // A quiet account (well under four rows a week) is not suspicious.
    expect(
      gapWarnings(quarter(CHECKING), [
        { accountId: CHECKING.id, occurredOn: "2026-07-02" },
        { accountId: CHECKING.id, occurredOn: "2026-09-28" },
      ]),
    ).toEqual([]);
  });
});

describe("recurring detection (T16, T17)", () => {
  it("T16: a monthly charge at a steady amount is a series", () => {
    const rows = pipeline([
      row(CHECKING, "2026-07-08", "outflow", "15.49", "NETFLIX.COM"),
      row(CHECKING, "2026-08-08", "outflow", "15.49", "NETFLIX.COM"),
      row(CHECKING, "2026-09-08", "outflow", "15.49", "NETFLIX.COM"),
    ]);
    expect(detectRecurring(rows, 3)).toEqual([
      expect.objectContaining({
        merchantKey: "NETFLIX",
        cadence: "monthly",
        typicalAmountCents: 1549n,
        monthlyEquivalentCents: 1549n,
        lastOn: "2026-09-08",
        nextExpectedOn: "2026-10-08",
      }),
    ]);
  });

  it("T17: an annual charge needs 13+ months of coverage and two occurrences", () => {
    const rows = pipeline([
      row(CHECKING, "2025-08-20", "outflow", "120", "CLOUD STORAGE ANNUAL"),
      row(CHECKING, "2026-08-20", "outflow", "120", "CLOUD STORAGE ANNUAL"),
    ]);
    expect(detectRecurring(rows, 14)).toEqual([
      expect.objectContaining({
        cadence: "annual",
        monthlyEquivalentCents: 1000n,
      }),
    ]);
    expect(detectRecurring(rows, 12)).toEqual([]);
  });

  it("detects weekly, biweekly, semimonthly, and quarterly cadences", () => {
    const series = (dates: string[], description: string) =>
      dates.map((date) => row(CHECKING, date, "outflow", "40", description));
    const rows = pipeline([
      ...series(["2026-07-03", "2026-07-10", "2026-07-17"], "LAWN CREW"),
      ...series(["2026-07-02", "2026-07-16", "2026-07-30"], "CLEANER CO"),
      ...series(
        ["2026-07-01", "2026-07-15", "2026-08-01", "2026-08-15"],
        "TUTOR CO",
      ),
      ...series(["2025-12-05", "2026-03-05", "2026-06-05"], "WATER UTILITY"),
    ]);
    expect(
      Object.fromEntries(
        detectRecurring(rows, 12).map((s) => [s.merchantKey, s.cadence]),
      ),
    ).toEqual({
      "LAWN CREW": "weekly",
      "CLEANER CO": "biweekly",
      "TUTOR CO": "semimonthly",
      "WATER UTILITY": "quarterly",
    });
  });

  it("is not a series with uneven amounts, uneven timing, or too few charges", () => {
    const rows = pipeline([
      row(CHECKING, "2026-07-08", "outflow", "15", "GAME STORE"),
      row(CHECKING, "2026-08-08", "outflow", "60", "GAME STORE"),
      row(CHECKING, "2026-09-08", "outflow", "15", "GAME STORE"),
      row(CHECKING, "2026-07-01", "outflow", "20", "CORNER CAFE"),
      row(CHECKING, "2026-07-03", "outflow", "20", "CORNER CAFE"),
      row(CHECKING, "2026-08-20", "outflow", "20", "CORNER CAFE"),
      row(CHECKING, "2026-07-01", "outflow", "9", "MUSIC APP"),
      row(CHECKING, "2026-08-01", "outflow", "9", "MUSIC APP"),
    ]);
    expect(detectRecurring(rows, 3)).toEqual([]);
  });

  it("tolerates ±5% or ±$2, whichever is larger", () => {
    const rows = pipeline([
      row(CHECKING, "2026-07-01", "outflow", "100", "CITY POWER"),
      row(CHECKING, "2026-08-01", "outflow", "104.50", "CITY POWER"),
      row(CHECKING, "2026-09-01", "outflow", "96", "CITY POWER"),
    ]);
    expect(detectRecurring(rows, 3)).toHaveLength(1);
  });
});

describe("observed spending", () => {
  const complete = ["2026-07", "2026-08", "2026-09"];

  it("T7: card purchases count once; the payment and its pair count nowhere", () => {
    const rows = pipeline([
      row(CARD, "2026-09-12", "outflow", "320", "CORNER BOOKSHOP"),
      row(CARD, "2026-09-20", "outflow", "180", "HARBOR BISTRO"),
      row(CHECKING, "2026-09-25", "outflow", "500", "CARD SERVICES PAYMENT"),
      row(CARD, "2026-09-26", "inflow", "500", "PAYMENT THANK YOU"),
    ]);
    const observed = observeSpending({
      rows,
      accounts: ACCOUNTS,
      completeMonths: complete,
    });
    // Each purchase is alone in its category, so each is set aside as
    // one-time; counted or set aside, every purchase appears exactly once.
    const counted = observed.categories.reduce(
      (sum, c) => sum + [...c.months.values()].reduce((a, b) => a + b, 0n),
      0n,
    );
    const setAside = observed.oneTimeItems.reduce(
      (sum, item) => sum + item.amountCents,
      0n,
    );
    expect(counted + setAside).toBe(50000n);
    expect(
      observed.oneTimeItems.map((item) => item.amountCents).sort(),
    ).toEqual([18000n, 32000n]);
  });

  it("T10 and T11: refunds net into their month; a month of credits is $0, never negative", () => {
    const rows = pipeline([
      row(CARD, "2026-07-02", "outflow", "100", "CITY BOOKSTORE"),
      row(CARD, "2026-08-02", "outflow", "100", "CITY BOOKSTORE"),
      row(CARD, "2026-09-02", "outflow", "100", "CITY BOOKSTORE"),
      row(CARD, "2026-08-10", "outflow", "80", "CORNER BOOKSHOP"),
      row(CARD, "2026-08-25", "inflow", "30", "CORNER BOOKSHOP"),
      row(CARD, "2026-08-28", "outflow", "200", "CITY OUTLET"),
      row(CARD, "2026-09-05", "inflow", "150", "CITY OUTLET"),
    ]);
    const observed = observeSpending({
      rows,
      accounts: ACCOUNTS,
      completeMonths: complete,
    });
    const shopping = observed.categories.find(
      (c) => c.categoryKey === "shopping",
    )!;
    // 100 + 80 − 30 + 200 in August; 100 − 150 in September.
    expect(shopping.months.get("2026-08")).toBe(35000n);
    expect(shopping.months.get("2026-09")).toBe(0n);
    expect(shopping.creditMonths).toEqual(["2026-09"]);
  });

  it("T12: a reimbursement the user links to a dinner halves its net cost", () => {
    const dinner = row(
      CHECKING,
      "2026-08-10",
      "outflow",
      "120",
      "HARBOR BISTRO",
    );
    const zelle = row(CHECKING, "2026-08-11", "inflow", "60", "ZELLE FROM J");
    const usual = [
      row(CHECKING, "2026-07-05", "outflow", "100", "CORNER CAFE"),
      row(CHECKING, "2026-08-05", "outflow", "100", "CORNER CAFE"),
      row(CHECKING, "2026-09-05", "outflow", "100", "CORNER CAFE"),
    ];
    const rows = pipeline([...usual, dinner, zelle], {
      movementOverrides: new Map([
        [
          zelle.key,
          {
            movement: "reimbursement",
            transactionType: "reimbursement",
            pairKey: dinner.key,
          },
        ],
      ]),
    });
    const observed = observeSpending({
      rows,
      accounts: ACCOUNTS,
      completeMonths: complete,
    });
    // August: the usual $100 plus the $120 dinner, less the $60 paid back.
    expect(
      observed.categories
        .find((c) => c.categoryKey === "dining_coffee")
        ?.months.get("2026-08"),
    ).toBe(16000n);
  });

  it("sets aside the refund of a one-time purchase together with it", () => {
    const tv = row(CARD, "2026-08-14", "outflow", "1200", "CITY OUTLET");
    const rows = pipeline([
      row(CARD, "2026-07-05", "outflow", "150", "CORNER BOOKSHOP"),
      row(CARD, "2026-08-05", "outflow", "150", "CORNER BOOKSHOP"),
      tv,
      row(CARD, "2026-09-05", "outflow", "150", "CORNER BOOKSHOP"),
      row(CARD, "2026-09-10", "inflow", "200", "CITY OUTLET"),
    ]);
    const shopping = observeSpending({
      rows,
      accounts: ACCOUNTS,
      completeMonths: complete,
    }).categories.find((c) => c.categoryKey === "shopping")!;
    expect(shopping.months.get("2026-09")).toBe(15000n);
    expect(shopping.creditMonths).toEqual([]);
  });

  it("never sets aside an essential, however lumpy", () => {
    const observed = observeSpending({
      rows: pipeline([
        row(
          CHECKING,
          "2026-08-01",
          "outflow",
          "600",
          "CITY INSURANCE QUARTERLY",
        ),
      ]),
      accounts: ACCOUNTS,
      completeMonths: complete,
    });
    expect(observed.oneTimeItems).toEqual([]);
    expect(observed.categories[0]).toMatchObject({ categoryKey: "insurance" });
  });

  it("T6 and T22: savings is net movement into protected accounts, signed", () => {
    const rows = pipeline([
      row(CHECKING, "2026-07-01", "outflow", "816", "TRANSFER TO 5678"),
      row(RESERVE, "2026-07-02", "inflow", "816", "TRANSFER FROM 1234"),
      row(RESERVE, "2026-08-03", "outflow", "300", "TRANSFER TO 1234"),
      row(CHECKING, "2026-08-03", "inflow", "300", "TRANSFER FROM 5678"),
    ]);
    const observed = observeSpending({
      rows,
      accounts: ACCOUNTS,
      completeMonths: complete,
    });
    expect([...observed.savings]).toEqual([
      ["2026-07", 81600n],
      ["2026-08", -30000n],
      ["2026-09", 0n],
    ]);
    expect(observed.categories).toEqual([]);
  });

  it("T18: a single large purchase is one-time and left out unless the user includes it", () => {
    const tv = row(CHECKING, "2026-08-14", "outflow", "1200", "CITY OUTLET TV");
    const rows = pipeline([
      row(CHECKING, "2026-07-05", "outflow", "150", "CITY OUTLET"),
      row(CHECKING, "2026-08-05", "outflow", "150", "CITY OUTLET"),
      tv,
      row(CHECKING, "2026-09-05", "outflow", "150", "CITY OUTLET"),
    ]);
    const excluded = observeSpending({
      rows,
      accounts: ACCOUNTS,
      completeMonths: complete,
    });
    expect(excluded.oneTimeItems).toEqual([
      expect.objectContaining({
        key: tv.key,
        categoryKey: "shopping",
        amountCents: 120000n,
        included: false,
      }),
    ]);
    expect(excluded.categories[0]!.months.get("2026-08")).toBe(15000n);

    const included = observeSpending({
      rows,
      accounts: ACCOUNTS,
      completeMonths: complete,
      includeOneTime: new Set([tv.key]),
    });
    expect(included.categories[0]!.months.get("2026-08")).toBe(135000n);
  });

  it("T26: unconfirmed cash is unassigned, uncategorized spending is separate, pending rows never count", () => {
    const atm = row(CHECKING, "2026-08-04", "outflow", "100", "ATM WITHDRAWAL");
    const mystery = row(
      CHECKING,
      "2026-08-05",
      "outflow",
      "45",
      "ZQXJ HOLDINGS",
    );
    const pending = {
      ...row(CHECKING, "2026-08-06", "outflow", "999", "CORNER CAFE"),
      pending: true,
    };
    const unconfirmed = observeSpending({
      rows: pipeline([atm, mystery, pending]),
      accounts: ACCOUNTS,
      completeMonths: complete,
    });
    expect(unconfirmed.unassignedCashCents).toBe(10000n);
    expect(unconfirmed.uncategorized.get("2026-08")).toBe(4500n);
    expect(unconfirmed.categories).toEqual([]);

    const more = [
      row(CHECKING, "2026-07-04", "outflow", "100", "ATM WITHDRAWAL"),
      row(CHECKING, "2026-09-04", "outflow", "100", "ATM WITHDRAWAL"),
    ];
    const confirmAll = new Map(
      [atm, ...more].map((cash) => [
        cash.key,
        {
          movement: "spending" as const,
          transactionType: "cash_withdrawal" as const,
        },
      ]),
    );
    const confirmed = observeSpending({
      rows: pipeline([atm, ...more], { movementOverrides: confirmAll }),
      accounts: ACCOUNTS,
      completeMonths: complete,
    });
    expect(confirmed.unassignedCashCents).toBe(0n);
    expect(confirmed.categories[0]).toMatchObject({
      categoryKey: "cash_spending",
    });
  });

  it("tracks card pay-down and the card-not-imported flag", () => {
    const observed = observeSpending({
      rows: pipeline([
        row(CARD, "2026-07-10", "outflow", "100", "CORNER CAFE"),
        row(CARD, "2026-07-20", "inflow", "300", "PAYMENT THANK YOU"),
        row(CHECKING, "2026-07-21", "outflow", "50", "OTHERBANK EPAYMENT"),
      ]),
      accounts: ACCOUNTS,
      completeMonths: complete,
    });
    expect(observed.cards[0]!.payDown.get("2026-07")).toBe(20000n);
    expect(observed.cardSpendingNotVisible).toBe(true);
  });
});

describe("summarizeMonthlyCashFlow agrees with the suggestions' definition", () => {
  const base = { accountId: "a", occurredAt: "2026-09-01T12:00:00Z" };
  const tx = (
    id: string,
    transactionType: TransactionRecord["transactionType"],
    dollars: number,
    extra: Partial<TransactionRecord> = {},
  ): TransactionRecord => ({
    id,
    transactionType,
    amountCents: BigInt(dollars * 100),
    ...base,
    ...extra,
  });

  it("nets refunds and received reimbursements, never below zero", () => {
    expect(
      summarizeMonthlyCashFlow([
        tx("1", "purchase", 80),
        tx("2", "refund", 30),
        tx("3", "reimbursement", 10),
      ]).spendingCents,
    ).toBe(4000n);
    expect(
      summarizeMonthlyCashFlow([tx("1", "refund", 30)]).spendingCents,
    ).toBe(0n);
  });

  it("ignores void, pending, and excluded rows; counts cash only once categorized", () => {
    expect(
      summarizeMonthlyCashFlow([
        tx("1", "purchase", 10, { status: "void" }),
        tx("2", "purchase", 20, { status: "pending" }),
        tx("3", "purchase", 40, { isExcludedFromSpending: true }),
        tx("4", "cash_withdrawal", 100, { status: "pending_categorization" }),
        tx("5", "cash_withdrawal", 60, { status: "settled" }),
        tx("6", "credit_card_payment", 500),
        tx("7", "debt_payment", 250),
      ]).spendingCents,
    ).toBe(6000n);
  });
});
