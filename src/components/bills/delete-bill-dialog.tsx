"use client";

import { useState, useTransition } from "react";
import { Dialog, Flash } from "@primer/react";
import type { BillView } from "@/features/bills";
import { deleteBillAction } from "@/server/actions/bills";
import styles from "./bills.module.css";

interface DeleteBillDialogProps {
  bill: BillView;
  onClose: () => void;
  /** Called instead of `onClose` once the bill is deleted. */
  onSaved: () => void;
}

/** Confirms deleting a bill; pausing is offered as the alternative. */
export function DeleteBillDialog({
  bill,
  onClose,
  onSaved,
}: DeleteBillDialogProps) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function confirm() {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteBillAction(bill.id);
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
      title={`Delete “${bill.name}”?`}
      onClose={onClose}
      width="large"
      footerButtons={[
        { content: "Cancel", onClick: onClose, disabled: pending },
        {
          content: "Delete bill",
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
        It stops appearing in what&apos;s due and is no longer set aside from
        Safe to Spend. If you&apos;re only skipping it for a while, pause it
        instead.
      </p>
    </Dialog>
  );
}
