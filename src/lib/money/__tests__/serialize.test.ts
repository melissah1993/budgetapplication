import { describe, expect, it } from "vitest";
import { dollarsToCents, toDbCents } from "@/lib/money/serialize";

describe("toDbCents", () => {
  it("converts bigint cents to a number for the DB boundary", () => {
    expect(toDbCents(20_000n)).toBe(20000);
    expect(toDbCents(0n)).toBe(0);
  });

  it("round-trips the largest safe value", () => {
    const max = BigInt(Number.MAX_SAFE_INTEGER);
    expect(BigInt(toDbCents(max))).toBe(max);
  });

  it("rejects a value that cannot round-trip through a JS number", () => {
    expect(() => toDbCents(BigInt(Number.MAX_SAFE_INTEGER) + 1n)).toThrow(
      RangeError,
    );
    expect(() => toDbCents(BigInt(Number.MIN_SAFE_INTEGER) - 1n)).toThrow(
      RangeError,
    );
  });
});

describe("dollarsToCents", () => {
  it("converts whole and fractional dollars to integer cents", () => {
    expect(dollarsToCents(200)).toBe(20_000n);
    expect(dollarsToCents(12.34)).toBe(1_234n);
  });

  it("rounds to the nearest cent rather than truncating", () => {
    expect(dollarsToCents(0.005)).toBe(1n);
    expect(dollarsToCents(10.994)).toBe(1_099n);
  });

  it("clamps negatives and non-finite input to zero", () => {
    expect(dollarsToCents(-50)).toBe(0n);
    expect(dollarsToCents(Number.NaN)).toBe(0n);
    expect(dollarsToCents(Number.POSITIVE_INFINITY)).toBe(0n);
  });
});
