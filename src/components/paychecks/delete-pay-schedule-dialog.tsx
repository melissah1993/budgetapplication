"use client";

import { useState, useTransition } from "react";
import { Dialog, Flash } from "@primer/react";
import type { PayScheduleView } from "@/features/paychecks";
import { deletePayScheduleAction } from "@/server/actions/paychecks";
import styles from "./paychecks.module.css";

interface DeletePayScheduleDialogProps {
  schedule: PayScheduleView;
  onClose: () => void;
  /** Called instead of `onClose` once the schedule is deleted. */
  onSaved: () => void;
}

/** Confirms deleting a pay schedule; pausing is offered as the alternative. */
export function DeletePayScheduleDialog({
  schedule,
  onClose,
  onSaved,
}: DeletePayScheduleDialogProps) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function confirm() {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      const result = await deletePayScheduleAction(schedule.id);
      if (result.ok) {
        onSaved();
        return;
      }
      setError(result.error);
    });
  }

  return (
    <Dialog
      role="alertdialog"
      title={`Delete “${schedule.name}”?`}
      onClose={onClose}
      width="large"
      footerButtons={[
        { content: "Cancel", onClick: onClose, disabled: pending },
        {
          content: "Delete schedule",
          buttonType: "danger",
          onClick: confirm,
          loading: pending,
        },
      ]}
    >
      {error ? (
        <Flash variant="danger" className={styles.pageError}>
          {error}
        </Flash>
      ) : null}
      <p className={styles.dialogText}>
        Its paydays disappear from your upcoming paydays and from Safe to Spend,
        and paydays you marked received or skipped are removed with it. If the
        pay is only on hold, pause the schedule instead.
      </p>
    </Dialog>
  );
}
