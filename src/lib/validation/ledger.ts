import { z } from "@/lib/validation/zod";
import { LEDGER_GROUPS, type LedgerGroup } from "@/domain/cash-flow/ledger";

/**
 * The ledger's filters, as they travel in the URL. Ids and fixed values
 * only: the text search runs in the browser, so no description fragment
 * ever reaches a URL or a request log (rules.md Security #7).
 */
export interface LedgerFilter {
  /** YYYY-MM; null means the latest month with transactions. */
  month: string | null;
  accountId: string | null;
  /** A bucket id, "none" for rows with no bucket, or null for any. */
  bucket: string | null;
  show: LedgerGroup;
}

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const idSchema = z.string().uuid();

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Reads the filters from search params. A value that doesn't parse is
 * ignored rather than refused, so an edited or stale link still opens.
 */
export function parseLedgerFilter(
  params: Record<string, string | string[] | undefined>,
): LedgerFilter {
  const month = monthSchema.safeParse(first(params.month));
  const account = idSchema.safeParse(first(params.account));
  const bucketValue = first(params.bucket);
  const bucket =
    bucketValue === "none"
      ? "none"
      : idSchema.safeParse(bucketValue).success
        ? bucketValue!
        : null;
  const show = first(params.show);
  return {
    month: month.success ? month.data : null,
    accountId: account.success ? account.data : null,
    bucket,
    show: (LEDGER_GROUPS as readonly string[]).includes(show ?? "")
      ? (show as LedgerGroup)
      : "all",
  };
}

/** The URL for a filter, omitting defaults so links stay short. */
export function ledgerHref(filter: LedgerFilter): string {
  const params = new URLSearchParams();
  if (filter.month) params.set("month", filter.month);
  if (filter.accountId) params.set("account", filter.accountId);
  if (filter.bucket) params.set("bucket", filter.bucket);
  if (filter.show !== "all") params.set("show", filter.show);
  const query = params.toString();
  return query ? `/transactions?${query}` : "/transactions";
}
