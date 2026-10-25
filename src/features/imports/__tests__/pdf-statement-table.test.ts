import { describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { readPdfText, type PdfJsLike } from "@/lib/pdf/read-pdf-text";
import {
  rightAligned as right,
  syntheticPdf,
  type SyntheticText,
} from "@/lib/pdf/__tests__/synthetic-pdf";
import { statementTableFromPdf } from "../pdf-statement-table";

/**
 * Synthetic statements drawn the way banks lay them out, read with the real
 * pdf.js, then turned into a table. Fictional merchants and amounts only.
 */

async function table(pages: SyntheticText[][]) {
  const read = await readPdfText(
    pdfjs as unknown as PdfJsLike,
    syntheticPdf(pages),
  );
  if (!read.ok) throw new Error(read.error);
  return statementTableFromPdf(read.pages);
}

describe("statementTableFromPdf", () => {
  it("reads a card statement: a year from the period, signed amounts, no summary rows", async () => {
    const result = await table([
      [
        { text: "Synthetic Card Services", x: 72, y: 740 },
        { text: "Statement period 09/15/2026 - 10/14/2026", x: 72, y: 720 },
        { text: "Payment due date 11/10/2026", x: 72, y: 705 },
        { text: "Date", x: 72, y: 660 },
        { text: "Description", x: 130, y: 660 },
        right("Amount", 540, 660),
        { text: "09/15", x: 72, y: 640 },
        { text: "Previous balance", x: 130, y: 640 },
        right("300.00", 540, 640),
        { text: "09/18", x: 72, y: 625 },
        { text: "CORNER BAKERY #12", x: 130, y: 625 },
        right("12.50", 540, 625),
        { text: "10/01", x: 72, y: 610 },
        { text: "PAYMENT THANK YOU", x: 130, y: 610 },
        right("-200.00", 540, 610),
        { text: "10/03", x: 72, y: 595 },
        { text: "SYNTHETIC HARDWARE", x: 130, y: 595 },
        right("1,045.10", 540, 595),
        { text: "10/05", x: 72, y: 580 },
        { text: "RETURN SYNTHETIC HARDWARE", x: 130, y: 580 },
        right("45.10CR", 540, 580),
        { text: "Page 1 of 1", x: 280, y: 40 },
      ],
    ]);
    expect(result).toEqual({
      ok: true,
      header: ["Date", "Description", "Amount"],
      rows: [
        { line: 1, cells: ["09/18/2026", "CORNER BAKERY #12", "12.50"] },
        { line: 2, cells: ["10/01/2026", "PAYMENT THANK YOU", "-200.00"] },
        { line: 3, cells: ["10/03/2026", "SYNTHETIC HARDWARE", "1,045.10"] },
        {
          line: 4,
          cells: ["10/05/2026", "RETURN SYNTHETIC HARDWARE", "-45.10"],
        },
      ],
      leftOut: 0,
      period: { start: "2026-09-15", end: "2026-10-14" },
    });
  });

  it("puts a December row in the year before a January closing date", async () => {
    const result = await table([
      [
        { text: "Closing date 01/14/2027", x: 72, y: 720 },
        { text: "12/20", x: 72, y: 640 },
        { text: "WINTER MARKET", x: 130, y: 640 },
        right("30.00", 540, 640),
        { text: "01/05", x: 72, y: 625 },
        { text: "NEW YEAR CAFE", x: 130, y: 625 },
        right("8.25", 540, 625),
      ],
    ]);
    expect(result.ok && result.rows.map((r) => r.cells[0])).toEqual([
      "12/20/2026",
      "01/05/2027",
    ]);
  });

  it("adds a Section column when a checking statement says the direction only in its headings", async () => {
    const heading = (text: string, y: number): SyntheticText => ({
      text,
      x: 72,
      y,
    });
    const columns = (y: number): SyntheticText[] => [
      { text: "Date", x: 72, y },
      { text: "Description", x: 130, y },
      right("Amount", 540, y),
    ];
    const row = (
      date: string,
      text: string,
      amount: string,
      y: number,
    ): SyntheticText[] => [
      { text: date, x: 72, y },
      { text, x: 130, y },
      right(amount, 540, y),
    ];
    const footer = (page: number): SyntheticText => ({
      text: `Page ${page} of 2`,
      x: 280,
      y: 40,
    });
    const result = await table([
      [
        { text: "Synthetic Bank checking", x: 72, y: 740 },
        { text: "October 1, 2026 through October 31, 2026", x: 72, y: 725 },
        ...row("10/01", "Beginning Balance", "500.00", 700),
        heading("DEPOSITS AND ADDITIONS", 680),
        ...columns(665),
        ...row("10/15", "SYNTHETIC PAYROLL", "2,000.00", 650),
        { text: "Total Deposits and Additions", x: 130, y: 635 },
        right("$2,000.00", 540, 635),
        heading("ELECTRONIC WITHDRAWALS", 610),
        ...columns(595),
        ...row("10/16", "SYNTHETIC POWER CO", "80.00", 580),
        { text: "10/20", x: 72, y: 565 },
        { text: "ZELLE PAYMENT TO", x: 130, y: 565 },
        { text: "SYNTHETIC FRIEND", x: 150, y: 553 },
        right("50.00", 540, 553),
        footer(1),
      ],
      [
        heading("ELECTRONIC WITHDRAWALS (continued)", 740),
        ...columns(725),
        ...row("10/28", "SYNTHETIC PHONE", "45.00", 710),
        ...row("10/31", "Ending Balance", "2,325.00", 690),
        footer(2),
      ],
    ]);
    expect(result).toEqual({
      ok: true,
      header: ["Date", "Description", "Amount", "Section"],
      rows: [
        {
          line: 1,
          cells: [
            "10/15/2026",
            "SYNTHETIC PAYROLL",
            "2,000.00",
            "DEPOSITS AND ADDITIONS",
          ],
        },
        {
          line: 2,
          cells: [
            "10/16/2026",
            "SYNTHETIC POWER CO",
            "80.00",
            "ELECTRONIC WITHDRAWALS",
          ],
        },
        {
          line: 3,
          cells: [
            "10/28/2026",
            "SYNTHETIC PHONE",
            "45.00",
            "ELECTRONIC WITHDRAWALS",
          ],
        },
      ],
      // The Zelle row wraps its amount onto the next line.
      leftOut: 1,
      period: { start: "2026-10-01", end: "2026-10-31" },
    });
  });

  it("puts amounts in the column they are printed under, named by its heading", async () => {
    const result = await table([
      [
        { text: "Statement period 09/01/2026 to 09/30/2026", x: 72, y: 740 },
        { text: "Date", x: 72, y: 700 },
        { text: "Description", x: 130, y: 700 },
        right("Withdrawals", 380, 700),
        right("Deposits", 460, 700),
        right("Balance", 540, 700),
        { text: "09/02", x: 72, y: 680 },
        { text: "SYNTHETIC RENT", x: 130, y: 680 },
        right("900.00", 380, 680),
        right("1,100.00", 540, 680),
        { text: "09/15", x: 72, y: 665 },
        { text: "SYNTHETIC PAYROLL", x: 130, y: 665 },
        right("1,500.00", 460, 665),
        right("2,600.00", 540, 665),
      ],
    ]);
    expect(result).toEqual({
      ok: true,
      header: ["Date", "Description", "Withdrawals", "Deposits", "Balance"],
      rows: [
        {
          line: 1,
          cells: ["09/02/2026", "SYNTHETIC RENT", "900.00", "", "1,100.00"],
        },
        {
          line: 2,
          cells: [
            "09/15/2026",
            "SYNTHETIC PAYROLL",
            "",
            "1,500.00",
            "2,600.00",
          ],
        },
      ],
      leftOut: 0,
      period: { start: "2026-09-01", end: "2026-09-30" },
    });
  });

  it("reads month-name dates and a posting date", async () => {
    const result = await table([
      [
        { text: "Closing Date Oct 14, 2026", x: 72, y: 740 },
        { text: "Oct 2", x: 72, y: 700 },
        { text: "Oct 3", x: 110, y: 700 },
        { text: "SYNTHETIC BOOKS", x: 150, y: 700 },
        right("$19.99", 540, 700),
        { text: "Oct 9", x: 72, y: 685 },
        { text: "Oct 10", x: 110, y: 685 },
        { text: "SYNTHETIC TAXI", x: 150, y: 685 },
        right("$7.40", 540, 685),
      ],
    ]);
    expect(result).toEqual({
      ok: true,
      header: ["Date", "Second date", "Description", "Amount"],
      rows: [
        {
          line: 1,
          cells: ["2026-10-02", "2026-10-03", "SYNTHETIC BOOKS", "$19.99"],
        },
        {
          line: 2,
          cells: ["2026-10-09", "2026-10-10", "SYNTHETIC TAXI", "$7.40"],
        },
      ],
      leftOut: 0,
      period: null,
    });
  });

  it("keeps a year printed on each row and ignores a far-off promotional date", async () => {
    const result = await table([
      [
        { text: "Promotional rate expires 03/15/2028", x: 72, y: 740 },
        { text: "10/02/2026", x: 72, y: 700 },
        { text: "SYNTHETIC GYM", x: 150, y: 700 },
        right("25.00", 540, 700),
      ],
    ]);
    expect(result.ok && result.rows[0]!.cells[0]).toBe("10/02/2026");
  });

  it("refuses dates with no year when the statement prints none", async () => {
    expect(
      await table([
        [
          { text: "10/02", x: 72, y: 700 },
          { text: "SYNTHETIC GYM", x: 130, y: 700 },
          right("25.00", 540, 700),
        ],
      ]),
    ).toEqual({ ok: false, error: "no_year" });
  });

  it("says when there is no text, or no transaction lines", async () => {
    expect(await table([[]])).toEqual({ ok: false, error: "no_text" });
    expect(
      await table([[{ text: "Thank you for banking with us", x: 72, y: 700 }]]),
    ).toEqual({ ok: false, error: "no_rows" });
  });

  it("never takes a store number or a percentage for an amount", async () => {
    const result = await table([
      [
        { text: "Statement period 10/01/2026 - 10/31/2026", x: 72, y: 740 },
        { text: "10/04", x: 72, y: 700 },
        { text: "SYNTHETIC MART 1234 CASHBACK 1.5", x: 130, y: 700 },
        right("4.20", 540, 700),
      ],
    ]);
    expect(result.ok && result.rows[0]!.cells).toEqual([
      "10/04/2026",
      "SYNTHETIC MART 1234 CASHBACK 1.5",
      "4.20",
    ]);
  });
});
