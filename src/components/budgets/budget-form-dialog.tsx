"use client";

import { useMemo, useState } from "react";
import { FormControl, TextInput, Select, Checkbox, Text } from "@primer/react";
import { Dialog } from "@primer/react/experimental";
import {
  type ManagedBucket,
  type BucketType,
  type LimitMode,
  BUCKET_TYPE_LABELS,
  BUCKET_TYPE_ORDER,
  LIMIT_MODE_LABELS,
  LIMIT_MODE_ORDER,
  validateBucket,
  isBucketValid,
} from "./budget-model";
import styles from "./budgets.module.css";

interface BudgetFormDialogProps {
  /** The bucket being edited, or a fresh draft for "create". */
  initial: ManagedBucket;
  /** Existing buckets, used for duplicate-name validation. */
  existing: ManagedBucket[];
  mode: "create" | "edit";
  onSave: (bucket: ManagedBucket) => void;
  onClose: () => void;
}

export function BudgetFormDialog({
  initial,
  existing,
  mode,
  onSave,
  onClose,
}: BudgetFormDialogProps) {
  const [draft, setDraft] = useState<ManagedBucket>(initial);
  const [touched, setTouched] = useState(false);

  const errors = useMemo(
    () => validateBucket(draft, existing),
    [draft, existing],
  );
  const valid = isBucketValid(errors);

  function patch(next: Partial<ManagedBucket>) {
    setDraft((prev) => ({ ...prev, ...next }));
  }

  function handleSave() {
    setTouched(true);
    if (!valid) {
      return;
    }
    onSave({
      ...draft,
      name: draft.name.trim(),
      limitAmount: draft.limitMode === "none" ? null : draft.limitAmount,
    });
  }

  const showErr = touched;

  return (
    <Dialog
      title={mode === "create" ? "Create budget bucket" : "Edit budget bucket"}
      subtitle="Set the category, monthly target, and an optional spending limit."
      width="large"
      onClose={onClose}
      footerButtons={[
        { buttonType: "default", content: "Cancel", onClick: onClose },
        {
          buttonType: "primary",
          content: mode === "create" ? "Create bucket" : "Save changes",
          onClick: handleSave,
          disabled: showErr && !valid,
        },
      ]}
    >
      <div className={styles.form}>
        <FormControl>
          <FormControl.Label>Bucket name</FormControl.Label>
          <TextInput
            block
            autoFocus
            value={draft.name}
            placeholder="e.g. Groceries"
            validationStatus={showErr && errors.name ? "error" : undefined}
            onChange={(e) => patch({ name: e.target.value })}
          />
          {showErr && errors.name ? (
            <FormControl.Validation variant="error">
              {errors.name}
            </FormControl.Validation>
          ) : (
            <FormControl.Caption>
              A plain, recognizable category name.
            </FormControl.Caption>
          )}
        </FormControl>

        <div className={styles.formRow}>
          <FormControl>
            <FormControl.Label>Bucket type</FormControl.Label>
            <Select
              block
              value={draft.type}
              onChange={(e) => patch({ type: e.target.value as BucketType })}
            >
              {BUCKET_TYPE_ORDER.map((t) => (
                <Select.Option key={t} value={t}>
                  {BUCKET_TYPE_LABELS[t]}
                </Select.Option>
              ))}
            </Select>
            <FormControl.Caption>
              How this spending is classified.
            </FormControl.Caption>
          </FormControl>

          <FormControl>
            <FormControl.Label>Monthly target</FormControl.Label>
            <TextInput
              block
              type="number"
              min={0}
              step={10}
              leadingVisual="$"
              trailingVisual="/mo"
              value={
                Number.isFinite(draft.monthlyTarget) ? draft.monthlyTarget : 0
              }
              validationStatus={
                showErr && errors.monthlyTarget ? "error" : undefined
              }
              onChange={(e) => patch({ monthlyTarget: Number(e.target.value) })}
            />
            {showErr && errors.monthlyTarget ? (
              <FormControl.Validation variant="error">
                {errors.monthlyTarget}
              </FormControl.Validation>
            ) : (
              <FormControl.Caption>
                What you plan to allocate each month.
              </FormControl.Caption>
            )}
          </FormControl>
        </div>

        <div className={styles.formRow}>
          <FormControl>
            <FormControl.Label>Spending limit</FormControl.Label>
            <Select
              block
              value={draft.limitMode}
              onChange={(e) =>
                patch({
                  limitMode: e.target.value as LimitMode,
                  limitAmount:
                    e.target.value === "none"
                      ? null
                      : (draft.limitAmount ?? draft.monthlyTarget),
                })
              }
            >
              {LIMIT_MODE_ORDER.map((m) => (
                <Select.Option key={m} value={m}>
                  {LIMIT_MODE_LABELS[m]}
                </Select.Option>
              ))}
            </Select>
            <FormControl.Caption>
              {draft.limitMode === "hard"
                ? "Hard limits flag spending that goes over."
                : draft.limitMode === "soft"
                  ? "Soft limits warn as you approach them."
                  : "Optional guardrail for this bucket."}
            </FormControl.Caption>
          </FormControl>

          <FormControl disabled={draft.limitMode === "none"}>
            <FormControl.Label>Limit amount</FormControl.Label>
            <TextInput
              block
              type="number"
              min={0}
              step={10}
              leadingVisual="$"
              disabled={draft.limitMode === "none"}
              value={
                draft.limitAmount !== null && Number.isFinite(draft.limitAmount)
                  ? draft.limitAmount
                  : ""
              }
              validationStatus={
                showErr && errors.limitAmount ? "error" : undefined
              }
              onChange={(e) =>
                patch({
                  limitAmount:
                    e.target.value === "" ? null : Number(e.target.value),
                })
              }
            />
            {showErr && errors.limitAmount ? (
              <FormControl.Validation variant="error">
                {errors.limitAmount}
              </FormControl.Validation>
            ) : (
              <FormControl.Caption>
                {draft.limitMode === "none"
                  ? "No limit set."
                  : "The cap this bucket is measured against."}
              </FormControl.Caption>
            )}
          </FormControl>
        </div>

        <FormControl>
          <Checkbox
            checked={draft.active}
            onChange={(e) => patch({ active: e.target.checked })}
          />
          <FormControl.Label>Active bucket</FormControl.Label>
          <FormControl.Caption>
            Active buckets are part of your working budget. Archived buckets are
            kept for history.
          </FormControl.Caption>
        </FormControl>

        <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
          Spent, pending, and remaining amounts appear here once transaction
          import is connected.
        </Text>
      </div>
    </Dialog>
  );
}
