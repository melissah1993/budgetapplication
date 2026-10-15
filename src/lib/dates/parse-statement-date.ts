/**
 * Calendar dates as bank statements write them, read in a stated field
 * order, into ISO `YYYY-MM-DD`. No timezone shift: a statement date is the
 * bank's calendar date (statement-onboarding.md §6.3).
 *
 * The order is never guessed from one value. `detectDateOrders` lists the
 * orders under which every sample is a real date; when more than one fits
 * (`03/04/2026`), the user chooses.
 */

export type DateOrder = "ymd" | "mdy" | "dmy";

export const DATE_ORDERS: readonly DateOrder[] = ["ymd", "mdy", "dmy"];

const PARTS = /^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})$/;

function isRealDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}

function fullYear(text: string): number | null {
  if (text.length === 4) return Number(text);
  // Statements are recent: a two-digit year is in this century.
  if (text.length === 2) return 2000 + Number(text);
  return null;
}

/** The date part of "2026-09-01T00:00:00" or "09/01/2026 12:00 AM". */
function datePart(input: string): string {
  return input.trim().split(/[T\s]/, 1)[0] ?? "";
}

export function parseStatementDate(
  input: string,
  order: DateOrder,
): string | null {
  const match = PARTS.exec(datePart(input));
  if (!match) return null;
  const [, a, b, c] = match as unknown as [string, string, string, string];

  let yearText: string;
  let month: number;
  let day: number;
  if (order === "ymd") {
    if (a.length !== 4) return null;
    [yearText, month, day] = [a, Number(b), Number(c)];
  } else {
    if (a.length > 2) return null;
    yearText = c;
    [month, day] =
      order === "mdy" ? [Number(a), Number(b)] : [Number(b), Number(a)];
  }

  const year = fullYear(yearText);
  if (year === null || !isRealDate(year, month, day)) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** The orders under which every non-blank sample is a real date. */
export function detectDateOrders(samples: readonly string[]): DateOrder[] {
  const values = samples.filter((sample) => sample.trim() !== "");
  if (values.length === 0) return [];
  return DATE_ORDERS.filter((order) =>
    values.every((value) => parseStatementDate(value, order) !== null),
  );
}
