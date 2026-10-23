import { describe, expect, it } from "vitest";
import {
  aprInForce,
  currentAprBasisPoints,
  resolvePaidOn,
} from "@/domain/debt/record";

describe("currentAprBasisPoints", () => {
  const rates = [
    { effectiveOn: "2026-01-01", aprBasisPoints: 1999 },
    { effectiveOn: "2026-06-01", aprBasisPoints: 2499 },
    { effectiveOn: "2026-12-01", aprBasisPoints: 1899 },
  ];

  it("uses the latest rate on or before today and keeps the earlier ones", () => {
    expect(currentAprBasisPoints(rates, "2026-07-15")).toBe(2499);
    expect(currentAprBasisPoints(rates, "2026-03-01")).toBe(1999);
  });

  it("uses the earliest rate when every rate is still ahead", () => {
    expect(currentAprBasisPoints(rates, "2025-12-01")).toBe(1999);
  });
});

describe("aprInForce", () => {
  it("reads a future-dated rate from history once its date arrives", () => {
    const rates = [
      { effectiveOn: "2026-10-01", aprBasisPoints: 0 },
      { effectiveOn: "2027-01-01", aprBasisPoints: 2999 },
    ];
    // The row was saved in October, when 0% was in force.
    expect(aprInForce(rates, 0, "2026-12-31")).toBe(0);
    expect(aprInForce(rates, 0, "2027-02-01")).toBe(2999);
  });

  it("uses the stored rate only when there is no history", () => {
    expect(aprInForce([], 1999, "2026-10-22")).toBe(1999);
  });
});

describe("resolvePaidOn (5.8)", () => {
  it("does not mark a debt paid while its balance is above zero", () => {
    expect(
      resolvePaidOn({
        balanceCents: 1n,
        markPaid: true,
        existingPaidOn: "2026-01-01",
        today: "2026-10-22",
      }),
    ).toBeNull();
  });

  it("marks a zero balance paid, and keeps the original date", () => {
    expect(
      resolvePaidOn({
        balanceCents: 0n,
        markPaid: true,
        existingPaidOn: null,
        today: "2026-10-22",
      }),
    ).toBe("2026-10-22");
    expect(
      resolvePaidOn({
        balanceCents: 0n,
        markPaid: true,
        existingPaidOn: "2026-08-01",
        today: "2026-10-22",
      }),
    ).toBe("2026-08-01");
  });

  it("leaves a zero balance unpaid until the user says so", () => {
    expect(
      resolvePaidOn({
        balanceCents: 0n,
        markPaid: false,
        existingPaidOn: null,
        today: "2026-10-22",
      }),
    ).toBeNull();
  });
});
