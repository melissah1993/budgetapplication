import { describe, expect, it } from "vitest";
import { fundBills, type FundedBill } from "@/domain/cash-flow/bill-funding";
import type { PaycheckRecord } from "@/domain/paychecks/received";
import type { PayScheduleRecord } from "@/domain/paychecks/schedule";

// Synthetic data. Main job pays every other Friday from Oct 2, 2026
// (Oct 2, 16, 30; Nov 13, 27); side work pays on the 15th and the last day.
const main: PayScheduleRecord = {
  id: "main",
  name: "Main job",
  cadence: "biweekly",
  anchorDate: "2026-10-02",
  payDay: null,
  secondPayDay: null,
  weekendRule: "none",
  amountCents: 200_000n,
  isActive: true,
};
const side: PayScheduleRecord = {
  id: "side",
  name: "Side work",
  cadence: "semimonthly",
  anchorDate: "2026-01-01",
  payDay: 15,
  secondPayDay: 31,
  weekendRule: "none",
  amountCents: 40_000n,
  isActive: true,
};

function bill(overrides: Partial<FundedBill>): FundedBill {
  return {
    id: "rent",
    name: "Rent",
    frequency: "monthly",
    dueDay: 1,
    dueMonth: null,
    amountCents: 150_000n,
    amountKind: "fixed",
    paymentAccountId: null,
    isEssential: true,
    isAutopay: false,
    isCommitted: true,
    isActive: true,
    strategy: "before_due",
    scheduleId: null,
    ...overrides,
  };
}

const fund = (
  bills: FundedBill[],
  schedules: PayScheduleRecord[] = [main],
  records: PaycheckRecord[] = [],
  fromDate = "2026-10-20",
  toDate = "2026-11-30",
) => fundBills({ bills, schedules, records, fromDate, toDate });

const received = (scheduleId: string, expectedOn: string): PaycheckRecord => ({
  id: `${scheduleId}:${expectedOn}`,
  scheduleId,
  expectedOn,
  expectedAmountCents: 200_000n,
  status: "received",
  receivedOn: expectedOn,
  actualAmountCents: 200_000n,
});

describe("fundBills: the last payday before it's due (US-072)", () => {
  it("assigns each due date to the last payday on or before it", () => {
    const { occurrences } = fund([bill({})]);
    expect(
      occurrences.map((o) => [o.dueOn, o.shares.map((s) => s.payday)]),
    ).toEqual([["2026-11-01", ["2026-10-30"]]]);
    expect(occurrences[0]).toMatchObject({ status: "planned" });
  });

  it("counts a payday on the due date itself", () => {
    const { occurrences } = fund(
      [bill({ dueDay: 13 })],
      [main],
      [],
      "2026-11-01",
    );
    expect(occurrences[0]!.shares[0]!.payday).toBe("2026-11-13");
  });

  it("uses any schedule's paydays unless the bill names one", () => {
    // Due Nov 16: side work's Nov 15 is later than main's Nov 13.
    const anyPay = fund([bill({ dueDay: 16 })], [main, side], [], "2026-11-01");
    expect(anyPay.occurrences[0]!.shares[0]).toMatchObject({
      scheduleId: "side",
      payday: "2026-11-15",
    });
    const mainOnly = fund(
      [bill({ dueDay: 16, scheduleId: "main" })],
      [main, side],
      [],
      "2026-11-01",
    );
    expect(mainOnly.occurrences[0]!.shares[0]).toMatchObject({
      scheduleId: "main",
      payday: "2026-11-13",
    });
  });

  it("skips a payday marked skipped", () => {
    const { occurrences } = fund(
      [bill({})],
      [main],
      [
        {
          ...received("main", "2026-10-30"),
          status: "skipped",
          receivedOn: null,
          actualAmountCents: null,
        },
      ],
    );
    expect(occurrences[0]!.shares[0]!.payday).toBe("2026-10-16");
  });

  it("leaves a bill uncovered when no payday falls in the five weeks before it", () => {
    const { occurrences } = fund(
      [bill({})],
      [{ ...main, anchorDate: "2026-11-06" }],
    );
    expect(occurrences[0]).toMatchObject({ status: "uncovered", shares: [] });
  });

  it("calls a bill funded once its paycheck is received", () => {
    const { occurrences } = fund(
      [bill({})],
      [main],
      [received("main", "2026-10-30")],
    );
    expect(occurrences[0]).toMatchObject({ status: "funded" });
    expect(occurrences[0]!.shares[0]!.received).toBe(true);
  });
});

describe("fundBills: split across two paydays (US-073)", () => {
  it("splits between the last two paydays, the earlier taking the larger half", () => {
    const { occurrences } = fund([
      bill({ strategy: "split", amountCents: 150_001n }),
    ]);
    expect(
      occurrences[0]!.shares.map((s) => [s.payday, s.amountCents]),
    ).toEqual([
      ["2026-10-16", 75_001n],
      ["2026-10-30", 75_000n],
    ]);
  });

  it("is partly funded when one of the two has arrived", () => {
    const { occurrences } = fund(
      [bill({ strategy: "split" })],
      [main],
      [received("main", "2026-10-16")],
    );
    expect(occurrences[0]!.status).toBe("partly_funded");
  });

  it("takes the whole amount from one payday when only one is in range", () => {
    const { occurrences } = fund(
      [bill({ strategy: "split" })],
      [{ ...main, anchorDate: "2026-10-30" }],
    );
    expect(occurrences[0]!.shares.map((s) => s.amountCents)).toEqual([
      150_000n,
    ]);
  });
});

describe("fundBills: what each paycheck covers (rules.md Paychecks #6, #7)", () => {
  it("shows a payday's bills and what's left", () => {
    const { paydays } = fund([
      bill({}),
      bill({ id: "phone", name: "Phone", dueDay: 3, amountCents: 8_000n }),
    ]);
    const oct30 = paydays.find((p) => p.payday === "2026-10-30")!;
    expect(oct30.bills.map((b) => b.name)).toEqual(["Rent", "Phone"]);
    expect(oct30.assignedCents).toBe(158_000n);
    expect(oct30.leftCents).toBe(42_000n);
  });

  it("goes negative, never clamped, when bills exceed the paycheck", () => {
    const { paydays } = fund([bill({ amountCents: 250_000n })]);
    expect(paydays.find((p) => p.payday === "2026-10-30")!.leftCents).toBe(
      -50_000n,
    );
  });

  it("keeps a payday with no bills, with all of it left", () => {
    const { paydays } = fund([bill({})]);
    expect(paydays.find((p) => p.payday === "2026-11-13")).toMatchObject({
      bills: [],
      assignedCents: 0n,
      leftCents: 200_000n,
    });
  });

  it("assigns a bill due twice in the window to two paydays", () => {
    const { occurrences } = fund(
      [bill({})],
      [main],
      [],
      "2026-10-20",
      "2026-12-31",
    );
    expect(occurrences.map((o) => [o.dueOn, o.shares[0]!.payday])).toEqual([
      ["2026-11-01", "2026-10-30"],
      ["2026-12-01", "2026-11-27"],
    ]);
  });
});
