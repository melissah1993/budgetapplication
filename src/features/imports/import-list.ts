/**
 * The Imports page's list (ONB-14; statement-onboarding.md §10). Each import
 * shows its neutral label, when it was saved, and per account the dates it
 * covers and how many transactions it added — never row content.
 */
import { formatIsoDate } from "@/lib/dates/format";
import { isoDateInTimeZone } from "@/lib/dates/time-zone";

export interface ImportListRecord {
  id: string;
  label: string;
  purpose: "onboarding" | "import";
  coverage: Array<{
    accountId: string;
    start: string;
    end: string;
    rows: number;
  }>;
  rowCount: number;
  createdAt: string;
}

export interface ImportListAccount {
  id: string;
  name: string;
  masked: string | null;
}

export interface ImportListItem {
  id: string;
  label: string;
  purposeLabel: string;
  savedOn: string;
  rowCountLabel: string;
  rowCount: number;
  accounts: Array<{ key: string; name: string; period: string }>;
}

function count(n: number, one: string, many: string): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

export function importListItems(
  records: readonly ImportListRecord[],
  accounts: readonly ImportListAccount[],
  timeZone: string,
): ImportListItem[] {
  const names = new Map(
    accounts.map((a) => [
      a.id.toLowerCase(),
      a.masked ? `${a.name} (${a.masked})` : a.name,
    ]),
  );
  return records.map((record) => ({
    id: record.id,
    label: record.label,
    purposeLabel: record.purpose === "onboarding" ? "During setup" : "Imported",
    savedOn: formatIsoDate(
      isoDateInTimeZone(new Date(record.createdAt), timeZone),
    ),
    rowCount: record.rowCount,
    rowCountLabel: count(record.rowCount, "transaction", "transactions"),
    accounts: record.coverage.map((c, index) => ({
      key: `${c.accountId}-${index}`,
      name: names.get(c.accountId.toLowerCase()) ?? "A closed account",
      period: `${formatIsoDate(c.start)} – ${formatIsoDate(c.end)}`,
    })),
  }));
}

/** What the page says after an import is saved. */
export function importSavedMessage(inserted: number, skipped: number): string {
  const added = `Added ${count(inserted, "transaction", "transactions")}.`;
  return skipped > 0
    ? `${added} ${skipped.toLocaleString("en-US")} ${skipped === 1 ? "was" : "were"} already saved and skipped.`
    : added;
}
