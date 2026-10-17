import { describe, expect, it } from "vitest";
import { parseStatementAmount } from "@/lib/money/parse";

describe("parseStatementAmount (T2)", () => {
  it.each([
    ["1,234.56", 123456n],
    ["(45.00)", -4500n],
    ["-45", -4500n],
    ["$7", 700n],
    ["0.1", 10n],
    ["45.00-", -4500n],
    ["-$45.00", -4500n],
    ["$-45.00", -4500n],
    ["($1,000)", -100000n],
    ["+12.5", 1250n],
    [".5", 50n],
    ["5.", 500n],
    ["  -3.07 ", -307n],
    ["0", 0n],
    ["1 234.56", 123456n],
    ["999999999.99", 99999999999n],
  ])("%s → %s cents", (input, expected) => {
    expect(parseStatementAmount(input)).toBe(expected);
  });

  it.each([
    "",
    " ",
    "abc",
    "12.345",
    "1,23",
    "1,2345.00",
    "--45",
    "(-45)",
    "-45-",
    "$",
    ".",
    "4.5e3",
    "NaN",
    "Infinity",
    "12,345.6.7",
    "€45",
    "45 USD",
  ])("refuses %j", (input) => {
    expect(parseStatementAmount(input)).toBeNull();
  });

  it("is exact where floating point is not", () => {
    // 0.1 + 0.2 style inputs: each is parsed exactly from its text.
    expect(parseStatementAmount("0.29")).toBe(29n);
    expect(parseStatementAmount("1.15")).toBe(115n);
    expect(parseStatementAmount("4.35")).toBe(435n);
    expect(parseStatementAmount("90071992547409.93")).toBe(9007199254740993n);
  });
});
