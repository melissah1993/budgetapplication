/**
 * Display formatting for ISO dates — presentation only, never calculations
 * (the UTC primitives in `./utc` are what domain code should use).
 *
 * Formatted in UTC so a stored YYYY-MM-DD renders as the same calendar day
 * regardless of where the reader is.
 */
export function formatIsoDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) return isoDate;

  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
