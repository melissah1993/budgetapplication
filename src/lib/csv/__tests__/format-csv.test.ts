import { describe, expect, it } from "vitest";
import { csvCell, rowsToCsv } from "@/lib/csv/format-csv";

describe("csvCell", () => {
  it("prefixes a cell a spreadsheet would evaluate", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-4.50")).toBe("'-4.50");
    expect(csvCell("@sum")).toBe("'@sum");
    expect(csvCell("\t=1")).toBe("'\t=1");
    expect(csvCell("\r=1")).toBe('"\'\r=1"');
  });

  it("leaves ordinary text alone", () => {
    expect(csvCell("Rent")).toBe("Rent");
    expect(csvCell("")).toBe("");
  });

  it("quotes a comma, a quote, and a line break", () => {
    expect(csvCell('ACME, "INC"')).toBe('"ACME, ""INC"""');
    expect(csvCell("line\nbreak")).toBe('"line\nbreak"');
  });

  it("puts the formula prefix inside the quotes", () => {
    expect(csvCell("=1,2")).toBe(`"'=1,2"`);
  });
});

describe("rowsToCsv", () => {
  it("writes a sorted header and prefixes a formula-looking name", () => {
    const csv = rowsToCsv([{ name: "=Rent", amount_cents: 1000, note: null }]);
    expect(csv).toBe("amount_cents,name,note\r\n1000,'=Rent,\r\n");
  });

  it("is empty when there are no rows", () => {
    expect(rowsToCsv([])).toBe("");
  });
});

describe("rowsToCsv numbers", () => {
  it("writes a negative amount as a number, and still guards text", () => {
    const csv = rowsToCsv([
      { amount_cents: -450, is_active: false, note: "-4.50" },
    ]);
    expect(csv).toBe("amount_cents,is_active,note\r\n-450,false,'-4.50\r\n");
  });
});
