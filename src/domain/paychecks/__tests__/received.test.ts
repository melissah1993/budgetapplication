import { describe, expect, it } from "vitest";
import {
  confirmedIncomeCents,
  nextOpenPaycheck,
  paycheckInstances,
  type PaycheckRecord,
} from "@/domain/paychecks/received";
import type { ScheduledPaycheck } from "@/domain/paychecks/schedule";

// Synthetic amounts.
const projected: ScheduledPaycheck[] = [
  { scheduleId: "s", expectedOn: "2026-10-02", expectedAmountCents: 185_000n },
  { scheduleId: "s", expectedOn: "2026-10-16", expectedAmountCents: 185_000n },
  { scheduleId: "s", expectedOn: "2026-10-30", expectedAmountCents: 185_000n },
];

function record(overrides: Partial<PaycheckRecord>): PaycheckRecord {
  return {
    id: "r",
    scheduleId: "s",
    expectedOn: "2026-10-16",
    expectedAmountCents: 185_000n,
    status: "received",
    receivedOn: "2026-10-16",
    actualAmountCents: 184_250n,
    ...overrides,
  };
}

describe("paycheckInstances", () => {
  it("joins projected paydays with what was recorded", () => {
    const instances = paycheckInstances(projected, [record({})]);
    expect(instances.map((i) => [i.expectedOn, i.status])).toEqual([
      ["2026-10-02", "expected"],
      ["2026-10-16", "received"],
      ["2026-10-30", "expected"],
    ]);
    expect(instances[1]).toMatchObject({
      recordId: "r",
      receivedOn: "2026-10-16",
      actualAmountCents: 184_250n,
    });
    expect(instances[0]!.recordId).toBeNull();
  });

  it("keeps a record whose payday is no longer projected", () => {
    const orphan = record({ id: "o", expectedOn: "2026-10-09" });
    expect(
      paycheckInstances(projected, [orphan]).map((i) => i.expectedOn),
    ).toEqual(["2026-10-02", "2026-10-09", "2026-10-16", "2026-10-30"]);
  });
});

describe("nextOpenPaycheck", () => {
  it("skips a payday already marked received or skipped", () => {
    expect(
      nextOpenPaycheck(projected, [record({})], "2026-10-16")?.expectedOn,
    ).toBe("2026-10-30");
    expect(
      nextOpenPaycheck(
        projected,
        [
          record({
            status: "skipped",
            receivedOn: null,
            actualAmountCents: null,
          }),
        ],
        "2026-10-16",
      )?.expectedOn,
    ).toBe("2026-10-30");
  });

  it("still waits for a payday whose record is only expected", () => {
    expect(
      nextOpenPaycheck(
        projected,
        [
          record({
            status: "expected",
            receivedOn: null,
            actualAmountCents: null,
          }),
        ],
        "2026-10-16",
      )?.expectedOn,
    ).toBe("2026-10-16");
  });

  it("is null when every remaining payday is settled", () => {
    expect(
      nextOpenPaycheck(
        projected.slice(2),
        [record({ expectedOn: "2026-10-30" })],
        "2026-10-20",
      ),
    ).toBeNull();
  });
});

describe("confirmedIncomeCents (criterion 3.3)", () => {
  const today = "2026-10-20";

  it("never counts expected pay, even on its payday", () => {
    expect(
      confirmedIncomeCents(
        [
          record({
            status: "expected",
            receivedOn: null,
            actualAmountCents: null,
          }),
        ],
        { balancesConfirmedOn: "2026-10-01", today: "2026-10-16" },
      ),
    ).toBe(0n);
  });

  it("never counts a skipped paycheck", () => {
    expect(
      confirmedIncomeCents(
        [
          record({
            status: "skipped",
            receivedOn: null,
            actualAmountCents: null,
          }),
        ],
        { balancesConfirmedOn: "2026-10-01", today },
      ),
    ).toBe(0n);
  });

  it("counts pay received after the balances were confirmed, at the amount received", () => {
    expect(
      confirmedIncomeCents([record({})], {
        balancesConfirmedOn: "2026-10-15",
        today,
      }),
    ).toBe(184_250n);
  });

  it("doesn't count pay received on or before the confirmation day, which may already be in the balance", () => {
    expect(
      confirmedIncomeCents([record({})], {
        balancesConfirmedOn: "2026-10-16",
        today,
      }),
    ).toBe(0n);
    expect(
      confirmedIncomeCents([record({})], {
        balancesConfirmedOn: "2026-10-18",
        today,
      }),
    ).toBe(0n);
  });

  it("doesn't count a receipt dated after today", () => {
    expect(
      confirmedIncomeCents([record({ receivedOn: "2026-10-21" })], {
        balancesConfirmedOn: "2026-10-15",
        today,
      }),
    ).toBe(0n);
  });

  it("counts nothing without a confirmed balance", () => {
    expect(
      confirmedIncomeCents([record({})], { balancesConfirmedOn: null, today }),
    ).toBe(0n);
  });

  it("adds every qualifying paycheck", () => {
    expect(
      confirmedIncomeCents(
        [
          record({}),
          record({
            id: "r2",
            scheduleId: "t",
            receivedOn: "2026-10-19",
            actualAmountCents: 40_000n,
          }),
        ],
        { balancesConfirmedOn: "2026-10-15", today },
      ),
    ).toBe(224_250n);
  });
});
