/**
 * PDF source adapter, first half: the positioned text of a statement PDF →
 * the same header and rows a CSV file gives, so the column mapping, sample
 * check, duplicate check, and commit are shared with CSV (statement-onboarding.md
 * §2; privacy-architecture.md §3 "PDF"). Runs in the browser; nothing here
 * sends or stores anything, and nothing here knows which bank wrote the file.
 *
 * A transaction line starts with a date and ends with one or more amounts.
 * Amounts are put in columns by where they sit on the page, a column is named
 * from the heading printed above it, and the heading of the part of the
 * statement a line is in ("Deposits", "Withdrawals") becomes a Section column,
 * because some statements print every amount unsigned and say the direction
 * only there. The user still matches the columns and confirms the sign.
 *
 * Statements often print dates without a year. The year comes from the
 * statement period printed on the document; a date after the period's end
 * belongs to the year before. A document with neither is refused.
 *
 * Read only as a table: a description that wraps onto a second line keeps its
 * first line, and a line that does not start with a date (a check listed by
 * number) is not read. Lines that start with a date but have no amount are
 * counted, so the user can be told some were left out.
 *
 * Errors carry a code, never text from the file.
 */
import { CSV_MAX_ROWS, type CsvRow } from "@/lib/csv/parse-csv";
import type { PdfPageText, PdfTextItem } from "@/lib/pdf/read-pdf-text";

export type PdfTableError = "no_text" | "no_rows" | "no_year" | "too_many_rows";

export type PdfTableResult =
  | {
      ok: true;
      header: string[];
      rows: CsvRow[];
      /** Lines that start with a date but have no amount; not read. */
      leftOut: number;
      /** The statement period as printed, YYYY-MM-DD, when one line gives both ends. */
      period: { start: string; end: string } | null;
    }
  | { ok: false; error: PdfTableError };

interface Word {
  text: string;
  x: number;
  xEnd: number;
}

interface Line {
  page: number;
  words: Word[];
  text: string;
}

interface DateToken {
  month: number;
  day: number;
  year: number | null;
  /** How to write it back with a year: numeric dates keep their order. */
  numeric: { first: string; second: string; separator: string } | null;
  text: string;
}

interface TransactionLine {
  line: Line;
  date: DateToken;
  secondDate: DateToken | null;
  description: string;
  amounts: { text: string; xEnd: number }[];
  section: string;
}

/** Lines closer than this (in PDF points) are one line. */
const LINE_TOLERANCE = 2.5;
/** Pieces of a word drawn separately sit closer than this. */
const WORD_JOIN_GAP = 0.8;
/** Words further apart than this are separate cells of a heading row. */
const SEGMENT_GAP = 6;
/** Right edges of amounts in one column fall within this of each other. */
const COLUMN_TOLERANCE = 12;
const MAX_SECTION_LENGTH = 60;
const MAX_AMOUNT_COLUMNS = 4;

const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

const NUMERIC_DATE = /^(\d{1,2})([/.-])(\d{1,2})(?:\2(\d{2}|\d{4}))?$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_WORD = /^([a-z]{3,9})\.?$/i;
const DAY_WORD = /^(\d{1,2}),?$/;
const YEAR_WORD = /^(\d{4})$/;
// Exactly two decimals, so a store number or "1.5%" is never an amount.
const AMOUNT =
  /^\(?[+-]?\$?[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}\)?-?(?:CR|DR)?$/i;
const CREDIT_DEBIT = /^(CR|DR)$/i;
const SUMMARY =
  /^(?:(?:beginning|ending|opening|closing|previous|new|starting)\s+balance|balance\s+(?:forward|brought forward)|totals?\b\s*(?:$|:|deposits|withdrawals|credits|debits|fees|interest|payments|purchases|charges|checks|for\b|this\b))/i;
const PERIOD_LABEL = /statement|closing|period|through|ending|opening/i;
const PAGE_NUMBER = /\bpage\s+\d+/i;
const CONTINUED = /[\s,(-]*\(?continued\)?\s*$/i;
const HEADING_TEXT = /^[A-Za-z][A-Za-z .&'/-]*$/;

function monthFromWord(word: string): number | null {
  const match = MONTH_WORD.exec(word);
  if (!match) return null;
  const index = MONTHS.indexOf(match[1]!.slice(0, 3).toLowerCase());
  if (index === -1) return null;
  const full = match[1]!.toLowerCase();
  // "Sept" and full names; not words that merely start like a month.
  const names = [
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
  ];
  if (full.length > 3 && !names[index]!.startsWith(full)) return null;
  return index + 1;
}

function isRealDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function fullYear(text: string): number {
  return text.length === 2 ? 2000 + Number(text) : Number(text);
}

/** A date at `words[start]`, and how many words it took. */
function readDate(
  words: readonly Word[],
  start: number,
): { date: DateToken; used: number } | null {
  const first = words[start]?.text;
  if (first === undefined) return null;

  const iso = ISO_DATE.exec(first);
  if (iso) {
    const [year, month, day] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
    if (!isRealDate(year, month, day)) return null;
    return {
      date: { month, day, year, numeric: null, text: first },
      used: 1,
    };
  }

  const numeric = NUMERIC_DATE.exec(first);
  if (numeric) {
    const [a, separator, b, yearText] = [
      numeric[1]!,
      numeric[2]!,
      numeric[3]!,
      numeric[4],
    ];
    // Month first unless that cannot be a date; the user confirms the order.
    let [month, day] = [Number(a), Number(b)];
    if (month > 12) [month, day] = [day, month];
    const year = yearText === undefined ? null : fullYear(yearText);
    if (!isRealDate(year ?? 2000, month, day)) return null;
    return {
      date: {
        month,
        day,
        year,
        numeric: { first: a, second: b, separator },
        text: first,
      },
      used: 1,
    };
  }

  // "Oct 14", "Oct 14, 2026", "14 Oct", "14 Oct 2026".
  const second = words[start + 1]?.text;
  const third = words[start + 2]?.text;
  if (second === undefined) return null;
  let month = monthFromWord(first);
  let dayMatch = DAY_WORD.exec(second);
  let used = 2;
  if (month === null || !dayMatch) {
    dayMatch = DAY_WORD.exec(first);
    month = monthFromWord(second);
    if (month === null || !dayMatch) return null;
  }
  const day = Number(dayMatch[1]);
  const yearMatch = third === undefined ? null : YEAR_WORD.exec(third);
  const year = yearMatch ? Number(yearMatch[1]) : null;
  if (yearMatch) used = 3;
  if (!isRealDate(year ?? 2000, month, day)) return null;
  const text = words
    .slice(start, start + used)
    .map((w) => w.text)
    .join(" ");
  return { date: { month, day, year, numeric: null, text }, used };
}

function toWords(items: readonly PdfTextItem[]): Word[] {
  const words: Word[] = [];
  let previousEnd = Number.NEGATIVE_INFINITY;
  let previousEndedInSpace = true;
  for (const item of [...items].sort((a, b) => a.x - b.x)) {
    const text = item.text;
    const charWidth = text.length > 0 ? item.width / text.length : 0;
    const pattern = /\S+/g;
    let match: RegExpExecArray | null;
    let firstInItem = true;
    while ((match = pattern.exec(text)) !== null) {
      const x = item.x + match.index * charWidth;
      const xEnd = x + match[0].length * charWidth;
      const last = words[words.length - 1];
      // A word split across two drawn runs is one word.
      if (
        firstInItem &&
        match.index === 0 &&
        last &&
        !previousEndedInSpace &&
        x - previousEnd < WORD_JOIN_GAP
      ) {
        last.text += match[0];
        last.xEnd = xEnd;
      } else {
        words.push({ text: match[0], x, xEnd });
      }
      firstInItem = false;
    }
    if (text.trim() !== "") {
      previousEnd = item.x + item.width;
      previousEndedInSpace = /\s$/.test(text);
    }
  }
  return words;
}

function toLines(pages: readonly PdfPageText[]): Line[] {
  const lines: Line[] = [];
  pages.forEach((page, pageIndex) => {
    const items = page.items
      .filter((item) => item.text.trim() !== "")
      .sort((a, b) => b.y - a.y || a.x - b.x);
    let group: PdfTextItem[] = [];
    let groupY = Number.NaN;
    const flush = () => {
      if (group.length === 0) return;
      const words = toWords(group);
      if (words.length > 0) {
        lines.push({
          page: pageIndex,
          words,
          text: words.map((w) => w.text).join(" "),
        });
      }
      group = [];
    };
    for (const item of items) {
      if (group.length > 0 && Math.abs(item.y - groupY) > LINE_TOLERANCE) {
        flush();
      }
      if (group.length === 0) groupY = item.y;
      group.push(item);
    }
    flush();
  });
  return lines;
}

/** Amount words at the end of a line, last first; a separate CR/DR joins its amount. */
function trailingAmounts(words: readonly Word[], from: number) {
  const amounts: { text: string; xEnd: number }[] = [];
  let end = words.length;
  while (end > from && amounts.length < MAX_AMOUNT_COLUMNS) {
    let word = words[end - 1]!;
    let text = word.text;
    const xEnd = word.xEnd;
    let used = 1;
    if (CREDIT_DEBIT.test(text) && end - 1 > from) {
      word = words[end - 2]!;
      text = `${word.text}${text}`;
      used = 2;
    }
    if (!AMOUNT.test(text)) break;
    // "$ 12.34" drawn as two words.
    if (words[end - used - 1]?.text === "$" && end - used - 1 > from) used += 1;
    amounts.unshift({ text, xEnd });
    end -= used;
  }
  return { amounts, end };
}

/** CR means credit (a negative amount on the statement), DR a debit. */
function normalizeAmount(text: string): string {
  const suffix = /(CR|DR)$/i.exec(text);
  if (!suffix) return text;
  const number = text.slice(0, -2).replace(/^[+]/, "");
  if (suffix[1]!.toUpperCase() === "DR") return number;
  return number.startsWith("-") || number.startsWith("(")
    ? number
    : `-${number}`;
}

function hasLetter(text: string): boolean {
  return /[A-Za-z]/.test(text);
}

function anyAmount(words: readonly Word[]): boolean {
  return words.some((w) => AMOUNT.test(w.text));
}

/** Digits aside, so "Page 2 of 3" matches "Page 3 of 3". */
function boilerplateKey(line: Line): string {
  return line.text.toLowerCase().replace(/\d+/g, "#");
}

/** Text that repeats across pages: page headers and footers. */
function boilerplate(lines: readonly Line[]): Set<string> {
  const pagesByText = new Map<string, Set<number>>();
  for (const line of lines) {
    const key = boilerplateKey(line);
    const pages = pagesByText.get(key) ?? new Set<number>();
    pages.add(line.page);
    pagesByText.set(key, pages);
  }
  return new Set(
    [...pagesByText].filter(([, pages]) => pages.size > 1).map(([t]) => t),
  );
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function sectionName(text: string): string {
  return text.replace(CONTINUED, "").replace(/,/g, "").trim();
}

function isColumnHeading(line: Line): boolean {
  return line.words.some((w) => /^date$/i.test(w.text));
}

function compareDate(
  a: { year: number; month: number; day: number },
  b: { year: number; month: number; day: number },
): number {
  return a.year - b.year || a.month - b.month || a.day - b.day;
}

/** The last day of the statement period, from the dates printed with a year. */
function referenceDate(
  lines: readonly Line[],
): { year: number; month: number; day: number } | null {
  const labelled: { year: number; month: number; day: number }[] = [];
  const all: { year: number; month: number; day: number }[] = [];
  for (const line of lines) {
    for (let i = 0; i < line.words.length; i += 1) {
      const found = readDate(line.words, i);
      if (!found || found.date.year === null) continue;
      const date = {
        year: found.date.year,
        month: found.date.month,
        day: found.date.day,
      };
      all.push(date);
      if (PERIOD_LABEL.test(line.text)) labelled.push(date);
    }
  }
  const latest = (dates: typeof all) =>
    dates.reduce<(typeof all)[number] | null>(
      (best, d) => (best === null || compareDate(d, best) > 0 ? d : best),
      null,
    );
  if (labelled.length > 0) return latest(labelled);
  if (all.length === 0) return null;
  // Without a labelled period, the year most dates are in, and its last date:
  // a far-off promotional expiry should not move every transaction.
  const counts = new Map<number, number>();
  for (const d of all) counts.set(d.year, (counts.get(d.year) ?? 0) + 1);
  const year = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]![0];
  return latest(all.filter((d) => d.year === year));
}

const pad = (n: number) => String(n).padStart(2, "0");

const MAX_PERIOD_DAYS = 100;

/**
 * "Statement period 09/01/2026 - 09/30/2026": the first labelled line with
 * two dates a plausible statement apart.
 */
function printedPeriod(
  lines: readonly Line[],
): { start: string; end: string } | null {
  for (const line of lines) {
    if (!PERIOD_LABEL.test(line.text) || anyAmount(line.words)) continue;
    const dates: { year: number; month: number; day: number }[] = [];
    for (let i = 0; i < line.words.length; i += 1) {
      const found = readDate(line.words, i);
      if (found?.date.year != null) {
        dates.push({ ...found.date, year: found.date.year });
        i += found.used - 1;
      }
    }
    if (dates.length !== 2) continue;
    const [start, end] = dates as [(typeof dates)[0], (typeof dates)[0]];
    const days =
      (Date.UTC(end.year, end.month - 1, end.day) -
        Date.UTC(start.year, start.month - 1, start.day)) /
      86_400_000;
    if (days < 0 || days > MAX_PERIOD_DAYS) continue;
    const iso = (d: typeof start) => `${d.year}-${pad(d.month)}-${pad(d.day)}`;
    return { start: iso(start), end: iso(end) };
  }
  return null;
}

/** The date as a cell the date parser reads, with the year filled in. */
function dateCell(
  date: DateToken,
  reference: { year: number; month: number; day: number } | null,
): string | null {
  let year = date.year;
  if (year === null) {
    if (reference === null) return null;
    year = reference.year;
    if (compareDate({ year, month: date.month, day: date.day }, reference) > 0)
      year -= 1;
    if (!isRealDate(year, date.month, date.day)) return null;
  }
  if (date.numeric) {
    if (date.year !== null) return date.text;
    const { first, second, separator } = date.numeric;
    return `${first}${separator}${second}${separator}${year}`;
  }
  return `${year}-${pad(date.month)}-${pad(date.day)}`;
}

interface Column {
  xEnd: number;
}

function amountColumns(rows: readonly TransactionLine[]): Column[] {
  const edges = rows
    .flatMap((row) => row.amounts.map((a) => a.xEnd))
    .sort((a, b) => a - b);
  const columns: { edges: number[] }[] = [];
  for (const edge of edges) {
    const last = columns[columns.length - 1];
    if (last && edge - last.edges[last.edges.length - 1]! <= COLUMN_TOLERANCE) {
      last.edges.push(edge);
    } else {
      columns.push({ edges: [edge] });
    }
  }
  return columns.map((c) => ({ xEnd: median(c.edges) }));
}

/** Heading segments: words with no wide gap between them. */
function segments(line: Line): Word[] {
  const result: Word[] = [];
  for (const word of line.words) {
    const last = result[result.length - 1];
    if (last && word.x - last.xEnd <= SEGMENT_GAP) {
      last.text = `${last.text} ${word.text}`;
      last.xEnd = word.xEnd;
    } else {
      result.push({ ...word });
    }
  }
  return result;
}

/** The heading printed over each amount column, most often seen. */
function columnNames(
  columns: readonly Column[],
  headingLines: readonly Line[],
): string[] {
  const names = columns.map((column) => {
    const counts = new Map<string, number>();
    for (const line of headingLines) {
      for (const segment of segments(line)) {
        if (!HEADING_TEXT.test(segment.text) || segment.text.length > 30)
          continue;
        const overlaps =
          segment.x <= column.xEnd + COLUMN_TOLERANCE &&
          segment.xEnd >= column.xEnd - 4 * COLUMN_TOLERANCE;
        if (!overlaps || /^date$/i.test(segment.text)) continue;
        const name = segment.text.trim();
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  });
  const fallback = (index: number) =>
    columns.length === 1 ? "Amount" : `Amount ${index + 1}`;
  const used = new Set<string>([
    "Date",
    "Second date",
    "Description",
    "Section",
  ]);
  return names.map((name, index) => {
    let chosen = name ?? fallback(index);
    let suffix = 2;
    while (used.has(chosen)) chosen = `${name ?? fallback(index)} ${suffix++}`;
    used.add(chosen);
    return chosen;
  });
}

function nearestColumn(columns: readonly Column[], xEnd: number): number {
  let best = 0;
  for (let i = 1; i < columns.length; i += 1) {
    if (
      Math.abs(columns[i]!.xEnd - xEnd) < Math.abs(columns[best]!.xEnd - xEnd)
    )
      best = i;
  }
  return best;
}

export function statementTableFromPdf(
  pages: readonly PdfPageText[],
): PdfTableResult {
  const lines = toLines(pages);
  if (lines.length === 0) return { ok: false, error: "no_text" };

  const repeated = boilerplate(lines);
  const transactions: TransactionLine[] = [];
  const candidateHeadings: Line[] = [];
  let leftOut = 0;

  // Where dates start on each page: section headings start there too, and a
  // description's second line is indented past it.
  const dateX = new Map<number, number[]>();
  for (const line of lines) {
    if (readDate(line.words, 0)) {
      const xs = dateX.get(line.page) ?? [];
      xs.push(line.words[0]!.x);
      dateX.set(line.page, xs);
    }
  }
  const leftEdge = (page: number) => median(dateX.get(page) ?? [0]);

  let section = "";
  for (const line of lines) {
    const first = readDate(line.words, 0);
    if (first) {
      let next = first.used;
      const second = readDate(line.words, next);
      if (second) next += second.used;
      const { amounts, end } = trailingAmounts(line.words, next);
      const description = line.words
        .slice(next, end)
        .map((w) => w.text)
        .join(" ");
      if (amounts.length > 0 && description !== "" && hasLetter(description)) {
        if (!SUMMARY.test(description)) {
          transactions.push({
            line,
            date: first.date,
            secondDate: second?.date ?? null,
            description,
            amounts,
            section,
          });
        }
        continue;
      }
      // A date and words but no amount, and not a period line ("09/15/2026
      // through 10/14/2026"): a transaction this reader cannot read.
      const otherDates = line.words.some(
        (_, i) => i >= first.used && readDate(line.words, i) !== null,
      );
      if (amounts.length === 0 && hasLetter(description) && !otherDates) {
        leftOut += 1;
      }
      continue;
    }

    candidateHeadings.push(line);
    if (
      !repeated.has(boilerplateKey(line)) &&
      !PAGE_NUMBER.test(line.text) &&
      !anyAmount(line.words) &&
      hasLetter(line.text) &&
      line.text.length <= MAX_SECTION_LENGTH &&
      !isColumnHeading(line) &&
      line.words[0]!.x <= leftEdge(line.page) + COLUMN_TOLERANCE
    ) {
      section = sectionName(line.text);
    }
  }

  if (transactions.length === 0) return { ok: false, error: "no_rows" };
  if (transactions.length > CSV_MAX_ROWS) {
    return { ok: false, error: "too_many_rows" };
  }

  const reference = referenceDate(lines);
  const columns = amountColumns(transactions);
  const amountNames = columnNames(
    columns,
    candidateHeadings.filter((line) => isColumnHeading(line)),
  );
  const withSecondDate =
    transactions.filter((t) => t.secondDate !== null).length * 2 >
    transactions.length;
  const sections = new Set(transactions.map((t) => t.section));
  const withSection = sections.size > 1;

  const rows: CsvRow[] = [];
  for (const [index, t] of transactions.entries()) {
    const date = dateCell(t.date, reference);
    if (date === null) return { ok: false, error: "no_year" };
    const cells = [date];
    if (withSecondDate) {
      cells.push(t.secondDate ? (dateCell(t.secondDate, reference) ?? "") : "");
    }
    cells.push(t.description);
    const amountCells = columns.map(() => "");
    const taken = new Set<number>();
    for (const amount of t.amounts) {
      let column = nearestColumn(columns, amount.xEnd);
      // Two amounts nearest one column: the later one goes to the next.
      while (taken.has(column) && column < columns.length - 1) column += 1;
      taken.add(column);
      amountCells[column] = normalizeAmount(amount.text);
    }
    cells.push(...amountCells);
    if (withSection) cells.push(t.section);
    rows.push({ line: index + 1, cells });
  }

  const header = [
    "Date",
    ...(withSecondDate ? ["Second date"] : []),
    "Description",
    ...amountNames,
    ...(withSection ? ["Section"] : []),
  ];
  return { ok: true, header, rows, leftOut, period: printedPeriod(lines) };
}
