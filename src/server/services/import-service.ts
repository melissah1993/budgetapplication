import type {
  ImportPreview,
  NormalizedImportRow,
} from "@/features/imports/types";
import type { CategorizationRule } from "@/types/finance";
import {
  detectTransferCandidates,
  genericCsvParser,
  normalizeGenericRow,
} from "@/features/imports/parsers/generic-csv";
import { applyCategorizationRules } from "@/domain/categorization/apply-rules";
import {
  SupabaseImportsRepository,
  type PersistedImportRepository,
} from "@/server/repositories/imports-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

export class ServerImportService {
  constructor(private readonly repository: PersistedImportRepository) {}

  static withSupabaseClient(client: AppSupabaseClient): ServerImportService {
    return new ServerImportService(new SupabaseImportsRepository(client));
  }

  async previewGenericCsv(input: {
    userId: string;
    filename: string;
    contentType: string | null;
    content: string;
    rules?: CategorizationRule[];
  }): Promise<ImportPreview> {
    const file = await this.repository.createFile({
      userId: input.userId,
      filename: input.filename,
      contentType: input.contentType,
    });

    const rawRows = genericCsvParser.parse(input.content);
    await this.repository.saveRawRows(input.userId, file.id, rawRows);

    const normalizedRows: NormalizedImportRow[] = rawRows.map((row) => {
      const base = normalizeGenericRow(row);
      const suggestion = applyCategorizationRules(
        base.description,
        input.rules ?? [],
      );
      return {
        ...base,
        transactionType: suggestion.transactionType ?? base.transactionType,
        bucketId: suggestion.bucketId,
        merchantId: suggestion.merchantId,
      };
    });

    const duplicates = await this.repository.findDuplicates(
      input.userId,
      normalizedRows.map((row) => row.dedupHash),
    );

    await this.repository.markPreview(file.id, rawRows.length);

    return {
      file: { ...file, rowCount: rawRows.length, status: "preview" },
      normalizedRows,
      duplicates,
      transferCandidates: detectTransferCandidates(normalizedRows),
    };
  }

  async commitPreview(input: {
    userId: string;
    fileId: string;
    accountId: string;
    rows: NormalizedImportRow[];
  }): Promise<string[]> {
    const createdIds = await this.repository.commitRows(
      input.userId,
      input.fileId,
      input.accountId,
      input.rows,
    );

    await this.repository.writeAudit({
      userId: input.userId,
      eventType: "import.committed",
      entityType: "imported_files",
      entityId: input.fileId,
      metadata: { transactionCount: String(createdIds.length) },
    });

    return createdIds;
  }
}
