"use client";

import { useMemo, useState } from "react";
import {
  FormControl,
  TextInput,
  Select,
  SegmentedControl,
  Text,
} from "@primer/react";
import { Dialog } from "@primer/react/experimental";
import {
  type ManagedGoal,
  type GoalType,
  type Priority,
  GOAL_TYPE_LABELS,
  GOAL_TYPE_ORDER,
  PRIORITY_LABELS,
  PRIORITY_ORDER,
  goalTracksCurrentAmount,
  validateGoal,
  isGoalValid,
} from "./goal-model";
import styles from "./goals.module.css";

interface GoalFormDialogProps {
  initial: ManagedGoal;
  existing: ManagedGoal[];
  mode: "create" | "edit";
  onSave: (goal: ManagedGoal) => void;
  onClose: () => void;
}

export function GoalFormDialog({
  initial,
  existing,
  mode,
  onSave,
  onClose,
}: GoalFormDialogProps) {
  const [draft, setDraft] = useState<ManagedGoal>(initial);
  const [touched, setTouched] = useState(false);

  const errors = useMemo(
    () => validateGoal(draft, existing),
    [draft, existing],
  );
  const valid = isGoalValid(errors);
  const showErr = touched;

  const isDebt = draft.type === "debt_payoff";
  const tracksCurrent = goalTracksCurrentAmount(draft.type);

  function patch(next: Partial<ManagedGoal>) {
    setDraft((prev) => ({ ...prev, ...next }));
  }

  function handleSave() {
    setTouched(true);
    if (!valid) return;
    onSave({ ...draft, name: draft.name.trim() });
  }

  return (
    <Dialog
      title={mode === "create" ? "Create goal" : "Edit goal"}
      subtitle="Set a target, your progress, and a monthly contribution."
      width="large"
      onClose={onClose}
      footerButtons={[
        { buttonType: "default", content: "Cancel", onClick: onClose },
        {
          buttonType: "primary",
          content: mode === "create" ? "Create goal" : "Save changes",
          onClick: handleSave,
          disabled: showErr && !valid,
        },
      ]}
    >
      <div className={styles.form}>
        <FormControl>
          <FormControl.Label>Goal name</FormControl.Label>
          <TextInput
            block
            autoFocus
            value={draft.name}
            placeholder="e.g. Emergency Fund"
            validationStatus={showErr && errors.name ? "error" : undefined}
            onChange={(e) => patch({ name: e.target.value })}
          />
          {showErr && errors.name ? (
            <FormControl.Validation variant="error">
              {errors.name}
            </FormControl.Validation>
          ) : (
            <FormControl.Caption>What are you saving for?</FormControl.Caption>
          )}
        </FormControl>

        <div className={styles.formRow}>
          <FormControl>
            <FormControl.Label>Goal type</FormControl.Label>
            <Select
              block
              value={draft.type}
              onChange={(e) => patch({ type: e.target.value as GoalType })}
            >
              {GOAL_TYPE_ORDER.map((t) => (
                <Select.Option key={t} value={t}>
                  {GOAL_TYPE_LABELS[t]}
                </Select.Option>
              ))}
            </Select>
            <FormControl.Caption>
              {isDebt
                ? "Debt payoff targets a $0 balance."
                : "Determines how progress is tracked."}
            </FormControl.Caption>
          </FormControl>

          {isDebt ? (
            <FormControl>
              <FormControl.Label>Current balance</FormControl.Label>
              <TextInput
                block
                type="number"
                min={0}
                step={100}
                leadingVisual="$"
                value={
                  Number.isFinite(draft.currentAmount) ? draft.currentAmount : 0
                }
                validationStatus={
                  showErr && errors.currentAmount ? "error" : undefined
                }
                onChange={(e) =>
                  patch({ currentAmount: Math.max(0, Number(e.target.value)) })
                }
              />
              {showErr && errors.currentAmount ? (
                <FormControl.Validation variant="error">
                  {errors.currentAmount}
                </FormControl.Validation>
              ) : (
                <FormControl.Caption>
                  Balance left to eliminate.
                </FormControl.Caption>
              )}
            </FormControl>
          ) : (
            <FormControl>
              <FormControl.Label>Target amount</FormControl.Label>
              <TextInput
                block
                type="number"
                min={0}
                step={100}
                leadingVisual="$"
                value={
                  Number.isFinite(draft.targetAmount) ? draft.targetAmount : 0
                }
                validationStatus={
                  showErr && errors.targetAmount ? "error" : undefined
                }
                onChange={(e) =>
                  patch({ targetAmount: Math.max(0, Number(e.target.value)) })
                }
              />
              {showErr && errors.targetAmount ? (
                <FormControl.Validation variant="error">
                  {errors.targetAmount}
                </FormControl.Validation>
              ) : (
                <FormControl.Caption>
                  How much you need in total.
                </FormControl.Caption>
              )}
            </FormControl>
          )}
        </div>

        <div className={styles.formRow}>
          {tracksCurrent ? (
            <FormControl>
              <FormControl.Label>Saved so far</FormControl.Label>
              <TextInput
                block
                type="number"
                min={0}
                step={100}
                leadingVisual="$"
                value={
                  Number.isFinite(draft.currentAmount) ? draft.currentAmount : 0
                }
                validationStatus={
                  showErr && errors.currentAmount ? "error" : undefined
                }
                onChange={(e) =>
                  patch({ currentAmount: Math.max(0, Number(e.target.value)) })
                }
              />
              {showErr && errors.currentAmount ? (
                <FormControl.Validation variant="error">
                  {errors.currentAmount}
                </FormControl.Validation>
              ) : (
                <FormControl.Caption>
                  Progress is user-entered until transaction import lands.
                </FormControl.Caption>
              )}
            </FormControl>
          ) : null}

          <FormControl>
            <FormControl.Label>Monthly contribution</FormControl.Label>
            <TextInput
              block
              type="number"
              min={0}
              step={25}
              leadingVisual="$"
              trailingVisual="/mo"
              value={
                Number.isFinite(draft.monthlyContribution)
                  ? draft.monthlyContribution
                  : 0
              }
              validationStatus={
                showErr && errors.monthlyContribution ? "error" : undefined
              }
              onChange={(e) =>
                patch({
                  monthlyContribution: Math.max(0, Number(e.target.value)),
                })
              }
            />
            {showErr && errors.monthlyContribution ? (
              <FormControl.Validation variant="error">
                {errors.monthlyContribution}
              </FormControl.Validation>
            ) : (
              <FormControl.Caption>
                Committed each horizon toward this goal.
              </FormControl.Caption>
            )}
          </FormControl>
        </div>

        <div className={styles.formRow}>
          <FormControl>
            <FormControl.Label>Target date (optional)</FormControl.Label>
            <TextInput
              block
              type="date"
              value={draft.targetDate}
              onChange={(e) => patch({ targetDate: e.target.value })}
            />
            <FormControl.Caption>
              When you&apos;d like to hit it.
            </FormControl.Caption>
          </FormControl>

          <div className={styles.field}>
            <span className={styles.fieldLabel}>Priority</span>
            <SegmentedControl aria-label="Goal priority" size="small">
              {PRIORITY_ORDER.map((p) => (
                <SegmentedControl.Button
                  key={p}
                  selected={draft.priority === p}
                  onClick={() => patch({ priority: p as Priority })}
                >
                  {PRIORITY_LABELS[p]}
                </SegmentedControl.Button>
              ))}
            </SegmentedControl>
            <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
              Higher priority goals are funded first.
            </Text>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
