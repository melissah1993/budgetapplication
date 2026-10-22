import { describe, expect, it } from "vitest";
import { cashBufferSchema } from "@/lib/validation/cash-buffer";

describe("cashBufferSchema", () => {
  it("accepts zero and a whole number of cents", () => {
    expect(cashBufferSchema.parse("0")).toBe(0n);
    expect(cashBufferSchema.parse("25000")).toBe(25_000n);
  });

  it("rejects an empty amount and one past the cap", () => {
    expect(cashBufferSchema.safeParse("").success).toBe(false);
    expect(cashBufferSchema.safeParse("100000001").success).toBe(false);
  });
});
