import { describe, expect, it } from "vitest";
import {
  genericCsvParser,
  normalizeGenericRow,
} from "@/features/imports/parsers/generic-csv";
import {
  ImportService,
  InMemoryImportRepository,
} from "@/features/imports/service";

const SYNTHETIC_CSV = `date,description,amount,direction
2026-08-01,Synthetic grocery purchase,42.15,debit
2026-08-02,Synthetic paycheck deposit,1500.00,credit
2026-08-03,Internal transfer memo,100.00,debit`;

describe("genericCsvParser", () => {
  it("parses synthetic CSV rows", () => {
    const rows = genericCsvParser.parse(SYNTHETIC_CSV);
    expect(rows).toHaveLength(3);
    expect(rows[0].rawData.description).toBe("Synthetic grocery purchase");
  });

  it("normalizes rows with integer cents", () => {
    const rows = genericCsvParser.parse(SYNTHETIC_CSV);
    const normalized = normalizeGenericRow(rows[0]);
    expect(normalized.amountCents).toBe(4215n);
  });
});

describe("ImportService", () => {
  it("builds preview with duplicate detection", async () => {
    const repository = new InMemoryImportRepository();
    const service = new ImportService(repository);
    const file = await service.createUploadMetadata({
      userId: "11111111-1111-1111-1111-111111111111",
      filename: "synthetic.csv",
      contentType: "text/csv",
    });

    const preview = await service.previewGenericCsv({
      userId: file.userId,
      file,
      content: SYNTHETIC_CSV,
    });

    expect(preview.normalizedRows).toHaveLength(3);
    expect(preview.transferCandidates.length).toBeGreaterThan(0);
  });
});
