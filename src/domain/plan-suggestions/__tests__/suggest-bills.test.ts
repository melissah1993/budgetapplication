import { describe, expect, it } from "vitest";
import { detectRecurring } from "@/domain/plan-suggestions/recurring";
import { suggestBills } from "@/domain/plan-suggestions/suggest-bills";
import type { ClassifierAccount } from "@/domain/ingestion/classify-movements";
import { ACCOUNTS, CARD, CHECKING, pipeline, row } from "./fixtures";

function bills(
  charges: ReturnType<typeof row>[],
  coverageMonths = 3,
  accounts: readonly ClassifierAccount[] = ACCOUNTS,
) {
  return suggestBills({
    rows: pipeline(charges),
    accounts,
    coverageMonths,
  });
}

function named(result: ReturnType<typeof suggestBills>, name: string) {
  return result.find((bill) => bill.name === name);
}

describe("suggestBills (B1–B10)", () => {
  it("B1: rent on the 1st is a fixed essential monthly bill", () => {
    const result = bills(
      ["07", "08", "09"].map((month) =>
        row(CHECKING, `2026-${month}-01`, "outflow", "1450.00", "OAK RENT"),
      ),
    );
    expect(named(result, "Oak Rent")).toMatchObject({
      cadence: "monthly",
      amountKind: "fixed",
      amountCents: 145000n,
      rangeCents: null,
      dueDay: 1,
      dueMonth: null,
      essential: true,
      categoryKey: "housing",
      paidByCard: false,
      accountId: CHECKING.id,
      monthlyCents: 145000n,
    });
  });

  it("B2: a utility that varies within 40% is estimated at the largest charge", () => {
    const charges = [
      row(CHECKING, "2026-07-20", "outflow", "96.12", "CITY ELECTRIC"),
      row(CHECKING, "2026-08-20", "outflow", "131.40", "CITY ELECTRIC"),
      row(CHECKING, "2026-09-18", "outflow", "118.05", "CITY ELECTRIC"),
    ];
    const result = bills(charges);
    expect(named(result, "City Electric")).toMatchObject({
      cadence: "monthly",
      amountKind: "variable",
      amountCents: 13140n,
      rangeCents: { lowCents: 9612n, highCents: 13140n },
      dueDay: 18,
      essential: true,
      categoryKey: "utilities",
      monthlyCents: 13140n,
    });
    // The wider tolerance does not become a fixed series for the plan.
    expect(detectRecurring(pipeline(charges), 3)).toEqual([]);
  });

  it("B3: a streaming charge on a card is optional and paid by card", () => {
    const result = bills(
      ["07", "08", "09"].map((month) =>
        row(CARD, `2026-${month}-18`, "outflow", "15.49", "NETFLIX.COM"),
      ),
    );
    expect(named(result, "Netflix")).toMatchObject({
      essential: false,
      paidByCard: true,
      accountId: CARD.id,
      categoryKey: "subscriptions",
      amountKind: "fixed",
      amountCents: 1549n,
    });
  });

  it("B4: two charges a year apart are annual, due in the latest month", () => {
    const result = bills(
      [
        row(CHECKING, "2025-06-01", "outflow", "840", "STATE INSURANCE"),
        row(CHECKING, "2026-06-01", "outflow", "840", "STATE INSURANCE"),
      ],
      13,
    );
    expect(named(result, "State Insurance")).toMatchObject({
      cadence: "annual",
      dueDay: 1,
      dueMonth: 6,
      essential: true,
      amountCents: 84000n,
      monthlyCents: 7000n,
    });
  });

  it("B5: a weekly coffee habit is not offered", () => {
    const result = bills(
      [1, 8, 15, 22].map((day) =>
        row(
          CHECKING,
          `2026-07-${String(day).padStart(2, "0")}`,
          "outflow",
          "6.50",
          "CORNER CAFE",
        ),
      ),
    );
    expect(result).toEqual([]);
  });

  it("B6: month-end charges are due on the 31st", () => {
    const result = bills([
      row(CHECKING, "2026-01-31", "outflow", "90", "OAK RENT"),
      row(CHECKING, "2026-02-28", "outflow", "90", "OAK RENT"),
      row(CHECKING, "2026-03-31", "outflow", "90", "OAK RENT"),
    ]);
    expect(named(result, "Oak Rent")).toMatchObject({ dueDay: 31 });
  });

  it("B7: one month of data offers nothing", () => {
    expect(
      bills([row(CHECKING, "2026-07-01", "outflow", "1450", "OAK RENT")], 1),
    ).toEqual([]);
  });

  it("B8: a transfer or refund the user excluded is not a bill", () => {
    const charges = ["07", "08", "09"].map((month) =>
      row(CHECKING, `2026-${month}-01`, "outflow", "1450", "OAK RENT"),
    );
    const overrides = new Map(
      charges.map((charge) => [
        charge.key,
        {
          movement: "transfer" as const,
          transactionType: "transfer_out" as const,
        },
      ]),
    );
    const result = suggestBills({
      rows: pipeline(charges, { movementOverrides: overrides }),
      accounts: ACCOUNTS,
      coverageMonths: 3,
    });
    expect(result).toEqual([]);
  });

  it("B10: amounts outside 40% of the median are not offered", () => {
    const result = bills([
      row(CHECKING, "2026-07-04", "outflow", "40", "CITY ELECTRIC"),
      row(CHECKING, "2026-08-04", "outflow", "90", "CITY ELECTRIC"),
      row(CHECKING, "2026-09-04", "outflow", "41", "CITY ELECTRIC"),
    ]);
    expect(result).toEqual([]);
  });
});
