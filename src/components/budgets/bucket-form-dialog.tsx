"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { usePendingSave } from "@/components/ui/use-pending-save";
import { Dialog, Flash, FormControl, Select, TextInput } from "@primer/react";
import {
  CAP_OPTIONS,
  bucketTypeOptions,
  type BucketView,
  type CapType,
} from "@/features/budgets";
import type { BucketFormField } from "@/lib/validation/budget-bucket";
import { saveBucketAction } from "@/server/actions/budgets";
import type { BucketType } from "@/types/finance";
import styles from "./budgets.module.css";

interface BucketFormDialogProps {
  /** The bucket being edited, or null to create one. */
  bucket: BucketView | null;
  onClose: () => void;
}

/**
 * Create or edit a bucket: name, type, monthly amount, and limit in one save.
 * The amount is sent as the text the user typed; the server parses it.
 */
export function BucketFormDialog({ bucket, onClose }: BucketFormDialogProps) {
  const formId = useId();
  // Focus starts in the first field, not on the dialog's close button, so
  // typing and Enter work as soon as the dialog opens.
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(bucket?.name ?? "");
  const [monthlyTarget, setMonthlyTarget] = useState(
    bucket?.plannedInput ?? "",
  );
  const [bucketType, setBucketType] = useState<BucketType>(
    bucket?.bucketType ?? "essential",
  );
  const [capType, setCapType] = useState<CapType>(bucket?.capType ?? "none");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<BucketFormField, string>>
  >({});
  const [pending, startSave] = usePendingSave();

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (pending) return;
    setError(null);
    setFieldErrors({});

    startSave(async () => {
      const result = await saveBucketAction({
        id: bucket?.id ?? null,
        name,
        monthlyTarget,
        bucketType,
        capType,
      });
      if (result.ok) {
        onClose();
        return;
      }
      setError(result.error);
      setFieldErrors(result.fieldErrors ?? {});
    });
  }

  return (
    <Dialog
      title={bucket ? "Edit bucket" : "Add bucket"}
      onClose={onClose}
      width="large"
      initialFocusRef={nameRef}
      footerButtons={[
        { content: "Cancel", onClick: onClose, disabled: pending },
        {
          content: bucket ? "Save changes" : "Add bucket",
          buttonType: "primary",
          onClick: () => submit(),
          loading: pending,
        },
      ]}
    >
      <form id={formId} className={styles.form} onSubmit={submit} noValidate>
        {error ? <Flash variant="danger">{error}</Flash> : null}

        <FormControl required>
          <FormControl.Label>Name</FormControl.Label>
          <TextInput
            ref={nameRef}
            block
            value={name}
            maxLength={120}
            autoComplete="off"
            validationStatus={fieldErrors.name ? "error" : undefined}
            onChange={(e) => setName(e.target.value)}
          />
          {fieldErrors.name ? (
            <FormControl.Validation variant="error">
              {fieldErrors.name}
            </FormControl.Validation>
          ) : null}
        </FormControl>

        <FormControl required>
          <FormControl.Label>Monthly amount</FormControl.Label>
          <TextInput
            block
            value={monthlyTarget}
            inputMode="decimal"
            autoComplete="off"
            leadingVisual="$"
            trailingVisual="/mo"
            validationStatus={fieldErrors.monthlyTarget ? "error" : undefined}
            onChange={(e) => setMonthlyTarget(e.target.value)}
          />
          {fieldErrors.monthlyTarget ? (
            <FormControl.Validation variant="error">
              {fieldErrors.monthlyTarget}
            </FormControl.Validation>
          ) : (
            <FormControl.Caption>
              Applies to this month and every month after. Earlier months keep
              the amounts they were planned with.
            </FormControl.Caption>
          )}
        </FormControl>

        <div className={styles.formRow}>
          <FormControl>
            <FormControl.Label>Type</FormControl.Label>
            <Select
              block
              value={bucketType}
              validationStatus={fieldErrors.bucketType ? "error" : undefined}
              onChange={(e) => setBucketType(e.target.value as BucketType)}
            >
              {bucketTypeOptions(bucket?.bucketType).map((option) => (
                <Select.Option key={option.value} value={option.value}>
                  {option.label}
                </Select.Option>
              ))}
            </Select>
            {fieldErrors.bucketType ? (
              <FormControl.Validation variant="error">
                {fieldErrors.bucketType}
              </FormControl.Validation>
            ) : bucket?.fundedGoal ? (
              <FormControl.Caption>
                Funds the goal &ldquo;{bucket.fundedGoal.name}&rdquo;, so the
                type must stay one that can fund it.
              </FormControl.Caption>
            ) : null}
          </FormControl>

          <FormControl>
            <FormControl.Label>Limit</FormControl.Label>
            <Select
              block
              value={capType}
              validationStatus={fieldErrors.capType ? "error" : undefined}
              onChange={(e) => setCapType(e.target.value as CapType)}
            >
              {CAP_OPTIONS.map((option) => (
                <Select.Option key={option.value} value={option.value}>
                  {option.label}
                </Select.Option>
              ))}
            </Select>
            {fieldErrors.capType ? (
              <FormControl.Validation variant="error">
                {fieldErrors.capType}
              </FormControl.Validation>
            ) : null}
          </FormControl>
        </div>

        {/* The dialog's buttons sit outside the form; this lets Enter save. */}
        <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
      </form>
    </Dialog>
  );
}
