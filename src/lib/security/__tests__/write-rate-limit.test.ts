import { describe, expect, it } from "vitest";
import {
  WRITE_LIMIT,
  nextWriteWindow,
  consumeWrite,
  resetWriteLimits,
} from "@/lib/security/write-rate-limit";

describe("nextWriteWindow", () => {
  it("allows a burst and then refuses until the window moves", () => {
    let window: { startedAt: number; count: number } | undefined;
    for (let i = 0; i < WRITE_LIMIT; i += 1) {
      const result = nextWriteWindow(window, 1_000);
      expect(result.allowed).toBe(true);
      window = result.window;
    }
    expect(nextWriteWindow(window, 1_000).allowed).toBe(false);
    expect(nextWriteWindow(window, 61_000).allowed).toBe(true);
  });

  it("counts users separately", () => {
    resetWriteLimits();
    expect(consumeWrite("user-a", 5_000)).toBe(true);
    expect(consumeWrite("user-b", 5_000)).toBe(true);
    resetWriteLimits();
  });
});
