/**
 * One statement being mapped in the browser (ONB-10; statement-onboarding.md
 * §5 step 4). Everything here runs on the user's device and lives in memory
 * only: the file's text, its rows, and its name are never stored or sent
 * (privacy-architecture.md §3; rules.md Security #13, #14).
 *
 * Pure functions over a draft, so the screens stay thin and testable.
 */
import {
  adaptCsvRows,
  mappingErrors,
  suggestMapping,
  type CsvAdaptResult,
  type CsvMapping,
  type CsvRowError,
  type MappingError,
} from "@/features/imports/csv-adapter";
import {
  CSV_MAX_CHARS,
  parseCsv,
  type CsvFileError,
  type CsvRow,
} from "@/lib/csv/parse-csv";
import type { DateOrder } from "@/lib/dates/parse-statement-date";
import type { PdfReadResult } from "@/lib/pdf/read-pdf-text";
import { statementTableFromPdf } from "@/features/imports/pdf-statement-table";

export type AmountLayout = "signed" | "split" | "direction";

/** The mapping as the form edits it; `toCsvMapping` turns it into the adapter's. */
export interface MappingDraft {
  dateColumn: number | null;
  dateOrder: DateOrder | null;
  descriptionColumns: number[];
  amountLayout: AmountLayout;
  amountColumn: number | null;
  /** Signed layout: how money out is written. */
  outflowSign: "negative" | "positive";
  outflowColumn: number | null;
  inflowColumn: number | null;
  directionColumn: number | null;
  /** Comma-separated values meaning money out / in, for the direction layout. */
  outflowValues: string;
  inflowValues: string;
  statusColumn: number | null;
}

/** Why a chosen file can't be used. PDF problems are their own codes. */
export type StatementFileError =
  | CsvFileError
  | "pdf_too_large"
  | "pdf_password"
  | "pdf_unreadable"
  | "pdf_too_many_pages"
  | "pdf_no_text"
  | "pdf_no_rows"
  | "pdf_no_year";

export interface StatementDraft {
  id: string;
  /** Shown on this screen only, so the user can tell files apart. Never sent. */
  fileLabel: string;
  /** A PDF is read into the same header and rows a CSV gives. */
  format: "csv" | "pdf";
  accountId: string | null;
  header: string[];
  rows: CsvRow[];
  /** Rows the tokenizer left out (wrong number of cells), by line. */
  skippedLines: number[];
  /** PDF lines that start with a date but have no amount; not read. */
  leftOutLines: number;
  fileError: StatementFileError | null;
  /** Date orders every sampled date fits; more than one means ask. */
  dateOrders: DateOrder[];
  mapping: MappingDraft;
  /** The user confirmed the sample rows read the right way round. */
  signConfirmed: boolean;
  /** The statement period, YYYY-MM-DD; defaults to the first and last dates. */
  periodStart: string;
  periodEnd: string;
}

export const EMPTY_MAPPING: MappingDraft = {
  dateColumn: null,
  dateOrder: null,
  descriptionColumns: [],
  amountLayout: "signed",
  amountColumn: null,
  outflowSign: "negative",
  outflowColumn: null,
  inflowColumn: null,
  directionColumn: null,
  outflowValues: "debit, dr",
  inflowValues: "credit, cr",
  statusColumn: null,
};

/** Larger files are refused before they are read. */
export const MAX_FILE_BYTES = CSV_MAX_CHARS;
export { PDF_MAX_BYTES } from "@/lib/pdf/read-pdf-text";

/** A draft for a file that could not be used at all. */
export function failedDraft(
  id: string,
  fileLabel: string,
  error: StatementFileError,
  format: StatementDraft["format"] = "csv",
): StatementDraft {
  return {
    id,
    fileLabel,
    format,
    accountId: null,
    header: [],
    rows: [],
    skippedLines: [],
    leftOutLines: 0,
    fileError: error,
    dateOrders: [],
    mapping: EMPTY_MAPPING,
    signConfirmed: false,
    periodStart: "",
    periodEnd: "",
  };
}

/** Reads a file's text into a draft, with a suggested mapping to confirm. */
export function draftFromText(
  id: string,
  fileLabel: string,
  text: string,
): StatementDraft {
  const parsed = parseCsv(text);
  if (!parsed.ok) return failedDraft(id, fileLabel, parsed.error);
  return draftFromTable(id, fileLabel, "csv", parsed.header, parsed.rows, {
    skippedLines: parsed.issues.map((issue) => issue.line),
    leftOutLines: 0,
  });
}

const PDF_READ_ERRORS = {
  password: "pdf_password",
  unreadable: "pdf_unreadable",
  too_many_pages: "pdf_too_many_pages",
} as const;

const PDF_TABLE_ERRORS = {
  no_text: "pdf_no_text",
  no_rows: "pdf_no_rows",
  no_year: "pdf_no_year",
  too_many_rows: "too_many_rows",
} as const;

/**
 * A PDF's text, read into the same header and rows a CSV gives. When every
 * amount is unsigned and the statement's headings say the direction, the
 * headings are proposed as the direction; the user still confirms the sign.
 */
export function draftFromPdf(
  id: string,
  fileLabel: string,
  read: PdfReadResult,
): StatementDraft {
  if (!read.ok) {
    return failedDraft(id, fileLabel, PDF_READ_ERRORS[read.error], "pdf");
  }
  const table = statementTableFromPdf(read.pages);
  if (!table.ok) {
    return failedDraft(id, fileLabel, PDF_TABLE_ERRORS[table.error], "pdf");
  }
  const draft = draftFromTable(
    id,
    fileLabel,
    "pdf",
    table.header,
    table.rows,
    { skippedLines: [], leftOutLines: table.leftOut },
    // The printed period, so a full month counts as full; the user can change it.
    table.period,
  );
  const directions = sectionDirections(draft);
  return directions ? updateMapping(draft, directions) : draft;
}

const INFLOW_SECTION =
  /deposit|credit|addition|refund|interest paid|interest earned|incoming/i;
const OUTFLOW_SECTION =
  /withdrawal|debit|purchase|\bchecks?\b|\bfees?\b|charge|subtraction|outgoing|\batm\b|cash advance/i;

/**
 * Section headings as the direction, when the suggested amount column is
 * all unsigned and every heading reads as money in or out. Money in is
 * tested first: "Payments and other credits" on a card is money in.
 * "Payments" alone is money out of checking but money into a card, so it is
 * never guessed; the user enters it.
 */
function sectionDirections(
  draft: StatementDraft,
): Partial<MappingDraft> | null {
  const section = draft.header.indexOf("Section");
  const amount = draft.mapping.amountColumn;
  if (section === -1 || draft.mapping.amountLayout !== "signed") return null;
  if (amount === null) return null;
  const signed = draft.rows.some((row) =>
    /^[-(]|-$/.test((row.cells[amount] ?? "").trim()),
  );
  if (signed) return null;
  const outflow: string[] = [];
  const inflow: string[] = [];
  for (const name of new Set(draft.rows.map((row) => row.cells[section]!))) {
    if (INFLOW_SECTION.test(name)) inflow.push(name);
    else if (OUTFLOW_SECTION.test(name)) outflow.push(name);
    else return null;
  }
  if (outflow.length === 0 || inflow.length === 0) return null;
  return {
    amountLayout: "direction",
    directionColumn: section,
    outflowValues: outflow.join(", "),
    inflowValues: inflow.join(", "),
  };
}

function draftFromTable(
  id: string,
  fileLabel: string,
  format: StatementDraft["format"],
  header: string[],
  rows: CsvRow[],
  left: { skippedLines: number[]; leftOutLines: number },
  period: { start: string; end: string } | null = null,
): StatementDraft {
  const suggestion = suggestMapping(header, rows);
  const mapping: MappingDraft = {
    ...EMPTY_MAPPING,
    dateColumn: suggestion.dateColumn,
    dateOrder:
      suggestion.dateOrders.length === 1 ? suggestion.dateOrders[0]! : null,
    descriptionColumns: suggestion.descriptionColumns,
    statusColumn: suggestion.statusColumn,
    ...(suggestion.amount?.kind === "signed"
      ? {
          amountLayout: "signed" as const,
          amountColumn: suggestion.amount.column,
        }
      : suggestion.amount?.kind === "split"
        ? {
            amountLayout: "split" as const,
            outflowColumn: suggestion.amount.outflowColumn,
            inflowColumn: suggestion.amount.inflowColumn,
          }
        : {}),
  };

  const draft: StatementDraft = {
    id,
    fileLabel,
    format,
    accountId: null,
    header,
    rows,
    ...left,
    fileError: null,
    dateOrders: suggestion.dateOrders,
    mapping,
    signConfirmed: false,
    periodStart: period?.start ?? "",
    periodEnd: period?.end ?? "",
  };
  return withDefaultPeriod(draft);
}

function splitValues(text: string): string[] {
  return text
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value !== "");
}

/** The adapter's mapping, or null while a required choice is missing. */
export function toCsvMapping(mapping: MappingDraft): CsvMapping | null {
  if (mapping.dateColumn === null || mapping.dateOrder === null) return null;
  let amount: CsvMapping["amount"];
  if (mapping.amountLayout === "signed") {
    if (mapping.amountColumn === null) return null;
    amount = {
      kind: "signed",
      column: mapping.amountColumn,
      outflowSign: mapping.outflowSign,
    };
  } else if (mapping.amountLayout === "split") {
    if (mapping.outflowColumn === null || mapping.inflowColumn === null)
      return null;
    amount = {
      kind: "split",
      outflowColumn: mapping.outflowColumn,
      inflowColumn: mapping.inflowColumn,
    };
  } else {
    if (mapping.amountColumn === null || mapping.directionColumn === null)
      return null;
    amount = {
      kind: "direction",
      amountColumn: mapping.amountColumn,
      directionColumn: mapping.directionColumn,
      outflowValues: splitValues(mapping.outflowValues),
      inflowValues: splitValues(mapping.inflowValues),
    };
  }
  return {
    dateColumn: mapping.dateColumn,
    dateOrder: mapping.dateOrder,
    descriptionColumns: mapping.descriptionColumns,
    amount,
    statusColumn: mapping.statusColumn,
    pendingValues: ["pending"],
  };
}

export interface StatementPreview {
  /** Choices still missing before rows can be read. */
  incomplete: boolean;
  mappingErrors: MappingError[];
  result: CsvAdaptResult | null;
}

export function previewStatement(draft: StatementDraft): StatementPreview {
  if (draft.fileError)
    return { incomplete: true, mappingErrors: [], result: null };
  const mapping = toCsvMapping(draft.mapping);
  if (!mapping) return { incomplete: true, mappingErrors: [], result: null };
  const errors = mappingErrors(mapping, draft.header.length);
  if (errors.length > 0)
    return { incomplete: false, mappingErrors: errors, result: null };
  return {
    incomplete: false,
    mappingErrors: [],
    // The account is filled in when the statement is used; it does not
    // change how rows are read.
    result: adaptCsvRows(draft.rows, mapping, draft.accountId ?? ""),
  };
}

/** Sets the period to the first and last dates the mapping reads, if unset. */
export function withDefaultPeriod(draft: StatementDraft): StatementDraft {
  if (draft.periodStart && draft.periodEnd) return draft;
  const result = previewStatement(draft).result;
  if (!result?.firstDate || !result.lastDate) return draft;
  return {
    ...draft,
    periodStart: draft.periodStart || result.firstDate,
    periodEnd: draft.periodEnd || result.lastDate,
  };
}

/** Applies a mapping change; any change asks for the sign to be confirmed again. */
export function updateMapping(
  draft: StatementDraft,
  patch: Partial<MappingDraft>,
): StatementDraft {
  return withDefaultPeriod({
    ...draft,
    mapping: { ...draft.mapping, ...patch },
    signConfirmed: false,
  });
}

/**
 * The flipped sign convention, for "No, these are the wrong way round".
 * Signed amounts flip; split columns swap.
 */
export function flipSign(draft: StatementDraft): StatementDraft {
  const m = draft.mapping;
  if (m.amountLayout === "signed") {
    return updateMapping(draft, {
      outflowSign: m.outflowSign === "negative" ? "positive" : "negative",
    });
  }
  if (m.amountLayout === "split") {
    return updateMapping(draft, {
      outflowColumn: m.inflowColumn,
      inflowColumn: m.outflowColumn,
    });
  }
  return updateMapping(draft, {
    outflowValues: m.inflowValues,
    inflowValues: m.outflowValues,
  });
}

export type ReadinessProblem =
  "file" | "account" | "mapping" | "date_order" | "sign" | "period" | "no_rows";

/** What still stands between this statement and the next step. */
export function readinessProblems(draft: StatementDraft): ReadinessProblem[] {
  if (draft.fileError) return ["file"];
  const problems: ReadinessProblem[] = [];
  if (!draft.accountId) problems.push("account");
  if (draft.mapping.dateOrder === null && draft.mapping.dateColumn !== null) {
    problems.push("date_order");
  }
  const preview = previewStatement(draft);
  if (preview.incomplete || preview.mappingErrors.length > 0) {
    if (!problems.includes("date_order")) problems.push("mapping");
    return problems;
  }
  if (!preview.result || preview.result.transactions.length === 0) {
    problems.push("no_rows");
    return problems;
  }
  if (!draft.signConfirmed) problems.push("sign");
  if (
    !draft.periodStart ||
    !draft.periodEnd ||
    draft.periodStart > draft.periodEnd
  ) {
    problems.push("period");
  }
  return problems;
}

// --- Messages: plain language, never a cell value ------------------------------

export function fileErrorMessage(error: StatementFileError): string {
  switch (error) {
    case "pdf_too_large":
      return "This PDF is larger than 10 MB. Download a single statement and try again.";
    case "pdf_password":
      return "This PDF is password-protected. Save a copy without a password, or download the statement as CSV.";
    case "pdf_unreadable":
      return "This PDF can't be opened. It may be damaged, or not a PDF.";
    case "pdf_too_many_pages":
      return "This PDF has more than 60 pages. Download one statement at a time.";
    case "pdf_no_text":
      return "This PDF has no text to read. It may be a scan or photo; download the statement from your bank's website instead.";
    case "pdf_no_rows":
      return "No transactions were found in this PDF. Transactions are read from lines that start with a date and end with an amount; try your bank's CSV download instead.";
    case "pdf_no_year":
      return "The dates in this PDF have no year, and no statement period with a year was found.";
    case "empty":
      return "This file has no rows.";
    case "binary":
      return "This doesn't look like a CSV file. Export the statement as CSV and try again.";
    case "too_large":
      return "This file is larger than 5 MB. Export a shorter date range.";
    case "too_many_rows":
      return "This file has more than 10,000 rows. Export a shorter date range.";
    case "too_many_columns":
      return "This file has more than 50 columns, so it can't be a statement export.";
    case "cell_too_long":
      return "A cell in this file is longer than 1,000 characters, so it can't be read safely.";
    case "unterminated_quote":
      return "This file has an opening quote with no closing quote, so its rows can't be read.";
  }
}

export function mappingErrorMessage(error: MappingError): string {
  switch (error) {
    case "column_out_of_range":
      return "A chosen column isn't in this file.";
    case "column_used_twice":
      return "Each column can be used for one thing only.";
    case "no_description_column":
      return "Choose at least one description column.";
    case "no_direction_values":
      return "Enter the values that mean money out and money in.";
  }
}

const FIELD_NAMES: Record<CsvRowError["field"], string> = {
  date: "date",
  amount: "amount",
  description: "description",
  direction: "direction",
};

/** A CSV row is named by its file line; a PDF row by its place among the rows read. */
export function rowErrorMessage(
  error: CsvRowError,
  format: StatementDraft["format"] = "csv",
): string {
  const field = FIELD_NAMES[error.field];
  const where = `${format === "pdf" ? "Row" : "Line"} ${error.line}`;
  switch (error.reason) {
    case "missing":
      return `${where}: no ${field}.`;
    case "invalid":
      return `${where}: the ${field} can't be read.`;
    case "too_long":
      return `${where}: the ${field} is too long.`;
    case "both_columns_filled":
      return `${where}: both money out and money in are filled in.`;
    case "unknown_direction":
      return `${where}: the direction isn't one of the values you entered.`;
  }
}

export const READINESS_MESSAGES: Record<ReadinessProblem, string> = {
  file: "This file can't be used.",
  account: "Choose the account this statement is from.",
  mapping: "Finish matching the columns.",
  date_order: "Choose how dates are written.",
  sign: "Confirm the sample rows read the right way round.",
  period: "Check the statement period.",
  no_rows: "No transactions could be read with these choices.",
};
