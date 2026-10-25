import { describe, expect, it } from "vitest";
import {
  draftFromPdf,
  draftFromText,
  failedDraft,
  fileErrorMessage,
  flipSign,
  isStatementOnboardingEnabled,
  previewStatement,
  readinessProblems,
  rowErrorMessage,
  toCsvMapping,
  updateMapping,
  type StatementDraft,
} from "@/features/onboarding";

// Synthetic statements: fictional merchants, invented amounts.
const ACCOUNT = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a6b";
const CHECKING_CSV = [
  "Date,Description,Amount",
  "2026-07-02,CORNER CAFE,-4.50",
  "2026-07-15,SYNTHETIC PAYROLL,2000.00",
  "2026-09-28,CITY GROCERY,-52.25",
].join("\n");

describe("draftFromText", () => {
  it("parses the file and proposes a mapping, with the period from the first and last dates", () => {
    const draft = draftFromText("s1", "checking.csv", CHECKING_CSV);
    expect(draft).toMatchObject({
      fileError: null,
      header: ["Date", "Description", "Amount"],
      dateOrders: ["ymd"],
      mapping: {
        dateColumn: 0,
        dateOrder: "ymd",
        descriptionColumns: [1],
        amountLayout: "signed",
        amountColumn: 2,
      },
      periodStart: "2026-07-02",
      periodEnd: "2026-09-28",
      signConfirmed: false,
      accountId: null,
    });
  });

  it("leaves an ambiguous date order for the user and proposes split columns", () => {
    const draft = draftFromText(
      "s2",
      "card.csv",
      "Posted Date,Description,Debit,Credit\n03/04/2026,BOOKSHOP,12.00,\n05/06/2026,PAYMENT,,100.00",
    );
    expect(draft.dateOrders).toEqual(["mdy", "dmy"]);
    expect(draft.mapping).toMatchObject({
      dateOrder: null,
      amountLayout: "split",
      outflowColumn: 2,
      inflowColumn: 3,
    });
    expect(readinessProblems(draft)).toEqual(["account", "date_order"]);
  });

  it("turns a file problem into a plain message and nothing else", () => {
    const draft = draftFromText("s3", "broken.csv", 'a,b\n"open');
    expect(draft.fileError).toBe("unterminated_quote");
    expect(readinessProblems(draft)).toEqual(["file"]);
    expect(fileErrorMessage("too_large")).toContain("5 MB");
    expect(failedDraft("s4", "big.csv", "too_large").fileError).toBe(
      "too_large",
    );
  });
});

describe("mapping and readiness", () => {
  it("is ready once the account is chosen and the sign confirmed", () => {
    let draft = draftFromText("s1", "checking.csv", CHECKING_CSV);
    expect(readinessProblems(draft)).toEqual(["account", "sign"]);
    draft = { ...draft, accountId: ACCOUNT, signConfirmed: true };
    expect(readinessProblems(draft)).toEqual([]);
    expect(previewStatement(draft).result?.transactions).toHaveLength(3);
  });

  it("asks for the sign again after any mapping change, and flips it on request", () => {
    let draft: StatementDraft = {
      ...draftFromText("s1", "checking.csv", CHECKING_CSV),
      accountId: ACCOUNT,
      signConfirmed: true,
    };
    draft = updateMapping(draft, { statusColumn: null });
    expect(draft.signConfirmed).toBe(false);

    const before =
      previewStatement(draft).result!.transactions[0]!.transaction.direction;
    const after = previewStatement(flipSign(draft)).result!.transactions[0]!
      .transaction.direction;
    expect([before, after]).toEqual(["outflow", "inflow"]);
  });

  it("flips split columns and direction values too", () => {
    const split = draftFromText(
      "s2",
      "card.csv",
      "Date,Description,Debit,Credit\n2026-07-01,BOOKSHOP,12.00,",
    );
    expect(flipSign(split).mapping).toMatchObject({
      outflowColumn: 3,
      inflowColumn: 2,
    });

    const direction = updateMapping(split, {
      amountLayout: "direction",
      amountColumn: 2,
      directionColumn: 3,
    });
    expect(flipSign(direction).mapping).toMatchObject({
      outflowValues: "credit, cr",
      inflowValues: "debit, dr",
    });
  });

  it("needs every column a layout requires before reading rows", () => {
    const draft = draftFromText("s1", "checking.csv", CHECKING_CSV);
    expect(toCsvMapping({ ...draft.mapping, amountColumn: null })).toBeNull();
    expect(toCsvMapping({ ...draft.mapping, dateOrder: null })).toBeNull();
    expect(
      previewStatement(updateMapping(draft, { descriptionColumns: [0] }))
        .mappingErrors,
    ).toEqual(["column_used_twice"]);
  });

  it("reports a reversed period and a mapping that reads nothing", () => {
    const draft = {
      ...draftFromText("s1", "checking.csv", CHECKING_CSV),
      accountId: ACCOUNT,
      signConfirmed: true,
    };
    expect(
      readinessProblems({
        ...draft,
        periodStart: "2026-10-01",
        periodEnd: "2026-09-01",
      }),
    ).toEqual(["period"]);
    expect(
      readinessProblems(updateMapping(draft, { dateOrder: "mdy" })),
    ).toEqual(["no_rows"]);
  });

  it("describes row problems by line and field, never by value", () => {
    expect(
      rowErrorMessage({ line: 7, field: "amount", reason: "invalid" }),
    ).toBe("Line 7: the amount can't be read.");
  });
});

describe("draftFromPdf", () => {
  // Positioned text as pdf.js returns it; amounts right-aligned at x = 540.
  const at = (text: string, x: number, y: number) => ({
    text,
    x,
    y,
    width: text.length * 5,
  });
  const amount = (text: string, y: number) =>
    at(text, 540 - text.length * 5, y);
  const row = (date: string, description: string, value: string, y: number) => [
    at(date, 72, y),
    at(description, 130, y),
    amount(value, y),
  ];

  it("proposes the section headings as the direction when every amount is unsigned", () => {
    const draft = draftFromPdf("p1", "checking.pdf", {
      ok: true,
      pages: [
        {
          items: [
            at("Statement period 10/01/2026 through 10/31/2026", 72, 740),
            at("DEPOSITS AND ADDITIONS", 72, 700),
            ...row("10/15", "SYNTHETIC PAYROLL", "2,000.00", 685),
            at("ATM & DEBIT CARD WITHDRAWALS", 72, 660),
            ...row("10/16", "CORNER BAKERY", "12.50", 645),
          ],
        },
      ],
    });
    expect(draft).toMatchObject({
      format: "pdf",
      fileError: null,
      header: ["Date", "Description", "Amount", "Section"],
      leftOutLines: 0,
      mapping: {
        dateColumn: 0,
        dateOrder: "mdy",
        descriptionColumns: [1],
        amountLayout: "direction",
        amountColumn: 2,
        directionColumn: 3,
        outflowValues: "ATM & DEBIT CARD WITHDRAWALS",
        inflowValues: "DEPOSITS AND ADDITIONS",
      },
      periodStart: "2026-10-01",
      periodEnd: "2026-10-31",
    });
    const read = previewStatement(draft).result!.transactions;
    expect(
      read.map((t) => [t.transaction.direction, t.transaction.amountCents]),
    ).toEqual([
      ["inflow", 200000n],
      ["outflow", 1250n],
    ]);
    expect(readinessProblems(draft)).toEqual(["account", "sign"]);
  });

  it("keeps signed amounts as one signed column", () => {
    const draft = draftFromPdf("p2", "card.pdf", {
      ok: true,
      pages: [
        {
          items: [
            at("Closing date 10/14/2026", 72, 740),
            ...row("10/02", "SYNTHETIC BOOKS", "19.99", 700),
            ...row("10/05", "PAYMENT THANK YOU", "-200.00", 685),
          ],
        },
      ],
    });
    expect(draft.mapping).toMatchObject({
      amountLayout: "signed",
      amountColumn: 2,
      directionColumn: null,
    });
  });

  it("turns a PDF that can't be used into a plain message", () => {
    const locked = draftFromPdf("p3", "locked.pdf", {
      ok: false,
      error: "password",
    });
    expect(locked).toMatchObject({ format: "pdf", fileError: "pdf_password" });
    expect(readinessProblems(locked)).toEqual(["file"]);
    expect(fileErrorMessage("pdf_password")).toContain("password-protected");

    const noYear = draftFromPdf("p4", "old.pdf", {
      ok: true,
      pages: [{ items: row("10/02", "SYNTHETIC GYM", "25.00", 700) }],
    });
    expect(noYear.fileError).toBe("pdf_no_year");
    expect(fileErrorMessage("pdf_no_year")).toContain("no year");
    expect(
      draftFromPdf("p5", "scan.pdf", { ok: true, pages: [{ items: [] }] })
        .fileError,
    ).toBe("pdf_no_text");
  });

  it("names a PDF row by its place among the rows read", () => {
    expect(
      rowErrorMessage({ line: 3, field: "date", reason: "invalid" }, "pdf"),
    ).toBe("Row 3: the date can't be read.");
  });
});

describe("feature flag", () => {
  it("is off unless the build turns it on", () => {
    const before = process.env.NEXT_PUBLIC_STATEMENT_ONBOARDING;
    delete process.env.NEXT_PUBLIC_STATEMENT_ONBOARDING;
    expect(isStatementOnboardingEnabled()).toBe(false);
    process.env.NEXT_PUBLIC_STATEMENT_ONBOARDING = "true";
    expect(isStatementOnboardingEnabled()).toBe(true);
    if (before === undefined)
      delete process.env.NEXT_PUBLIC_STATEMENT_ONBOARDING;
    else process.env.NEXT_PUBLIC_STATEMENT_ONBOARDING = before;
  });
});
