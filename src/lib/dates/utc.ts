import { isoDateSchema } from "@/lib/validation/finance";

export function parseUtcDate(isoDate: string): Date {
  isoDateSchema.parse(isoDate);
  return new Date(`${isoDate}T00:00:00.000Z`);
}

export function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function monthBounds(
  year: number,
  month: number,
): { start: Date; end: Date } {
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 0));
  return { start, end };
}

/** Moves `YYYY-MM` by whole months. January minus one is the previous December. */
export function shiftIsoMonth(month: string, delta: number): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) return month;
  const shifted = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1 + delta, 1),
  );
  const year = shifted.getUTCFullYear();
  const nextMonth = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${nextMonth}`;
}

export function daysBetweenIsoDates(
  fromIsoDate: string,
  toIsoDate: string,
): number {
  const from = parseUtcDate(fromIsoDate);
  const to = parseUtcDate(toIsoDate);
  return Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
}
