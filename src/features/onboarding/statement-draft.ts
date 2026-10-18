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

export interface StatementDraft {
  id: string;
  /** Shown on this screen only, so the user can tell files apart. Never sent. */
  fileLabel: string;
  accountId: string | null;
  header: string[];
  rows: CsvRow[];
  /** Rows the tokenizer left out (wrong number of cells), by line. */
  skippedLines: number[];
  fileError: CsvFileError | null;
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

/** A draft for a file that could not be used at all. */
export function failedDraft(
  id: string,
  fileLabel: string,
  error: CsvFileError,
): StatementDraft {
  return {
    id,
    fileLabel,
    accountId: null,
    header: [],
    rows: [],
    skippedLines: [],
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

  const suggestion = suggestMapping(parsed.header, parsed.rows);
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
    accountId: null,
    header: parsed.header,
    rows: parsed.rows,
    skippedLines: parsed.issues.map((issue) => issue.line),
    fileError: null,
    dateOrders: suggestion.dateOrders,
    mapping,
    signConfirmed: false,
    periodStart: "",
    periodEnd: "",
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

export function fileErrorMessage(error: CsvFileError): string {
  switch (error) {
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

export function rowErrorMessage(error: CsvRowError): string {
  const field = FIELD_NAMES[error.field];
  switch (error.reason) {
    case "missing":
      return `Line ${error.line}: no ${field}.`;
    case "invalid":
      return `Line ${error.line}: the ${field} can't be read.`;
    case "too_long":
      return `Line ${error.line}: the ${field} is too long.`;
    case "both_columns_filled":
      return `Line ${error.line}: both money out and money in are filled in.`;
    case "unknown_direction":
      return `Line ${error.line}: the direction isn't one of the values you entered.`;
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
