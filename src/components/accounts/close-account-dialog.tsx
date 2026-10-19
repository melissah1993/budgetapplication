"use client";

import { useState } from "react";
import { usePendingSave } from "@/components/ui/use-pending-save";
import { Dialog, Flash } from "@primer/react";
import type { AccountRowView } from "@/features/accounts";
import { setAccountClosedAction } from "@/server/actions/accounts";
import styles from "./accounts.module.css";

interface CloseAccountDialogProps {
  account: AccountRowView;
  onClose: () => void;
  /** Called instead of `onClose` once the account is closed. */
  onSaved: () => void;
}

/** Confirms closing an account. There is no delete; it can be reopened. */
export function CloseAccountDialog({
  account,
  onClose,
  onSaved,
}: CloseAccountDialogProps) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startSave] = usePendingSave();

  function confirm() {
    if (pending) return;
    setError(null);
    startSave(async () => {
      const result = await setAccountClosedAction(account.id, true);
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
      title={`Close “${account.name}”?`}
      onClose={onClose}
      width="large"
      footerButtons={[
        { content: "Cancel", onClick: onClose, disabled: pending },
        {
          content: "Close account",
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
        A closed account stays in your history but stops counting toward Safe to
        Spend and your totals. Nothing is deleted, and you can reopen it later.
      </p>
    </Dialog>
  );
}
