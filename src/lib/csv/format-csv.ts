/**
 * CSV for downloads (privacy-architecture.md §8). Generic and non-financial.
 *
 * A cell that starts with `=`, `+`, `-`, `@`, a tab, or a carriage return is
 * prefixed with a single quote. A spreadsheet then keeps the text instead of
 * evaluating it. The prefix is part of the cell, inside any quotes.
 */

const FORMULA_START = /^[=+\-@\t\r]/;

/** One CSV field, quoted when it contains a comma, quote, or line break. */
export function csvCell(value: string): string {
  let text = value;
  if (FORMULA_START.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

/**
 * RFC 4180 text. Columns are the sorted union of keys. An empty row set is
 * an empty file, because there is no header to write.
 */
export function rowsToCsv(rows: readonly Record<string, unknown>[]): string {
  const columns = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) columns.add(key);
  }
  const header = [...columns].sort();
  if (header.length === 0) return "";

  const lines = [header.map((key) => csvCell(key)).join(",")];
  for (const row of rows) {
    lines.push(header.map((key) => csvCell(cellText(row[key]))).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}
