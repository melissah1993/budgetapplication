import { describe, expect, it } from "vitest";
import {
  adaptCsvRows,
  mappingErrors,
  suggestMapping,
  type CsvMapping,
} from "@/features/imports/csv-adapter";
import { parseCsv } from "@/lib/csv/parse-csv";

// Synthetic statements: fictional merchants, invented amounts.
const ACCOUNT = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a6b";

function table(text: string) {
  const result = parseCsv(text);
  if (!result.ok) throw new Error(result.error);
  return result;
}

const base: CsvMapping = {
  dateColumn: 0,
  dateOrder: "ymd",
  descriptionColumns: [1],
  amount: { kind: "signed", column: 2, outflowSign: "negative" },
  statusColumn: null,
  pendingValues: ["pending"],
};

describe("adaptCsvRows", () => {
  it("turns a checking export into canonical records", () => {
    const { rows } = table(
      [
        "Date,Description,Amount",
        "2026-09-01,SYNTHETIC PAYROLL,2000.00",
        '2026-09-02,"CORNER CAFE, INC",-4.50',
        "2026-09-03,TRANSFER TO SAVINGS,(816.00)",
      ].join("\n"),
    );
    const result = adaptCsvRows(rows, base, ACCOUNT);

    expect(result.errors).toEqual([]);
    expect(result.transactions.map((t) => t.transaction)).toEqual([
      {
        accountId: ACCOUNT,
        source: "csv",
        externalId: null,
        occurredOn: "2026-09-01",
        amountCents: 200000n,
        direction: "inflow",
        rawDescription: "SYNTHETIC PAYROLL",
        pending: false,
      },
      expect.objectContaining({
        amountCents: 450n,
        direction: "outflow",
        rawDescription: "CORNER CAFE, INC",
      }),
      expect.objectContaining({ amountCents: 81600n, direction: "outflow" }),
    ]);
    expect(result.firstDate).toBe("2026-09-01");
    expect(result.lastDate).toBe("2026-09-03");
  });

  it("reads a card export where charges are positive", () => {
    const { rows } = table(
      "Date,Description,Amount\n09/05/2026,BOOKSHOP,32.10\n09/06/2026,PAYMENT THANK YOU,-500.00",
    );
    const result = adaptCsvRows(
      rows,
      {
        ...base,
        dateOrder: "mdy",
        amount: { kind: "signed", column: 2, outflowSign: "positive" },
      },
      ACCOUNT,
    );
    expect(
      result.transactions.map((t) => [
        t.transaction.direction,
        t.transaction.amountCents,
      ]),
    ).toEqual([
      ["outflow", 3210n],
      ["inflow", 50000n],
    ]);
  });

  it("reads separate money-out and money-in columns, including negative debits", () => {
    const { rows } = table(
      "Date,Description,Debit,Credit\n2026-09-01,GROCER,-52.25,\n2026-09-02,REFUND GROCER,,10.00\n2026-09-03,BOTH,1.00,2.00\n2026-09-04,NEITHER,,",
    );
    const result = adaptCsvRows(
      rows,
      { ...base, amount: { kind: "split", outflowColumn: 2, inflowColumn: 3 } },
      ACCOUNT,
    );
    expect(
      result.transactions.map((t) => [
        t.transaction.direction,
        t.transaction.amountCents,
      ]),
    ).toEqual([
      ["outflow", 5225n],
      ["inflow", 1000n],
    ]);
    expect(result.errors).toEqual([
      { line: 4, field: "amount", reason: "both_columns_filled" },
      { line: 5, field: "amount", reason: "missing" },
    ]);
  });

  it("reads an amount with a direction column", () => {
    const { rows } = table(
      "Date,Description,Amount,Type\n2026-09-01,GYM,30.00,DR\n2026-09-02,INTEREST PAID,0.12,cr\n2026-09-03,ODD,1.00,XFER",
    );
    const result = adaptCsvRows(
      rows,
      {
        ...base,
        amount: {
          kind: "direction",
          amountColumn: 2,
          directionColumn: 3,
          outflowValues: ["dr", "debit"],
          inflowValues: ["cr", "credit"],
        },
      },
      ACCOUNT,
    );
    expect(
      result.transactions.map((t) => [
        t.transaction.direction,
        t.transaction.amountCents,
      ]),
    ).toEqual([
      ["outflow", 3000n],
      ["inflow", 12n],
    ]);
    expect(result.errors).toEqual([
      { line: 4, field: "direction", reason: "unknown_direction" },
    ]);
  });

  it("joins description columns and marks pending rows", () => {
    const { rows } = table(
      "Date,Payee,Memo,Amount,Status\n2026-09-01,CAFE,TABLE 4,-9.00,Pending\n2026-09-02,CAFE,,-3.00,Posted",
    );
    const result = adaptCsvRows(
      rows,
      {
        ...base,
        descriptionColumns: [1, 2],
        amount: { kind: "signed", column: 3, outflowSign: "negative" },
        statusColumn: 4,
      },
      ACCOUNT,
    );
    expect(
      result.transactions.map((t) => [
        t.transaction.rawDescription,
        t.transaction.pending,
      ]),
    ).toEqual([
      ["CAFE TABLE 4", true],
      ["CAFE", false],
    ]);
  });

  it("reports bad rows by line, field, and reason, never by value, and skips zero amounts", () => {
    const { rows } = table(
      [
        "Date,Description,Amount",
        "2026-02-30,BAD DATE,-1.00",
        ",NO DATE,-1.00",
        "2026-09-01,,-1.00",
        "2026-09-02,BAD AMOUNT,12.345",
        "2026-09-03,NO AMOUNT,",
        "2026-09-04,AUTHORIZATION,0.00",
        "2026-09-05,GOOD,-1.00",
      ].join("\n"),
    );
    const result = adaptCsvRows(rows, base, ACCOUNT);
    expect(result.errors).toEqual([
      { line: 2, field: "date", reason: "invalid" },
      { line: 3, field: "date", reason: "missing" },
      { line: 4, field: "description", reason: "missing" },
      { line: 5, field: "amount", reason: "invalid" },
      { line: 6, field: "amount", reason: "missing" },
    ]);
    expect(JSON.stringify(result.errors)).not.toMatch(/BAD|12\.345|2026/);
    expect(result.skippedZero).toBe(1);
    expect(result.transactions.map((t) => t.line)).toEqual([8]);
  });

  it("refuses an over-long description", () => {
    const { rows } = table(
      `Date,Description,Amount\n2026-09-01,${"X".repeat(501)},-1`,
    );
    expect(adaptCsvRows(rows, base, ACCOUNT).errors).toEqual([
      { line: 2, field: "description", reason: "too_long" },
    ]);
  });
});

describe("mappingErrors", () => {
  it("accepts a sound mapping", () => {
    expect(mappingErrors(base, 3)).toEqual([]);
  });

  it("finds columns out of range, used twice, and missing pieces", () => {
    expect(mappingErrors({ ...base, dateColumn: 7 }, 3)).toEqual([
      "column_out_of_range",
    ]);
    expect(mappingErrors({ ...base, descriptionColumns: [0] }, 3)).toEqual([
      "column_used_twice",
    ]);
    expect(mappingErrors({ ...base, descriptionColumns: [] }, 3)).toEqual([
      "no_description_column",
    ]);
    expect(
      mappingErrors(
        {
          ...base,
          amount: {
            kind: "direction",
            amountColumn: 2,
            directionColumn: 3,
            outflowValues: ["dr"],
            inflowValues: [],
          },
        },
        4,
      ),
    ).toEqual(["no_direction_values"]);
  });
});

describe("suggestMapping", () => {
  it("proposes columns from common header names", () => {
    const { header, rows } = table(
      "Posted Date,Description,Debit,Credit,Status\n09/14/2026,X,1.00,,Posted",
    );
    expect(suggestMapping(header, rows)).toEqual({
      dateColumn: 0,
      dateOrders: ["mdy"],
      descriptionColumns: [1],
      amount: { kind: "split", outflowColumn: 2, inflowColumn: 3 },
      statusColumn: 4,
    });
  });

  it("leaves the date order open when the sample is ambiguous", () => {
    const { header, rows } = table("Date,Description,Amount\n03/04/2026,X,-1");
    const suggestion = suggestMapping(header, rows);
    expect(suggestion.dateOrders).toEqual(["mdy", "dmy"]);
    expect(suggestion.amount).toEqual({ kind: "signed", column: 2 });
  });

  it("suggests nothing it cannot find", () => {
    const { header, rows } = table("When,What,How much\n2026-09-01,X,1");
    expect(suggestMapping(header, rows)).toEqual({
      dateColumn: null,
      dateOrders: [],
      descriptionColumns: [],
      amount: null,
      statusColumn: null,
    });
  });
});
