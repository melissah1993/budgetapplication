/**
 * RFC 4180 CSV tokenizer (ONB-2). Generic and non-financial: it turns text
 * into a header and rows of strings, and knows nothing about statements.
 *
 * Runs in the browser — a statement file never leaves the device
 * (privacy-architecture.md §3) — and on the server alike: no Node or DOM APIs.
 *
 * It never throws. Problems with the file as a whole come back as an error
 * code; problems with one row come back as an issue with its line number.
 * Neither carries cell values, so both are safe to show or to log.
 *
 * Handles: quoted fields containing the delimiter, line breaks, and `""`
 * escapes; a byte-order mark; CRLF, LF, and CR line endings; blank lines;
 * trailing empty cells past the header; comma, semicolon, or tab delimiters.
 * Cell text is never evaluated, so a cell starting with `=` is just text.
 */

export const CSV_MAX_CHARS = 5 * 1024 * 1024;
export const CSV_MAX_ROWS = 10_000;
export const CSV_MAX_COLUMNS = 50;
export const CSV_MAX_CELL_LENGTH = 1_000;

export type CsvDelimiter = "," | ";" | "\t";

export type CsvFileError =
  | "empty"
  | "binary"
  | "too_large"
  | "too_many_rows"
  | "too_many_columns"
  | "cell_too_long"
  | "unterminated_quote";

export interface CsvRow {
  /** 1-based line in the file where this record starts. */
  line: number;
  cells: string[];
}

export interface CsvRowIssue {
  line: number;
  kind: "column_count";
}

export type CsvParseResult =
  | {
      ok: true;
      delimiter: CsvDelimiter;
      header: string[];
      rows: CsvRow[];
      /** Rows left out, by line; their cells are not returned. */
      issues: CsvRowIssue[];
    }
  | { ok: false; error: CsvFileError; line?: number };

export interface CsvParseOptions {
  /** Detected from the first line when omitted. */
  delimiter?: CsvDelimiter;
  maxChars?: number;
  maxRows?: number;
}

/** The delimiter that appears most often outside quotes on the first line. */
export function detectDelimiter(text: string): CsvDelimiter {
  const counts: Record<CsvDelimiter, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === "\n" || char === "\r")) break;
    else if (!quoted && char in counts) counts[char as CsvDelimiter] += 1;
  }
  if (counts[";"] > counts[","] && counts[";"] >= counts["\t"]) return ";";
  if (counts["\t"] > counts[","] && counts["\t"] > counts[";"]) return "\t";
  return ",";
}

interface RawRecord {
  line: number;
  cells: string[];
}

type Tokenized =
  | { ok: true; records: RawRecord[] }
  | { ok: false; error: CsvFileError; line?: number };

function tokenize(
  text: string,
  delimiter: CsvDelimiter,
  maxRecords: number,
): Tokenized {
  const records: RawRecord[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let cellWasQuoted = false;
  let line = 1;
  let recordLine = 1;

  const endCell = (): CsvFileError | null => {
    if (cell.length > CSV_MAX_CELL_LENGTH) return "cell_too_long";
    cells.push(cellWasQuoted ? cell : cell.trim());
    cell = "";
    cellWasQuoted = false;
    if (cells.length > CSV_MAX_COLUMNS) return "too_many_columns";
    return null;
  };

  const endRecord = (): CsvFileError | null => {
    const error = endCell();
    if (error) return error;
    // A record of one empty cell is a blank line.
    if (!(cells.length === 1 && cells[0] === "")) {
      records.push({ line: recordLine, cells });
      if (records.length > maxRecords) return "too_many_rows";
    }
    cells = [];
    return null;
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;

    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        if (char === "\n" || (char === "\r" && text[i + 1] !== "\n")) {
          line += 1;
        }
        cell += char;
      }
      if (cell.length > CSV_MAX_CELL_LENGTH) {
        return { ok: false, error: "cell_too_long", line: recordLine };
      }
      continue;
    }

    if (char === '"' && cell.trim() === "") {
      // Opening quote; whitespace before it is not part of the value.
      quoted = true;
      cellWasQuoted = true;
      cell = "";
    } else if (char === delimiter) {
      const error = endCell();
      if (error) return { ok: false, error, line: recordLine };
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      const error = endRecord();
      if (error) return { ok: false, error, line: recordLine };
      line += 1;
      recordLine = line;
    } else {
      // Text after a closing quote ("ab"c) is kept as written.
      cell += char;
    }
  }

  if (quoted)
    return { ok: false, error: "unterminated_quote", line: recordLine };
  const error = endRecord();
  if (error) return { ok: false, error, line: recordLine };
  return { ok: true, records };
}

export function parseCsv(
  input: string,
  options: CsvParseOptions = {},
): CsvParseResult {
  const maxChars = options.maxChars ?? CSV_MAX_CHARS;
  const maxRows = options.maxRows ?? CSV_MAX_ROWS;

  if (input.length > maxChars) return { ok: false, error: "too_large" };
  if (input.includes("\u0000")) return { ok: false, error: "binary" };

  const text = input.startsWith("﻿") ? input.slice(1) : input;
  if (text.trim() === "") return { ok: false, error: "empty" };

  const delimiter = options.delimiter ?? detectDelimiter(text);
  // One extra record for the header.
  const tokenized = tokenize(text, delimiter, maxRows + 1);
  if (!tokenized.ok) return tokenized;

  const [headerRecord, ...dataRecords] = tokenized.records;
  if (!headerRecord) return { ok: false, error: "empty" };

  const header = headerRecord.cells.map((name, index) =>
    name === "" ? `Column ${index + 1}` : name,
  );

  const rows: CsvRow[] = [];
  const issues: CsvRowIssue[] = [];
  for (const record of dataRecords) {
    const cells = [...record.cells];
    // Many banks end every row with a delimiter; drop empty extras.
    while (cells.length > header.length && cells[cells.length - 1] === "") {
      cells.pop();
    }
    if (cells.length !== header.length) {
      issues.push({ line: record.line, kind: "column_count" });
      continue;
    }
    rows.push({ line: record.line, cells });
  }

  return { ok: true, delimiter, header, rows, issues };
}
