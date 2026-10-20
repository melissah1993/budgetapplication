import { describe, expect, it } from "vitest";
import {
  formatBasisPoints,
  formatBasisPointsForInput,
  formatCents,
  formatCentsForInput,
  formatDollars,
  formatSignedCents,
} from "@/lib/money/format";
import {
  parseDollarsToCents,
  parsePercentToBasisPoints,
  parseSignedDollarsToCents,
} from "@/lib/money/parse";

describe("formatCents", () => {
  it.each([
    [0n, "$0.00"],
    [7n, "$0.07"],
    [99_999n, "$999.99"],
    [100_000n, "$1,000.00"],
    [123_456n, "$1,234.56"],
    [123_456_789_01n, "$123,456,789.01"],
    [-123_456n, "-$1,234.56"],
  ])("%s → %s", (cents, text) => {
    expect(formatCents(cents)).toBe(text);
  });

  it("drops .00 from a whole amount only when asked", () => {
    expect(formatCents(200_000n, { trimWholeDollars: true })).toBe("$2,000");
    expect(formatCents(200_050n, { trimWholeDollars: true })).toBe("$2,000.50");
    expect(formatCents(200_000n)).toBe("$2,000.00");
  });

  it("formats beyond the range a float holds exactly", () => {
    expect(formatCents(9_007_199_254_740_993n)).toBe("$90,071,992,547,409.93");
  });
});

describe("formatSignedCents", () => {
  it("signs by direction with a true minus sign", () => {
    expect(formatSignedCents(200_000n, "in")).toBe("+$2,000.00");
    expect(formatSignedCents(12_000n, "out")).toBe("−$120.00");
    expect(formatSignedCents(12_000n, null)).toBe("$120.00");
  });
});

describe("formatDollars", () => {
  it("rounds to whole dollars by default, half away from zero", () => {
    expect(formatDollars(1234)).toBe("$1,234");
    expect(formatDollars(1234.5)).toBe("$1,235");
    expect(formatDollars(-1234.5)).toBe("-$1,235");
    expect(formatDollars(0)).toBe("$0");
  });

  it("keeps cents when asked", () => {
    expect(formatDollars(1234.5, { cents: true })).toBe("$1,234.50");
  });

  it("treats a non-finite number as zero rather than printing NaN", () => {
    expect(formatDollars(Number.NaN)).toBe("$0");
  });
});

describe("basis points", () => {
  it.each([
    [0, "0.00%"],
    [450, "4.50%"],
    [2_499, "24.99%"],
    [-25, "-0.25%"],
  ])("%s bp → %s", (bp, text) => {
    expect(formatBasisPoints(bp)).toBe(text);
  });
});

describe("round trips", () => {
  it.each([0n, 7n, 50n, 123_456n, 100_000_000n])(
    "%s cents survives input formatting and parsing",
    (cents) => {
      expect(parseDollarsToCents(formatCentsForInput(cents))).toBe(cents);
      expect(parseDollarsToCents(formatCents(cents))).toBe(cents);
    },
  );

  it("reads a typed grouped amount exactly", () => {
    expect(parseDollarsToCents("1,234.56")).toBe(123_456n);
    expect(formatCents(123_456n)).toBe("$1,234.56");
  });

  it("round-trips a negative amount only when negatives are allowed", () => {
    const text = formatCentsForInput(-123_456n);
    expect(text).toBe("-1,234.56");
    expect(parseSignedDollarsToCents(text, true)).toBe(-123_456n);
    expect(parseSignedDollarsToCents(text, false)).toBeNull();
    expect(parseSignedDollarsToCents("-$80", true)).toBe(-8_000n);
  });

  it.each([0n, 1n, 450n, 2_499n, 123_456n, -25n])(
    "%s basis points survives formatting and parsing",
    (bp) => {
      expect(parsePercentToBasisPoints(formatBasisPointsForInput(bp))).toBe(bp);
      expect(parsePercentToBasisPoints(formatBasisPoints(bp))).toBe(bp);
    },
  );
});

describe("parsePercentToBasisPoints", () => {
  it.each([
    ["4.5", 450n],
    ["4.50%", 450n],
    ["4 %", 400n],
    [".5", 50n],
    ["-0.25", -25n],
    ["1,234.5", 123_450n],
  ])("%s → %s", (text, bp) => {
    expect(parsePercentToBasisPoints(text)).toBe(bp);
  });

  it.each(["", "%", "4.555", "abc", "4.5.5", "1,23", "--4", "."])(
    "rejects %j rather than rounding or guessing",
    (text) => {
      expect(parsePercentToBasisPoints(text)).toBeNull();
    },
  );
});
