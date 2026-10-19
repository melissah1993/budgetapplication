"use client";

import { useState } from "react";
import { usePendingSave } from "@/components/ui/use-pending-save";
import { Dialog, Flash } from "@primer/react";
import type { ImportListItem } from "@/features/imports/import-list";
import { deleteImportAction } from "@/server/actions/imports";
import styles from "./imports.module.css";

interface DeleteImportDialogProps {
  item: ImportListItem;
  onClose: () => void;
  onDeleted: (deleted: number) => void;
}

/**
 * Confirms deleting an import before it happens (rules.md Security #9,
 * Transactions #13). Its transactions go with it; the plan does not change.
 */
export function DeleteImportDialog({
  item,
  onClose,
  onDeleted,
}: DeleteImportDialogProps) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startSave] = usePendingSave();

  function remove() {
    if (pending) return;
    setError(null);
    startSave(async () => {
      const result = await deleteImportAction(item.id);
      if (result.ok) {
        onDeleted(result.deleted);
        return;
      }
      setError(result.error);
    });
  }

  return (
    <Dialog
      role="alertdialog"
      title={`Delete “${item.label}”?`}
      onClose={onClose}
      width="large"
      footerButtons={[
        { content: "Cancel", onClick: onClose, disabled: pending },
        {
          content: "Delete import",
          buttonType: "danger",
          onClick: remove,
          loading: pending,
        },
      ]}
    >
      {error ? (
        <Flash variant="danger" className={styles.flash}>
          {error}
        </Flash>
      ) : null}
      <p className={styles.dialogText}>
        Its {item.rowCountLabel} {item.rowCount === 1 ? "is" : "are"} removed
        from your history. Your plan, buckets, and goals don&apos;t change.
      </p>
      <p className={styles.dialogText}>
        This can&apos;t be undone. Copies in encrypted backups expire on their
        own schedule.
      </p>
    </Dialog>
  );
}
