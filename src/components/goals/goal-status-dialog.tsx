"use client";

import { useState } from "react";
import { usePendingSave } from "@/components/ui/use-pending-save";
import { Dialog, Flash } from "@primer/react";
import type { GoalCardView } from "@/features/goals";
import { setGoalStatusAction } from "@/server/actions/goals";
import styles from "./goals.module.css";

interface GoalStatusDialogProps {
  goal: GoalCardView;
  /** The two changes that release a funding bucket and so ask first. */
  change: "complete" | "archive";
  onClose: () => void;
}

/**
 * Confirms completing or archiving a goal, naming the bucket that would stop
 * funding it. There is no delete: either can be undone by reactivating.
 */
export function GoalStatusDialog({
  goal,
  change,
  onClose,
}: GoalStatusDialogProps) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startSave] = usePendingSave();
  const completing = change === "complete";

  function confirm() {
    if (pending) return;
    setError(null);
    startSave(async () => {
      const result = await setGoalStatusAction(
        goal.id,
        completing ? "completed" : "cancelled",
      );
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
      title={
        completing ? `Mark “${goal.name}” complete?` : `Archive “${goal.name}”?`
      }
      onClose={onClose}
      width="large"
      footerButtons={[
        { content: "Cancel", onClick: onClose, disabled: pending },
        {
          content: completing ? "Mark complete" : "Archive goal",
          buttonType: completing ? "primary" : "danger",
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

      {goal.fundingBucketName ? (
        <p className={styles.dialogText}>
          &ldquo;{goal.fundingBucketName}&rdquo; will stop funding this goal.
          The bucket stays in your plan with its monthly amount, no longer
          assigned to a goal.
        </p>
      ) : null}
      <p className={styles.dialogText}>
        {completing
          ? "The goal moves to your completed list."
          : "The goal leaves your active list. Nothing is deleted."}{" "}
        You can reactivate it later; its funding link is not restored.
      </p>
    </Dialog>
  );
}
