/**
 * CSV source adapter (ONB-3): a tokenized statement plus the user's column
 * mapping → canonical `IngestedTransaction` records. Runs in the browser;
 * nothing here sends or stores anything.
 *
 * The user states how the file is laid out — which columns, which way the
 * amounts are signed, which date order — and this applies it exactly. It
 * never guesses a sign or a date order on its own; `suggestMapping` only
 * proposes a starting point for the mapping screen.
 *
 * Row errors carry a line number, a field, and a reason code, never a cell
 * value, so they are safe to show, count, or log.
 */
import type { IngestedTransaction } from "@/domain/ingestion/types";
import type { CsvRow } from "@/lib/csv/parse-csv";
import {
  detectDateOrders,
  parseStatementDate,
  type DateOrder,
} from "@/lib/dates/parse-statement-date";
import { parseStatementAmount } from "@/lib/money/parse";

export const MAX_DESCRIPTION_LENGTH = 500;

/** How the amount columns say which way money moved. */
export type AmountMapping =
  /**
   * One signed column. Checking exports usually show money out as negative
   * (`outflowSign: "negative"`); many card exports show charges as positive
   * (`outflowSign: "positive"`).
   */
  | { kind: "signed"; column: number; outflowSign: "negative" | "positive" }
  /** Separate columns for money out and money in. */
  | { kind: "split"; outflowColumn: number; inflowColumn: number }
  /** An unsigned amount plus a column such as "Debit" / "Credit". */
  | {
      kind: "direction";
      amountColumn: number;
      directionColumn: number;
      /** Values (case-insensitive) meaning money out, e.g. "debit", "dr". */
      outflowValues: string[];
      /** Values meaning money in, e.g. "credit", "cr". */
      inflowValues: string[];
    };

export interface CsvMapping {
  dateColumn: number;
  dateOrder: DateOrder;
  /** One or more columns, joined with a space (some banks split payee and memo). */
  descriptionColumns: number[];
  amount: AmountMapping;
  /** Optional status column; rows whose status is a pending value are marked pending. */
  statusColumn: number | null;
  pendingValues: string[];
}

export type MappingError =
  | "column_out_of_range"
  | "column_used_twice"
  | "no_description_column"
  | "no_direction_values";

export type RowErrorField = "date" | "amount" | "description" | "direction";

export interface CsvRowError {
  line: number;
  field: RowErrorField;
  reason:
    | "missing"
    | "invalid"
    | "too_long"
    | "both_columns_filled"
    | "unknown_direction";
}

export interface AdaptedTransaction {
  /** The file line, for showing the row back to the user. */
  line: number;
  transaction: IngestedTransaction;
}

export interface CsvAdaptResult {
  transactions: AdaptedTransaction[];
  errors: CsvRowError[];
  /** Rows with a zero amount (authorizations, notices); not transactions. */
  skippedZero: number;
  /** First and last transaction dates, the default statement period. */
  firstDate: string | null;
  lastDate: string | null;
}

function amountColumns(amount: AmountMapping): number[] {
  switch (amount.kind) {
    case "signed":
      return [amount.column];
    case "split":
      return [amount.outflowColumn, amount.inflowColumn];
    case "direction":
      return [amount.amountColumn, amount.directionColumn];
  }
}

/** Problems with the mapping itself, before any row is read. */
export function mappingErrors(
  mapping: CsvMapping,
  columnCount: number,
): MappingError[] {
  const errors = new Set<MappingError>();
  if (mapping.descriptionColumns.length === 0) {
    errors.add("no_description_column");
  }
  if (
    mapping.amount.kind === "direction" &&
    (mapping.amount.outflowValues.length === 0 ||
      mapping.amount.inflowValues.length === 0)
  ) {
    errors.add("no_direction_values");
  }

  const used = [
    mapping.dateColumn,
    ...mapping.descriptionColumns,
    ...amountColumns(mapping.amount),
    ...(mapping.statusColumn === null ? [] : [mapping.statusColumn]),
  ];
  if (used.some((c) => !Number.isInteger(c) || c < 0 || c >= columnCount)) {
    errors.add("column_out_of_range");
  }
  if (new Set(used).size !== used.length) errors.add("column_used_twice");
  return [...errors];
}

const normalizeToken = (value: string) => value.trim().toLowerCase();

type Signed = { ok: true; cents: bigint } | { ok: false; error: CsvRowError };

function signedAmount(row: CsvRow, amount: AmountMapping): Signed {
  const fail = (
    reason: CsvRowError["reason"],
    field: RowErrorField = "amount",
  ): Signed => ({ ok: false, error: { line: row.line, field, reason } });
  const cell = (index: number) => row.cells[index] ?? "";

  switch (amount.kind) {
    case "signed": {
      const text = cell(amount.column);
      if (text.trim() === "") return fail("missing");
      const value = parseStatementAmount(text);
      if (value === null) return fail("invalid");
      // Normalize to "negative means money out".
      return {
        ok: true,
        cents: amount.outflowSign === "negative" ? value : -value,
      };
    }
    case "split": {
      const outText = cell(amount.outflowColumn).trim();
      const inText = cell(amount.inflowColumn).trim();
      const out = outText === "" ? 0n : parseStatementAmount(outText);
      const inn = inText === "" ? 0n : parseStatementAmount(inText);
      if (out === null || inn === null) return fail("invalid");
      // Some banks print money out as a negative number in its own column.
      const outAbs = out < 0n ? -out : out;
      const inAbs = inn < 0n ? -inn : inn;
      if (outAbs !== 0n && inAbs !== 0n) return fail("both_columns_filled");
      if (outText === "" && inText === "") return fail("missing");
      return { ok: true, cents: inAbs - outAbs };
    }
    case "direction": {
      const text = cell(amount.amountColumn);
      if (text.trim() === "") return fail("missing");
      const value = parseStatementAmount(text);
      if (value === null) return fail("invalid");
      const magnitude = value < 0n ? -value : value;
      const direction = normalizeToken(cell(amount.directionColumn));
      if (amount.outflowValues.map(normalizeToken).includes(direction)) {
        return { ok: true, cents: -magnitude };
      }
      if (amount.inflowValues.map(normalizeToken).includes(direction)) {
        return { ok: true, cents: magnitude };
      }
      return fail(
        direction === "" ? "missing" : "unknown_direction",
        "direction",
      );
    }
  }
}

/**
 * Applies a valid mapping to tokenized rows. Call `mappingErrors` first; rows
 * that cannot be read come back as errors and are left out.
 */
export function adaptCsvRows(
  rows: readonly CsvRow[],
  mapping: CsvMapping,
  accountId: string,
): CsvAdaptResult {
  const transactions: AdaptedTransaction[] = [];
  const errors: CsvRowError[] = [];
  let skippedZero = 0;
  let firstDate: string | null = null;
  let lastDate: string | null = null;
  const pendingValues = mapping.pendingValues.map(normalizeToken);

  for (const row of rows) {
    const dateText = row.cells[mapping.dateColumn] ?? "";
    const occurredOn =
      dateText.trim() === ""
        ? null
        : parseStatementDate(dateText, mapping.dateOrder);
    if (occurredOn === null) {
      errors.push({
        line: row.line,
        field: "date",
        reason: dateText.trim() === "" ? "missing" : "invalid",
      });
      continue;
    }

    const description = mapping.descriptionColumns
      .map((index) => (row.cells[index] ?? "").trim())
      .filter((part) => part !== "")
      .join(" ");
    if (description === "") {
      errors.push({ line: row.line, field: "description", reason: "missing" });
      continue;
    }
    if (description.length > MAX_DESCRIPTION_LENGTH) {
      errors.push({ line: row.line, field: "description", reason: "too_long" });
      continue;
    }

    const amount = signedAmount(row, mapping.amount);
    if (!amount.ok) {
      errors.push(amount.error);
      continue;
    }
    if (amount.cents === 0n) {
      skippedZero += 1;
      continue;
    }

    const status =
      mapping.statusColumn === null
        ? ""
        : normalizeToken(row.cells[mapping.statusColumn] ?? "");

    transactions.push({
      line: row.line,
      transaction: {
        accountId,
        source: "csv",
        externalId: null,
        occurredOn,
        amountCents: amount.cents < 0n ? -amount.cents : amount.cents,
        direction: amount.cents < 0n ? "outflow" : "inflow",
        rawDescription: description,
        pending: status !== "" && pendingValues.includes(status),
      },
    });
    if (firstDate === null || occurredOn < firstDate) firstDate = occurredOn;
    if (lastDate === null || occurredOn > lastDate) lastDate = occurredOn;
  }

  return { transactions, errors, skippedZero, firstDate, lastDate };
}

// ---------------------------------------------------------------------------
// Suggestions for the mapping screen. A starting point the user confirms;
// never applied without them.
// ---------------------------------------------------------------------------

export interface MappingSuggestion {
  dateColumn: number | null;
  /** Orders under which every sampled date parses; more than one means ask. */
  dateOrders: DateOrder[];
  descriptionColumns: number[];
  amount:
    | { kind: "signed"; column: number }
    | { kind: "split"; outflowColumn: number; inflowColumn: number }
    | null;
  statusColumn: number | null;
}

const HEADER_PATTERNS = {
  date: /^(transaction |trans\.? |posted |posting )?date$|^date posted$/i,
  description:
    /^(description|payee|merchant|name|details|transaction description|memo)$/i,
  amount: /^(amount|transaction amount)$/i,
  outflow: /^(debit|debits|withdrawal|withdrawals|money out|charge|charges)$/i,
  inflow: /^(credit|credits|deposit|deposits|money in|payment|payments)$/i,
  status: /^(status|transaction status)$/i,
};

function findColumn(header: readonly string[], pattern: RegExp): number | null {
  const index = header.findIndex((name) => pattern.test(name.trim()));
  return index === -1 ? null : index;
}

export function suggestMapping(
  header: readonly string[],
  rows: readonly CsvRow[],
): MappingSuggestion {
  const dateColumn = findColumn(header, HEADER_PATTERNS.date);
  const samples =
    dateColumn === null
      ? []
      : rows.slice(0, 200).map((row) => row.cells[dateColumn] ?? "");

  const amountColumn = findColumn(header, HEADER_PATTERNS.amount);
  const outflowColumn = findColumn(header, HEADER_PATTERNS.outflow);
  const inflowColumn = findColumn(header, HEADER_PATTERNS.inflow);
  const amount =
    amountColumn !== null
      ? { kind: "signed" as const, column: amountColumn }
      : outflowColumn !== null && inflowColumn !== null
        ? { kind: "split" as const, outflowColumn, inflowColumn }
        : null;

  const descriptionColumns = header
    .map((name, index) =>
      HEADER_PATTERNS.description.test(name.trim()) ? index : -1,
    )
    .filter((index) => index !== -1);

  return {
    dateColumn,
    dateOrders: detectDateOrders(samples),
    descriptionColumns,
    amount,
    statusColumn: findColumn(header, HEADER_PATTERNS.status),
  };
}
