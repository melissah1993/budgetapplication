import { rowsToCsv } from "@/lib/csv/format-csv";
import { storeZip, type ZipEntry } from "@/lib/zip/store-zip";
import type { Database } from "@/types/database";
import type { AppSupabaseClient } from "@/server/supabase-client";

/**
 * Criterion 6.5. Every user-owned table, read with the signed-in client so
 * row-level security is the boundary. The zip is built in memory and not
 * stored (privacy-architecture.md §7).
 *
 * PostgREST returns at most 1,000 rows per request, so each table is read in
 * pages. An export that would pass 100,000 rows in one table fails instead
 * of sending a partial file.
 */

export const EXPORT_FORMAT = "mission-control-export";
export const EXPORT_VERSION = 1;
export const EXPORT_PAGE_SIZE = 1000;
export const EXPORT_MAX_PAGES = 100;
export const EXPORT_FILENAME = "mission-control-export.zip";

export const EXPORT_TABLES = [
  "account_balance_snapshots",
  "audit_events",
  "budget_bucket_targets",
  "budget_buckets",
  "budget_categories",
  "budget_periods",
  "categorization_rules",
  "category_rules",
  "debt_payments",
  "debt_promotions",
  "debt_rate_history",
  "debts",
  "financial_accounts",
  "goal_contributions",
  "goals",
  "import_rows",
  "imported_files",
  "merchant_aliases",
  "merchants",
  "monthly_budgets",
  "paycheck_allocations",
  "paycheck_schedules",
  "paychecks",
  "profiles",
  "recurring_bills",
  "reimbursements",
  "transaction_categories",
  "transactions",
] as const satisfies readonly (keyof Database["public"]["Tables"])[];

export type ExportTableName = (typeof EXPORT_TABLES)[number];
export type ExportTables = Record<ExportTableName, Record<string, unknown>[]>;

export class ExportTooLargeError extends Error {
  constructor() {
    super("export_too_large");
    this.name = "ExportTooLargeError";
  }
}

export class ExportQueryError extends Error {
  constructor() {
    super("export_query_failed");
    this.name = "ExportQueryError";
  }
}

/** Pages until a short page, so a 1,000-row cap cannot drop the rest. */
export async function readAllPages(
  fetchPage: (from: number, to: number) => Promise<Record<string, unknown>[]>,
  pageSize = EXPORT_PAGE_SIZE,
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (let page = 0; page < EXPORT_MAX_PAGES; page += 1) {
    const from = page * pageSize;
    const batch = await fetchPage(from, from + pageSize - 1);
    rows.push(...batch);
    if (batch.length < pageSize) return rows;
  }
  throw new ExportTooLargeError();
}

async function readTable(
  client: AppSupabaseClient,
  table: ExportTableName,
): Promise<Record<string, unknown>[]> {
  return readAllPages(async (from, to) => {
    const { data, error } = await client
      .from(table)
      .select("*")
      .order("id", { ascending: true })
      .range(from, to);
    if (error) throw new ExportQueryError();
    return (data ?? []) as Record<string, unknown>[];
  });
}

export async function loadUserExport(
  client: AppSupabaseClient,
): Promise<ExportTables> {
  const entries = await Promise.all(
    EXPORT_TABLES.map(
      async (table) => [table, await readTable(client, table)] as const,
    ),
  );
  return Object.fromEntries(entries) as ExportTables;
}

function sortedRow(row: Record<string, unknown>): Record<string, unknown> {
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(row).sort()) {
    const value = row[key];
    sorted[key] = typeof value === "bigint" ? value.toString() : value;
  }
  return sorted;
}

export function exportDocument(
  tables: ExportTables,
  exportedOn: string,
): { json: string; files: ZipEntry[] } {
  const encoder = new TextEncoder();
  const body = {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedOn,
    money: "integer cents",
    tables: Object.fromEntries(
      EXPORT_TABLES.map((table) => [table, tables[table].map(sortedRow)]),
    ),
  };
  const json = `${JSON.stringify(body, null, 2)}\n`;
  const files: ZipEntry[] = [
    { name: "export.json", data: encoder.encode(json) },
    ...EXPORT_TABLES.map((table) => ({
      name: `csv/${table}.csv`,
      data: encoder.encode(rowsToCsv(tables[table])),
    })),
  ];
  return { json, files };
}

export function buildExportZip(
  tables: ExportTables,
  exportedOn: string,
): Uint8Array {
  return storeZip(exportDocument(tables, exportedOn).files);
}
