import type { Json } from "@/types/database";
import type {
  DuplicateCandidate,
  ImportFile,
  RawImportRow,
} from "@/features/imports/types";
import type { NormalizedImportRow } from "@/features/imports/types";
import type { AppSupabaseClient } from "@/server/supabase-client";

export interface PersistedImportRepository {
  createFile(input: {
    userId: string;
    filename: string;
    contentType: string | null;
  }): Promise<ImportFile>;
  saveRawRows(
    userId: string,
    fileId: string,
    rows: RawImportRow[],
  ): Promise<void>;
  findDuplicates(
    userId: string,
    hashes: string[],
  ): Promise<DuplicateCandidate[]>;
  markPreview(fileId: string, rowCount: number): Promise<void>;
  commitRows(
    userId: string,
    fileId: string,
    accountId: string,
    rows: NormalizedImportRow[],
  ): Promise<string[]>;
  writeAudit(input: {
    userId: string;
    eventType: string;
    entityType: string;
    entityId: string;
    metadata?: Record<string, string>;
  }): Promise<void>;
}

export class SupabaseImportsRepository implements PersistedImportRepository {
  constructor(private readonly client: AppSupabaseClient) {}

  async createFile(input: {
    userId: string;
    filename: string;
    contentType: string | null;
  }): Promise<ImportFile> {
    const { data, error } = await this.client
      .from("imported_files")
      .insert({
        user_id: input.userId,
        filename: input.filename,
        content_type: input.contentType,
        status: "uploaded",
      })
      .select("id, user_id, filename, content_type, row_count, status")
      .single();

    if (error || !data) {
      throw new Error("Failed to create import file metadata.");
    }

    return {
      id: data.id,
      userId: data.user_id,
      filename: data.filename,
      contentType: data.content_type,
      rowCount: data.row_count,
      status: data.status,
    };
  }

  async saveRawRows(
    userId: string,
    fileId: string,
    rows: RawImportRow[],
  ): Promise<void> {
    if (rows.length === 0) return;

    const { error } = await this.client.from("import_rows").insert(
      rows.map((row) => ({
        user_id: userId,
        file_id: fileId,
        row_number: row.rowNumber,
        raw_data: row.rawData as Json,
        status: "pending" as const,
      })),
    );

    if (error) {
      throw new Error("Failed to persist import rows.");
    }
  }

  async findDuplicates(
    userId: string,
    hashes: string[],
  ): Promise<DuplicateCandidate[]> {
    if (hashes.length === 0) return [];

    const { data, error } = await this.client
      .from("import_rows")
      .select("row_number, dedup_hash, transaction_id")
      .eq("user_id", userId)
      .in("dedup_hash", hashes)
      .neq("status", "rejected");

    if (error) {
      throw new Error("Failed to look up duplicate import rows.");
    }

    return (data ?? [])
      .filter((row) => row.dedup_hash)
      .map((row) => ({
        rowNumber: row.row_number,
        dedupHash: row.dedup_hash as string,
        existingTransactionId: row.transaction_id ?? undefined,
      }));
  }

  async markPreview(fileId: string, rowCount: number): Promise<void> {
    const { error } = await this.client
      .from("imported_files")
      .update({ status: "preview", row_count: rowCount })
      .eq("id", fileId);

    if (error) {
      throw new Error("Failed to mark import preview.");
    }
  }

  async commitRows(
    userId: string,
    fileId: string,
    accountId: string,
    rows: NormalizedImportRow[],
  ): Promise<string[]> {
    const createdIds: string[] = [];

    for (const row of rows) {
      const { data: txn, error: txnError } = await this.client
        .from("transactions")
        .insert({
          user_id: userId,
          account_id: accountId,
          transaction_type: row.transactionType,
          amount_cents: Number(row.amountCents),
          occurred_at: row.occurredAt,
          description: row.description,
          raw_description: row.description,
          dedup_hash: row.dedupHash,
          bucket_id: row.bucketId ?? null,
          merchant_id: row.merchantId ?? null,
          status:
            row.transactionType === "cash_withdrawal"
              ? "pending_categorization"
              : "settled",
        })
        .select("id")
        .single();

      if (txnError || !txn) {
        throw new Error("Failed to commit imported transaction.");
      }

      createdIds.push(txn.id);

      await this.client
        .from("import_rows")
        .update({
          status: "committed",
          dedup_hash: row.dedupHash,
          transaction_id: txn.id,
          normalized_data: {
            occurredAt: row.occurredAt,
            description: row.description,
            amountCents: row.amountCents.toString(),
            transactionType: row.transactionType,
          },
        })
        .eq("file_id", fileId)
        .eq("row_number", row.rowNumber)
        .eq("user_id", userId);
    }

    await this.client
      .from("imported_files")
      .update({ status: "committed" })
      .eq("id", fileId)
      .eq("user_id", userId);

    return createdIds;
  }

  async writeAudit(input: {
    userId: string;
    eventType: string;
    entityType: string;
    entityId: string;
    metadata?: Record<string, string>;
  }): Promise<void> {
    const { error } = await this.client.from("audit_events").insert({
      user_id: input.userId,
      event_type: input.eventType,
      entity_type: input.entityType,
      entity_id: input.entityId,
      metadata: input.metadata ?? {},
    });

    if (error) {
      throw new Error("Failed to write audit event.");
    }
  }
}
