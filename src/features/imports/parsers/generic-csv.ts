import { createHash } from "crypto";
import type { CsvParser } from "../types";
import type { NormalizedImportRow, RawImportRow } from "../types";

function parseCsvLine(line: string): string[] {
  return line.split(",").map((value) => value.trim());
}

export const genericCsvParser: CsvParser = {
  name: "generic-csv",
  parse(content: string): RawImportRow[] {
    const lines = content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length <= 1) {
      return [];
    }

    const headers = parseCsvLine(lines[0]);
    const rows: RawImportRow[] = [];

    for (let index = 1; index < lines.length; index += 1) {
      const values = parseCsvLine(lines[index]);
      const rawData: Record<string, string> = {};
      headers.forEach((header, headerIndex) => {
        rawData[header] = values[headerIndex] ?? "";
      });
      rows.push({ rowNumber: index, rawData });
    }

    return rows;
  },
};

export function normalizeGenericRow(row: RawImportRow): NormalizedImportRow {
  const amount = Number.parseFloat(row.rawData.amount ?? "0");
  const amountCents = BigInt(Math.round(Math.abs(amount) * 100));
  const direction = (row.rawData.direction ?? "debit").toLowerCase();
  const transactionType: NormalizedImportRow["transactionType"] =
    direction === "credit" ? "income" : "purchase";

  const dedupHash = createHash("sha256")
    .update(
      [
        row.rawData.date ?? "",
        row.rawData.description ?? "",
        amountCents.toString(),
        transactionType,
      ].join("|"),
    )
    .digest("hex");

  return {
    rowNumber: row.rowNumber,
    occurredAt: `${row.rawData.date ?? "1970-01-01"}T12:00:00.000Z`,
    description: row.rawData.description ?? "Synthetic transaction",
    amountCents,
    transactionType,
    dedupHash,
  };
}

export function detectTransferCandidates(
  rows: NormalizedImportRow[],
): Array<{ rowNumber: number; reason: string }> {
  return rows
    .filter((row) => /transfer/i.test(row.description))
    .map((row) => ({
      rowNumber: row.rowNumber,
      reason: "Description suggests an internal transfer (future extension).",
    }));
}
