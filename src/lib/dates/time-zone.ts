import { formatUtcDate } from "./utc";

/**
 * The calendar date (YYYY-MM-DD) of `instant` in the user's timezone.
 *
 * Timestamps are stored in UTC and interpreted in the user's timezone at the
 * boundary (rules.md General #4). "Which month is it" is one of those
 * boundaries: late on the last evening of a month the UTC date is already in
 * the next one, which would open next month's budget period early.
 *
 * Callers pass `instant` explicitly so nothing here reads the wall clock. An
 * unrecognized timezone falls back to the UTC date rather than throwing.
 */
export function isoDateInTimeZone(instant: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(instant);
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((entry) => entry.type === type)?.value;
    const year = part("year");
    const month = part("month");
    const day = part("day");
    if (!year || !month || !day) return formatUtcDate(instant);
    return `${year}-${month}-${day}`;
  } catch {
    return formatUtcDate(instant);
  }
}
