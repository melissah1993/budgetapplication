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

export function daysBetweenIsoDates(
  fromIsoDate: string,
  toIsoDate: string,
): number {
  const from = parseUtcDate(fromIsoDate);
  const to = parseUtcDate(toIsoDate);
  return Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
}
