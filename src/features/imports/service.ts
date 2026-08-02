import type {
  DuplicateCandidate,
  ImportFile,
  ImportPreview,
  ImportRepository,
  RawImportRow,
} from "./types";
import {
  detectTransferCandidates,
  genericCsvParser,
  normalizeGenericRow,
} from "./parsers/generic-csv";

export class ImportService {
  constructor(private readonly repository: ImportRepository) {}

  async createUploadMetadata(input: {
    userId: string;
    filename: string;
    contentType: string | null;
  }): Promise<ImportFile> {
    return this.repository.createFile(input);
  }

  async previewGenericCsv(input: {
    userId: string;
    file: ImportFile;
    content: string;
    existingHashes?: string[];
  }): Promise<ImportPreview> {
    const rawRows = genericCsvParser.parse(input.content);
    await this.repository.saveRawRows(input.file.id, rawRows);

    const normalizedRows = rawRows.map(normalizeGenericRow);
    const repositoryDuplicates = await this.repository.findDuplicates(
      input.userId,
      normalizedRows.map((row) => row.dedupHash),
    );

    const duplicates: DuplicateCandidate[] = [
      ...repositoryDuplicates,
      ...normalizedRows
        .filter((row) => input.existingHashes?.includes(row.dedupHash))
        .map((row) => ({ rowNumber: row.rowNumber, dedupHash: row.dedupHash })),
    ];

    return {
      file: { ...input.file, rowCount: rawRows.length, status: "preview" },
      normalizedRows,
      duplicates,
      transferCandidates: detectTransferCandidates(normalizedRows),
    };
  }

  async commitPreview(fileId: string, rowNumbers: number[]): Promise<void> {
    await this.repository.commitPreview(fileId, rowNumbers);
  }
}

export class InMemoryImportRepository implements ImportRepository {
  private files = new Map<string, ImportFile>();
  private rawRows = new Map<string, RawImportRow[]>();
  private committedHashes = new Set<string>();

  async createFile(input: {
    userId: string;
    filename: string;
    contentType: string | null;
  }): Promise<ImportFile> {
    const file: ImportFile = {
      id: crypto.randomUUID(),
      userId: input.userId,
      filename: input.filename,
      contentType: input.contentType,
      rowCount: 0,
      status: "uploaded",
    };
    this.files.set(file.id, file);
    return file;
  }

  async saveRawRows(fileId: string, rows: RawImportRow[]): Promise<void> {
    this.rawRows.set(fileId, rows);
    const file = this.files.get(fileId);
    if (file) {
      this.files.set(fileId, { ...file, rowCount: rows.length });
    }
  }

  async findDuplicates(
    _userId: string,
    hashes: string[],
  ): Promise<DuplicateCandidate[]> {
    return hashes
      .filter((hash) => this.committedHashes.has(hash))
      .map((hash, index) => ({
        rowNumber: index + 1,
        dedupHash: hash,
      }));
  }

  async commitPreview(fileId: string, rowNumbers: number[]): Promise<void> {
    const rows = this.rawRows.get(fileId) ?? [];
    for (const rowNumber of rowNumbers) {
      const row = rows.find((candidate) => candidate.rowNumber === rowNumber);
      if (!row) continue;
      const normalized = normalizeGenericRow(row);
      this.committedHashes.add(normalized.dedupHash);
    }
    const file = this.files.get(fileId);
    if (file) {
      this.files.set(fileId, { ...file, status: "committed" });
    }
  }
}
