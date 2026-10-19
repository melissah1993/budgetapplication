"use client";

import { useState } from "react";
import { usePendingSave } from "@/components/ui/use-pending-save";
import { Dialog, Flash } from "@primer/react";
import type { BucketView } from "@/features/budgets";
import { archiveBucketAction } from "@/server/actions/budgets";
import styles from "./budgets.module.css";

interface ArchiveBucketDialogProps {
  bucket: BucketView;
  onClose: () => void;
}

/**
 * Confirms an archive before it happens, naming the goal that would lose its
 * funding. There is no delete: an archived bucket keeps its history and can
 * be restored.
 */
export function ArchiveBucketDialog({
  bucket,
  onClose,
}: ArchiveBucketDialogProps) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startSave] = usePendingSave();

  function archive() {
    if (pending) return;
    setError(null);
    startSave(async () => {
      const result = await archiveBucketAction(bucket.id);
      if (result.ok) {
        onClose();
        return;
      }
      setError(result.error);
    });
  }

  return (
    <Dialog
      role="alertdialog"
      title={`Archive “${bucket.name}”?`}
      onClose={onClose}
      width="large"
      footerButtons={[
        { content: "Cancel", onClick: onClose, disabled: pending },
        {
          content: "Archive bucket",
          buttonType: "danger",
          onClick: archive,
          loading: pending,
        },
      ]}
    >
      {error ? (
        <Flash variant="danger" className={styles.pageError}>
          {error}
        </Flash>
      ) : null}

      {bucket.fundedGoal ? (
        <p className={styles.dialogText}>
          This bucket funds the goal &ldquo;{bucket.fundedGoal.name}&rdquo;.
          Archiving it removes that funding. The goal stays active, with no
          funding source, until you link it to another bucket.
        </p>
      ) : null}
      <p className={styles.dialogText}>
        The bucket leaves your plan from this month on. Its history is kept, and
        you can restore it later from the archived list.
      </p>
    </Dialog>
  );
}
