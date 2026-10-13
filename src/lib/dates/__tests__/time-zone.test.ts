import { describe, expect, it } from "vitest";
import { isoDateInTimeZone } from "@/lib/dates/time-zone";

describe("isoDateInTimeZone", () => {
  it("returns the UTC date for a UTC user", () => {
    expect(isoDateInTimeZone(new Date("2026-10-13T15:00:00.000Z"), "UTC")).toBe(
      "2026-10-13",
    );
  });

  it("stays on the previous day west of UTC late in the evening", () => {
    expect(
      isoDateInTimeZone(
        new Date("2026-11-01T02:00:00.000Z"),
        "America/Los_Angeles",
      ),
    ).toBe("2026-10-31");
  });

  it("moves to the next day east of UTC", () => {
    expect(
      isoDateInTimeZone(
        new Date("2026-12-31T12:00:00.000Z"),
        "Pacific/Auckland",
      ),
    ).toBe("2027-01-01");
  });

  it("falls back to the UTC date for an unrecognized timezone", () => {
    expect(
      isoDateInTimeZone(new Date("2026-10-13T15:00:00.000Z"), "Not/AZone"),
    ).toBe("2026-10-13");
  });
});
