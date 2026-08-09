import type { TransactionType } from "@/types/finance";

export type ImportFileStatus =
  | "uploaded"
  | "processing"
  | "preview"
  | "committed"
  | "failed";

export type ImportRowStatus =
  | "pending"
  | "duplicate"
  | "committed"
  | "rejected"
  | "skipped";

export interface ImportFile {
  id: string;
  userId: string;
  filename: string;
  contentType: string | null;
  rowCount: number;
  status: ImportFileStatus;
}

export interface RawImportRow {
  rowNumber: number;
  rawData: Record<string, string>;
}

export interface NormalizedImportRow {
  rowNumber: number;
  occurredAt: string;
  description: string;
  amountCents: bigint;
  transactionType: TransactionType;
  dedupHash: string;
  bucketId?: string;
  merchantId?: string;
}

export interface DuplicateCandidate {
  rowNumber: number;
  dedupHash: string;
  existingTransactionId?: string;
}

export interface ImportPreview {
  file: ImportFile;
  normalizedRows: NormalizedImportRow[];
  duplicates: DuplicateCandidate[];
  transferCandidates: Array<{
    rowNumber: number;
    reason: string;
  }>;
}

export interface CsvParser {
  name: string;
  parse(content: string): RawImportRow[];
}

export interface ImportRepository {
  createFile(input: {
    userId: string;
    filename: string;
    contentType: string | null;
  }): Promise<ImportFile>;
  saveRawRows(fileId: string, rows: RawImportRow[]): Promise<void>;
  findDuplicates(
    userId: string,
    hashes: string[],
  ): Promise<DuplicateCandidate[]>;
  commitPreview(fileId: string, rowNumbers: number[]): Promise<void>;
}

export type { CategorizationRule } from "@/types/finance";
