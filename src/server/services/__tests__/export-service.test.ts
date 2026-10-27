import { describe, expect, expectTypeOf, it } from "vitest";
import type { Database } from "@/types/database";
import {
  EXPORT_PAGE_SIZE,
  EXPORT_TABLES,
  ExportTooLargeError,
  buildExportZip,
  exportDocument,
  readAllPages,
  type ExportTableName,
  type ExportTables,
} from "@/server/services/export-service";

function emptyTables(): ExportTables {
  return Object.fromEntries(
    EXPORT_TABLES.map((table) => [table, []]),
  ) as unknown as ExportTables;
}

describe("readAllPages", () => {
  it("asks for the next page when the first page is full", async () => {
    const calls: Array<[number, number]> = [];
    const full = Array.from({ length: EXPORT_PAGE_SIZE }, (_, index) => ({
      id: String(index),
    }));
    const rows = await readAllPages(async (from, to) => {
      calls.push([from, to]);
      if (from === 0) return full;
      return [{ id: "last" }];
    });
    expect(calls).toEqual([
      [0, EXPORT_PAGE_SIZE - 1],
      [EXPORT_PAGE_SIZE, EXPORT_PAGE_SIZE * 2 - 1],
    ]);
    expect(rows).toHaveLength(EXPORT_PAGE_SIZE + 1);
    expect(rows.at(-1)).toEqual({ id: "last" });
  });

  it("fails instead of returning a partial table", async () => {
    const full = Array.from({ length: EXPORT_PAGE_SIZE }, () => ({ id: "x" }));
    await expect(readAllPages(async () => full)).rejects.toBeInstanceOf(
      ExportTooLargeError,
    );
  });
});

describe("exportDocument", () => {
  it("includes every table and prefixes a formula-looking CSV cell", () => {
    const tables = emptyTables();
    tables.financial_accounts = [
      { id: "acct", name: "=Rent", current_balance_cents: 1000 },
    ];
    const { json, files } = exportDocument(tables, "2026-10-23T00:00:00.000Z");
    expect(json).toContain('"format": "mission-control-export"');
    expect(json).toContain('"name": "=Rent"');
    for (const table of EXPORT_TABLES) {
      expect(json).toContain(`"${table}"`);
      expect(files.some((file) => file.name === `csv/${table}.csv`)).toBe(true);
    }
    const csv = new TextDecoder().decode(
      files.find((file) => file.name === "csv/financial_accounts.csv")!.data,
    );
    expect(csv).toContain("'=Rent");
    const zip = new TextDecoder().decode(
      buildExportZip(tables, "2026-10-23T00:00:00.000Z"),
    );
    expect(zip).toContain("'=Rent");
    expect(zip).toContain('"name": "=Rent"');
  });
});

describe("EXPORT_TABLES", () => {
  it("names every table, so a new one cannot be left out of the export", () => {
    /** Tables that are not the user's own data. */
    type NotExported =
      | "account_deletions"
      | "account_deletion_attempts"
      | "rate_limit_windows"
      | "password_reset_grants";
    expectTypeOf<
      Exclude<keyof Database["public"]["Tables"], ExportTableName | NotExported>
    >().toEqualTypeOf<never>();
  });
});
