import { afterEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc }),
}));

import {
  TOO_MANY_CHANGES,
  withinRateLimit,
} from "@/server/security/rate-limit";

afterEach(() => {
  rpc.mockReset();
  vi.restoreAllMocks();
});

describe("withinRateLimit (rules.md Security #21)", () => {
  it("asks the database to count the request", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    expect(await withinRateLimit("write")).toBe(true);
    expect(rpc).toHaveBeenCalledWith("consume_rate_limit", {
      p_kind: "write",
    });
  });

  it("refuses once the database says the window is full", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await withinRateLimit("error_report")).toBe(false);
  });

  it("lets the request through when the count cannot be read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    rpc.mockResolvedValue({ data: null, error: { message: "down" } });
    expect(await withinRateLimit("write")).toBe(true);
    rpc.mockRejectedValue(new Error("network"));
    expect(await withinRateLimit("write")).toBe(true);
  });

  it("returns the usual failed-action shape", () => {
    expect(TOO_MANY_CHANGES).toEqual({
      ok: false,
      error: "Too many changes. Wait a minute and try again.",
    });
  });
});
