import { describe, expect, it } from "vitest";
import {
  detectDateOrders,
  parseStatementDate,
} from "@/lib/dates/parse-statement-date";

describe("parseStatementDate (T3)", () => {
  it("reads 03/04/2026 by the order it is given", () => {
    expect(parseStatementDate("03/04/2026", "mdy")).toBe("2026-03-04");
    expect(parseStatementDate("03/04/2026", "dmy")).toBe("2026-04-03");
  });

  it.each([
    ["2026-09-01", "ymd", "2026-09-01"],
    ["2026/9/1", "ymd", "2026-09-01"],
    ["9/1/2026", "mdy", "2026-09-01"],
    ["09-01-26", "mdy", "2026-09-01"],
    ["01.09.2026", "dmy", "2026-09-01"],
    ["2026-09-01T00:00:00Z", "ymd", "2026-09-01"],
    ["09/01/2026 12:00 AM", "mdy", "2026-09-01"],
    [" 2024-02-29 ", "ymd", "2024-02-29"],
  ] as const)("%s (%s) → %s", (input, order, expected) => {
    expect(parseStatementDate(input, order)).toBe(expected);
  });

  it.each([
    ["2026-02-30", "ymd"],
    ["2025-02-29", "ymd"],
    ["13/01/2026", "mdy"],
    ["01/13/2026", "dmy"],
    ["2026-13-01", "ymd"],
    ["00/10/2026", "mdy"],
    ["26-09-01", "ymd"],
    ["2026-09-01", "mdy"],
    ["Sep 1, 2026", "mdy"],
    ["", "ymd"],
    ["1/2/202", "mdy"],
  ] as const)("refuses %j as %s: invalid, never coerced", (input, order) => {
    expect(parseStatementDate(input, order)).toBeNull();
  });
});

describe("detectDateOrders", () => {
  it("is ambiguous when every day is 12 or less", () => {
    expect(detectDateOrders(["03/04/2026", "05/06/2026"])).toEqual([
      "mdy",
      "dmy",
    ]);
  });

  it("settles on one order once a day above 12 appears", () => {
    expect(detectDateOrders(["03/04/2026", "03/25/2026"])).toEqual(["mdy"]);
    expect(detectDateOrders(["03/04/2026", "25/03/2026"])).toEqual(["dmy"]);
  });

  it("recognizes ISO dates", () => {
    expect(detectDateOrders(["2026-09-01", "2026-09-30"])).toEqual(["ymd"]);
  });

  it("returns nothing when no order fits every sample, or there are no samples", () => {
    expect(detectDateOrders(["03/25/2026", "25/03/2026"])).toEqual([]);
    expect(detectDateOrders(["", " "])).toEqual([]);
  });
});
