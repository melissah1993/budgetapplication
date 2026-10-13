import { describe, expect, it } from "vitest";
import { centsToDollarInput, parseDollarsToCents } from "@/lib/money/parse";

describe("parseDollarsToCents", () => {
  it.each([
    ["650", 65_000n],
    ["650.5", 65_050n],
    ["650.50", 65_050n],
    ["0", 0n],
    ["0.07", 7n],
    ["1,250", 125_000n],
    ["1,250,000.99", 125_000_099n],
    ["$80", 8_000n],
    ["$ 80.00", 8_000n],
    ["  42  ", 4_200n],
    // 0.1 + 0.2 style inputs must not drift.
    ["0.29", 29n],
    ["1.15", 115n],
    ["4.35", 435n],
  ])("parses %s exactly", (input, expected) => {
    expect(parseDollarsToCents(input)).toBe(expected);
  });

  it.each([
    "",
    " ",
    "abc",
    "-5",
    "12.345",
    "1,25",
    "12,34,567",
    ".50",
    "5.",
    "1e3",
    "NaN",
    "Infinity",
    "10 000",
    "$",
  ])("rejects %j", (input) => {
    expect(parseDollarsToCents(input)).toBeNull();
  });

  it("keeps large amounts exact", () => {
    expect(parseDollarsToCents("90071992547409.93")).toBe(
      9_007_199_254_740_993n,
    );
  });
});

describe("centsToDollarInput", () => {
  it.each([
    [65_000n, "650"],
    [65_050n, "650.50"],
    [7n, "0.07"],
    [0n, "0"],
    [125_000_099n, "1250000.99"],
  ])("formats %s as %s", (cents, expected) => {
    expect(centsToDollarInput(cents)).toBe(expected);
  });

  it("round-trips through the parser", () => {
    for (const cents of [0n, 1n, 99n, 100n, 12_345n, 99_999_999n]) {
      expect(parseDollarsToCents(centsToDollarInput(cents))).toBe(cents);
    }
  });
});
