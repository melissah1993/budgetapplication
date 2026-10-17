import { describe, expect, it } from "vitest";
import {
  CSV_MAX_CELL_LENGTH,
  CSV_MAX_COLUMNS,
  detectDelimiter,
  parseCsv,
  type CsvParseResult,
} from "@/lib/csv/parse-csv";

// Synthetic content only.

function ok(result: CsvParseResult) {
  if (!result.ok) throw new Error(`expected ok, got ${result.error}`);
  return result;
}

describe("parseCsv (T1)", () => {
  it("reads a header and rows", () => {
    const result = ok(
      parseCsv("Date,Description,Amount\n2026-09-01,COFFEE,-4.50\n"),
    );
    expect(result.header).toEqual(["Date", "Description", "Amount"]);
    expect(result.rows).toEqual([
      { line: 2, cells: ["2026-09-01", "COFFEE", "-4.50"] },
    ]);
    expect(result.issues).toEqual([]);
  });

  it("keeps a delimiter inside quotes", () => {
    const result = ok(parseCsv('a,b\n"ACME, INC",1'));
    expect(result.rows[0]!.cells).toEqual(["ACME, INC", "1"]);
  });

  it("keeps a line break inside quotes and numbers lines by where records start", () => {
    const result = ok(parseCsv('a,b\n"line one\nline two",1\nnext,2'));
    expect(result.rows).toEqual([
      { line: 2, cells: ["line one\nline two", "1"] },
      { line: 4, cells: ["next", "2"] },
    ]);
  });

  it('unescapes "" inside quotes', () => {
    const result = ok(parseCsv('a\n"say ""hi"""'));
    expect(result.rows[0]!.cells).toEqual(['say "hi"']);
  });

  it("strips a byte-order mark", () => {
    const result = ok(parseCsv("﻿Date,Amount\n2026-09-01,1"));
    expect(result.header).toEqual(["Date", "Amount"]);
  });

  it.each([
    ["CRLF", "a,b\r\n1,2\r\n3,4\r\n"],
    ["LF", "a,b\n1,2\n3,4\n"],
    ["CR", "a,b\r1,2\r3,4\r"],
  ])("handles %s line endings", (_label, text) => {
    const result = ok(parseCsv(text));
    expect(result.rows.map((r) => r.cells)).toEqual([
      ["1", "2"],
      ["3", "4"],
    ]);
    expect(result.rows.map((r) => r.line)).toEqual([2, 3]);
  });

  it("skips blank lines", () => {
    const result = ok(parseCsv("a,b\n\n1,2\n\n\n3,4"));
    expect(result.rows.map((r) => r.line)).toEqual([3, 6]);
  });

  it("trims unquoted cells and keeps quoted ones as written", () => {
    const result = ok(parseCsv('a,b\n  x  ," y "'));
    expect(result.rows[0]!.cells).toEqual(["x", " y "]);
  });

  it("drops empty cells past the header, as many bank exports add", () => {
    const result = ok(parseCsv("a,b,\n1,2,\n3,4,,"));
    expect(result.header).toEqual(["a", "b", "Column 3"]);
    expect(result.rows.map((r) => r.cells)).toEqual([
      ["1", "2", ""],
      ["3", "4", ""],
    ]);
  });

  it("reports rows with the wrong number of cells by line, without their values", () => {
    const result = ok(parseCsv("a,b\n1,2\nonly-one\n1,2,3\n5,6"));
    expect(result.rows.map((r) => r.line)).toEqual([2, 5]);
    expect(result.issues).toEqual([
      { line: 3, kind: "column_count" },
      { line: 4, kind: "column_count" },
    ]);
  });

  it("names blank header cells", () => {
    const result = ok(parseCsv(",Amount\nx,1"));
    expect(result.header).toEqual(["Column 1", "Amount"]);
  });

  it("treats formula-looking cells as text", () => {
    const result = ok(parseCsv('a\n=HYPERLINK("x")\n+1+1\n@SUM(A1)'));
    expect(result.rows.map((r) => r.cells[0])).toEqual([
      '=HYPERLINK("x")',
      "+1+1",
      "@SUM(A1)",
    ]);
  });
});

describe("delimiters", () => {
  it.each([
    ["comma", "a,b,c\n1,2,3", ","],
    ["semicolon", "a;b;c\n1;2;3", ";"],
    ["tab", "a\tb\tc\n1\t2\t3", "\t"],
    ["comma inside quotes does not count", '"a;b";"c,d,e"\n1;2', ";"],
  ])("detects %s", (_label, text, expected) => {
    expect(detectDelimiter(text)).toBe(expected);
    expect(ok(parseCsv(text)).delimiter).toBe(expected);
  });

  it("uses the delimiter it is given", () => {
    const result = ok(parseCsv("a;b\n1,5;2", { delimiter: ";" }));
    expect(result.rows[0]!.cells).toEqual(["1,5", "2"]);
  });
});

describe("limits and malformed files", () => {
  it.each([
    ["empty", ""],
    ["whitespace only", " \n \r\n "],
    ["a lone BOM", "﻿"],
  ])("refuses %s", (_label, text) => {
    expect(parseCsv(text)).toEqual({ ok: false, error: "empty" });
  });

  it("refuses binary content", () => {
    expect(parseCsv("a,b\n1,\u00002")).toEqual({ ok: false, error: "binary" });
  });

  it("refuses a file over the size limit before reading it", () => {
    expect(parseCsv("a\n123456", { maxChars: 5 })).toEqual({
      ok: false,
      error: "too_large",
    });
  });

  it("refuses more rows than the limit; the header and blank lines do not count", () => {
    expect(ok(parseCsv("a\n1\n\n2\n3", { maxRows: 3 })).rows).toHaveLength(3);
    expect(parseCsv("a\n1\n2\n3\n4", { maxRows: 3 })).toMatchObject({
      ok: false,
      error: "too_many_rows",
    });
  });

  it("refuses too many columns", () => {
    const header = Array.from(
      { length: CSV_MAX_COLUMNS + 1 },
      (_, i) => `c${i}`,
    );
    expect(parseCsv(header.join(","))).toMatchObject({
      ok: false,
      error: "too_many_columns",
    });
  });

  it("refuses an over-long cell, quoted or not", () => {
    const long = "x".repeat(CSV_MAX_CELL_LENGTH + 1);
    expect(parseCsv(`a\n${long}`)).toMatchObject({
      ok: false,
      error: "cell_too_long",
      line: 2,
    });
    expect(parseCsv(`a\n"${long}"`)).toMatchObject({
      ok: false,
      error: "cell_too_long",
      line: 2,
    });
  });

  it("refuses an unterminated quote and says where the record started", () => {
    expect(parseCsv('a,b\n1,2\n"open,3\n4,5')).toEqual({
      ok: false,
      error: "unterminated_quote",
      line: 3,
    });
  });

  it("never throws on random input (fuzz)", () => {
    // Deterministic pseudo-random generator so a failure is reproducible.
    let seed = 20261015;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const alphabet = [
      '"',
      ",",
      ";",
      "\t",
      "\r",
      "\n",
      "a",
      "1",
      " ",
      "=",
      "﻿",
      "é",
      "-",
      ".",
    ];
    for (let run = 0; run < 2_000; run += 1) {
      const length = Math.floor(next() * 200);
      let text = "";
      for (let i = 0; i < length; i += 1) {
        text += alphabet[Math.floor(next() * alphabet.length)];
      }
      const result = parseCsv(text, { maxRows: 50 });
      if (result.ok) {
        for (const row of result.rows) {
          expect(row.cells).toHaveLength(result.header.length);
        }
      } else {
        expect(typeof result.error).toBe("string");
      }
    }
  });
});
