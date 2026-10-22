"use client";

import { useState, useTransition } from "react";
import { Button, Flash, ProgressBar } from "@primer/react";
import { GoalIcon, InfoIcon, PlusIcon } from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  GOALS_DESCRIPTION,
  emptyGoalForm,
  type GoalCardView,
  type GoalsViewModel,
} from "@/features/goals";
import { setGoalStatusAction } from "@/server/actions/goals";
import { GoalFormDialog } from "./goal-form-dialog";
import { GoalStatusDialog } from "./goal-status-dialog";
import styles from "./goals.module.css";

type OpenDialog =
  | { kind: "create" }
  | { kind: "edit"; goal: GoalCardView }
  | { kind: "complete" | "archive"; goal: GoalCardView }
  | null;

export function GoalsView({
  open,
  completed,
  archived,
  fundingOptions,
  debtOptions,
}: GoalsViewModel) {
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const closeDialog = () => setDialog(null);

  /** Pause, resume, and reactivate release nothing, so they do not ask first. */
  function setStatus(goalId: string, status: "active" | "paused") {
    setStatusError(null);
    setBusyId(goalId);
    startTransition(async () => {
      const result = await setGoalStatusAction(goalId, status);
      setBusyId(null);
      if (!result.ok) setStatusError(result.error);
    });
  }

  const addButton = (
    <Button
      variant="primary"
      leadingVisual={PlusIcon}
      onClick={() => setDialog({ kind: "create" })}
    >
      Add goal
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Goals"
        description={GOALS_DESCRIPTION}
        actions={addButton}
      />

      <div className={styles.stack}>
        {statusError ? <Flash variant="danger">{statusError}</Flash> : null}

        {open.length === 0 ? (
          <EmptyState
            icon={GoalIcon}
            variant="outlined"
            title="No active goals"
            description="Add a goal and link it to the bucket that funds it to see where it is projected to land."
            action={addButton}
          />
        ) : (
          <ul className={styles.goals}>
            {open.map((goal) => (
              <li key={goal.id}>
                <Card as="article" aria-labelledby={`goal-${goal.id}-name`}>
                  <div className={styles.goalHead}>
                    <div className={styles.goalTitle}>
                      <h2
                        id={`goal-${goal.id}-name`}
                        className={styles.goalName}
                      >
                        {goal.name}
                      </h2>
                      <p className={styles.goalMeta}>
                        {goal.typeLabel} &middot; {goal.priorityLabel}
                      </p>
                    </div>
                    <div className={styles.badges}>
                      {goal.badges.map((badge) => (
                        <StatusBadge key={badge.label} status={badge.tone}>
                          {badge.label}
                        </StatusBadge>
                      ))}
                    </div>
                  </div>

                  <p className={styles.amount}>{goal.amountLabel}</p>
                  {goal.progress === null ? null : (
                    <ProgressBar
                      progress={goal.progress}
                      barSize="small"
                      aria-label={`${goal.name} progress`}
                    />
                  )}

                  <ul className={styles.facts}>
                    <li>{goal.fundingLabel}</li>
                    <li>{goal.targetDateLabel}</li>
                    {goal.forecastLabel ? <li>{goal.forecastLabel}</li> : null}
                    {goal.requiredLabel ? <li>{goal.requiredLabel}</li> : null}
                  </ul>

                  {goal.assumptions.length > 0 ? (
                    <details className={styles.assumptions}>
                      <summary>
                        <InfoIcon size={12} />
                        <span>Assumptions behind this projection</span>
                      </summary>
                      <ul className={styles.bullets}>
                        {goal.assumptions.map((assumption) => (
                          <li key={assumption}>{assumption}</li>
                        ))}
                      </ul>
                    </details>
                  ) : null}

                  <div className={styles.actions}>
                    <Button
                      size="small"
                      aria-label={`Edit ${goal.name}`}
                      onClick={() => setDialog({ kind: "edit", goal })}
                    >
                      Edit
                    </Button>
                    {goal.status === "paused" ? (
                      <Button
                        size="small"
                        loading={busyId === goal.id}
                        aria-label={`Resume ${goal.name}`}
                        onClick={() => setStatus(goal.id, "active")}
                      >
                        Resume
                      </Button>
                    ) : (
                      <Button
                        size="small"
                        loading={busyId === goal.id}
                        aria-label={`Pause ${goal.name}`}
                        onClick={() => setStatus(goal.id, "paused")}
                      >
                        Pause
                      </Button>
                    )}
                    <Button
                      size="small"
                      aria-label={`Mark ${goal.name} complete`}
                      onClick={() => setDialog({ kind: "complete", goal })}
                    >
                      Mark complete
                    </Button>
                    <Button
                      size="small"
                      variant="invisible"
                      aria-label={`Archive ${goal.name}`}
                      onClick={() => setDialog({ kind: "archive", goal })}
                    >
                      Archive
                    </Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}

        <ClosedGoals
          summary="Completed goals"
          goals={completed}
          busyId={busyId}
          onReactivate={(goalId) => setStatus(goalId, "active")}
        />
        <ClosedGoals
          summary="Archived goals"
          goals={archived}
          busyId={busyId}
          onReactivate={(goalId) => setStatus(goalId, "active")}
        />
      </div>

      {dialog?.kind === "create" ? (
        <GoalFormDialog
          initial={emptyGoalForm()}
          fundingOptions={fundingOptions}
          debtOptions={debtOptions}
          onClose={closeDialog}
        />
      ) : null}
      {dialog?.kind === "edit" ? (
        <GoalFormDialog
          initial={dialog.goal.form}
          fundingOptions={fundingOptions}
          debtOptions={debtOptions}
          onClose={closeDialog}
        />
      ) : null}
      {dialog?.kind === "complete" || dialog?.kind === "archive" ? (
        <GoalStatusDialog
          goal={dialog.goal}
          change={dialog.kind}
          onClose={closeDialog}
        />
      ) : null}
    </>
  );
}

/** Completed or archived goals: out of the way, and one click to bring back. */
function ClosedGoals({
  summary,
  goals,
  busyId,
  onReactivate,
}: {
  summary: string;
  goals: GoalCardView[];
  busyId: string | null;
  onReactivate: (goalId: string) => void;
}) {
  if (goals.length === 0) return null;

  return (
    <details className={styles.section}>
      <summary>
        {summary} ({goals.length})
      </summary>
      <div className={styles.sectionBody}>
        <Card variant="subtle" padding="none">
          <ul className={styles.rows}>
            {goals.map((goal) => (
              <li key={goal.id} className={styles.row}>
                <div>
                  <span className={styles.rowName}>{goal.name}</span>
                  <div className={styles.rowMeta}>
                    <span>{goal.typeLabel}</span>
                    <span>{goal.amountLabel}</span>
                  </div>
                </div>
                <Button
                  size="small"
                  loading={busyId === goal.id}
                  aria-label={`Reactivate ${goal.name}`}
                  onClick={() => onReactivate(goal.id)}
                >
                  Reactivate
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </details>
  );
}
