import { describe, expect, it } from "vitest";
import {
  billDueDatesBetween,
  billsDueBetween,
  nextBillDueDate,
  type BillRecord,
  type BillSchedule,
} from "@/domain/cash-flow/bills";

// Synthetic bills only.
const monthly = (dueDay: number): BillSchedule => ({
  frequency: "monthly",
  dueDay,
  dueMonth: null,
});

function bill(overrides: Partial<BillRecord>): BillRecord {
  return {
    id: "b",
    name: "Bill",
    frequency: "monthly",
    dueDay: 1,
    dueMonth: null,
    amountCents: 10_000n,
    amountKind: "fixed",
    paymentAccountId: null,
    isEssential: true,
    isAutopay: false,
    isCommitted: true,
    isActive: true,
    ...overrides,
  };
}

describe("billDueDatesBetween", () => {
  it("falls on the last day of shorter months, never the next month (3.8)", () => {
    expect(
      billDueDatesBetween(monthly(31), "2027-01-01", "2027-06-30"),
    ).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
      "2027-05-31",
      "2027-06-30",
    ]);
    expect(
      billDueDatesBetween(monthly(30), "2028-02-01", "2028-03-31"),
    ).toEqual(["2028-02-29", "2028-03-30"]);
  });

  it("includes both ends of the range", () => {
    expect(
      billDueDatesBetween(monthly(15), "2026-10-15", "2026-11-15"),
    ).toEqual(["2026-10-15", "2026-11-15"]);
    expect(
      billDueDatesBetween(monthly(15), "2026-10-16", "2026-11-14"),
    ).toEqual([]);
  });

  it("repeats a quarterly bill every three months from any month it's due", () => {
    const quarterly: BillSchedule = {
      frequency: "quarterly",
      dueDay: 10,
      dueMonth: 11,
    };
    expect(billDueDatesBetween(quarterly, "2026-01-01", "2026-12-31")).toEqual([
      "2026-02-10",
      "2026-05-10",
      "2026-08-10",
      "2026-11-10",
    ]);
  });

  it("falls once a year for an annual bill, clamped in February", () => {
    const annual: BillSchedule = {
      frequency: "annual",
      dueDay: 31,
      dueMonth: 2,
    };
    expect(billDueDatesBetween(annual, "2026-10-01", "2029-03-31")).toEqual([
      "2027-02-28",
      "2028-02-29",
      "2029-02-28",
    ]);
  });
});

describe("nextBillDueDate", () => {
  it("counts a bill due today", () => {
    expect(nextBillDueDate(monthly(20), "2026-10-20")).toBe("2026-10-20");
  });

  it("moves to next month once this month's date has passed", () => {
    expect(nextBillDueDate(monthly(5), "2026-10-20")).toBe("2026-11-05");
  });

  it("finds an annual bill almost a year out", () => {
    expect(
      nextBillDueDate(
        { frequency: "annual", dueDay: 19, dueMonth: 10 },
        "2026-10-20",
      ),
    ).toBe("2027-10-19");
  });
});

describe("billsDueBetween: what's due before the next payday (3.6)", () => {
  const bills = [
    bill({ id: "rent", name: "Rent", dueDay: 1, amountCents: 150_000n }),
    bill({
      id: "power",
      name: "Electric",
      dueDay: 28,
      amountCents: 12_000n,
      amountKind: "variable",
    }),
    bill({
      id: "car",
      name: "Car insurance",
      frequency: "annual",
      dueDay: 15,
      dueMonth: 3,
      amountCents: 90_000n,
    }),
  ];

  it("lists every bill due in the window with its date and amount", () => {
    expect(billsDueBetween(bills, "2026-10-20", "2026-11-06")).toEqual([
      {
        billId: "power",
        name: "Electric",
        dueOn: "2026-10-28",
        amountCents: 12_000n,
        isEstimate: true,
      },
      {
        billId: "rent",
        name: "Rent",
        dueOn: "2026-11-01",
        amountCents: 150_000n,
        isEstimate: false,
      },
    ]);
  });

  it("lists a bill twice when it falls due twice in the window", () => {
    const due = billsDueBetween([bills[0]!], "2026-10-01", "2026-11-30");
    expect(due.map((d) => d.dueOn)).toEqual(["2026-10-01", "2026-11-01"]);
  });

  it("orders bills due the same day by name", () => {
    const due = billsDueBetween(
      [bill({ id: "z", name: "Water" }), bill({ id: "a", name: "Internet" })],
      "2026-11-01",
      "2026-11-01",
    );
    expect(due.map((d) => d.name)).toEqual(["Internet", "Water"]);
  });
});
