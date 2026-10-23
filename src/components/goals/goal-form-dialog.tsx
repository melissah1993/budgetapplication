"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { Dialog, Flash, FormControl, Select, TextInput } from "@primer/react";
import {
  bucketMayFundGoal,
  isDebtPurposeGoalType,
} from "@/domain/goals/bucket-goal-compatibility";
import {
  PRIORITY_OPTIONS,
  goalTypeOptions,
  type FundingOptionView,
  type GoalFormValues,
} from "@/features/goals";
import type { GoalFormField, GoalPriority } from "@/lib/validation/goal";
import { saveGoalAction } from "@/server/actions/goals";
import type { GoalType } from "@/types/finance";
import styles from "./goals.module.css";

interface GoalFormDialogProps {
  /** Starting values; `initial.id` is null when creating a goal. */
  initial: GoalFormValues;
  fundingOptions: FundingOptionView[];
  debtOptions: { id: string; name: string }[];
  onClose: () => void;
}

/**
 * Create or edit a goal, including which bucket funds it. Amounts are sent as
 * the text the user typed; the server parses them.
 */
export function GoalFormDialog({
  initial,
  fundingOptions,
  debtOptions,
  onClose,
}: GoalFormDialogProps) {
  const formId = useId();
  // Focus starts in the first field, not on the dialog's close button.
  const nameRef = useRef<HTMLInputElement>(null);
  const editing = initial.id !== null;

  const [name, setName] = useState(initial.name);
  const [goalType, setGoalType] = useState<GoalType>(initial.goalType);
  const [goalAmount, setGoalAmount] = useState(initial.goalAmount);
  const [progressAmount, setProgressAmount] = useState(initial.progressAmount);
  const [targetDate, setTargetDate] = useState(initial.targetDate);
  const [priority, setPriority] = useState<GoalPriority>(initial.priority);
  const [fundingBucketId, setFundingBucketId] = useState(
    initial.fundingBucketId,
  );
  const [linkedDebtId, setLinkedDebtId] = useState(initial.linkedDebtId);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<GoalFormField, string>>
  >({});
  const [pending, startTransition] = useTransition();

  const isDebt = isDebtPurposeGoalType(goalType);

  // A bucket can be chosen when its type can fund this kind of goal and it is
  // free, or already funds this goal. The server enforces the same rule.
  const availableBuckets = fundingOptions.filter(
    (option) =>
      bucketMayFundGoal(option.bucketType, goalType) &&
      (option.fundsGoalId === null || option.fundsGoalId === initial.id),
  );

  function changeType(next: GoalType) {
    setGoalType(next);
    // Drop a selected bucket that could not fund the new type.
    const selected = fundingOptions.find(
      (option) => option.id === fundingBucketId,
    );
    if (selected && !bucketMayFundGoal(selected.bucketType, next)) {
      setFundingBucketId(null);
    }
    if (!isDebtPurposeGoalType(next)) setLinkedDebtId(null);
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (pending) return;
    setError(null);
    setFieldErrors({});

    startTransition(async () => {
      const result = await saveGoalAction({
        id: initial.id,
        name,
        goalType,
        goalAmount,
        progressAmount,
        targetDate,
        priority,
        fundingBucketId,
        linkedDebtId: isDebt ? linkedDebtId : null,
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
      title={editing ? "Edit goal" : "Add goal"}
      onClose={onClose}
      width="large"
      initialFocusRef={nameRef}
      footerButtons={[
        { content: "Cancel", onClick: onClose, disabled: pending },
        {
          content: editing ? "Save changes" : "Add goal",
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

        <div className={styles.formRow}>
          <FormControl>
            <FormControl.Label>Type</FormControl.Label>
            <Select
              block
              value={goalType}
              validationStatus={fieldErrors.goalType ? "error" : undefined}
              onChange={(e) => changeType(e.target.value as GoalType)}
            >
              {goalTypeOptions(editing ? initial.goalType : undefined).map(
                (option) => (
                  <Select.Option key={option.value} value={option.value}>
                    {option.label}
                  </Select.Option>
                ),
              )}
            </Select>
            {fieldErrors.goalType ? (
              <FormControl.Validation variant="error">
                {fieldErrors.goalType}
              </FormControl.Validation>
            ) : null}
          </FormControl>

          <FormControl>
            <FormControl.Label>Priority</FormControl.Label>
            <Select
              block
              value={priority}
              validationStatus={fieldErrors.priority ? "error" : undefined}
              onChange={(e) => setPriority(e.target.value as GoalPriority)}
            >
              {PRIORITY_OPTIONS.map((option) => (
                <Select.Option key={option.value} value={option.value}>
                  {option.label}
                </Select.Option>
              ))}
            </Select>
            {fieldErrors.priority ? (
              <FormControl.Validation variant="error">
                {fieldErrors.priority}
              </FormControl.Validation>
            ) : null}
          </FormControl>
        </div>

        <div className={styles.formRow}>
          <FormControl required>
            <FormControl.Label>
              {isDebt ? "Starting balance" : "Target amount"}
            </FormControl.Label>
            <TextInput
              block
              value={goalAmount}
              inputMode="decimal"
              autoComplete="off"
              leadingVisual="$"
              validationStatus={fieldErrors.goalAmount ? "error" : undefined}
              onChange={(e) => setGoalAmount(e.target.value)}
            />
            {fieldErrors.goalAmount ? (
              <FormControl.Validation variant="error">
                {fieldErrors.goalAmount}
              </FormControl.Validation>
            ) : isDebt ? (
              <FormControl.Caption>
                {linkedDebtId
                  ? "Kept as the balance from when the goal was created. The card shows the linked debt's balance."
                  : "The balance to pay off. The target is a $0 balance."}
              </FormControl.Caption>
            ) : null}
          </FormControl>

          <FormControl required>
            <FormControl.Label>
              {isDebt ? "Paid so far" : "Saved so far"}
            </FormControl.Label>
            <TextInput
              block
              value={progressAmount}
              inputMode="decimal"
              autoComplete="off"
              leadingVisual="$"
              validationStatus={
                fieldErrors.progressAmount ? "error" : undefined
              }
              onChange={(e) => setProgressAmount(e.target.value)}
            />
            {fieldErrors.progressAmount ? (
              <FormControl.Validation variant="error">
                {fieldErrors.progressAmount}
              </FormControl.Validation>
            ) : null}
          </FormControl>
        </div>

        <FormControl>
          <FormControl.Label>Target date (optional)</FormControl.Label>
          <TextInput
            block
            type="date"
            value={targetDate}
            validationStatus={fieldErrors.targetDate ? "error" : undefined}
            onChange={(e) => setTargetDate(e.target.value)}
          />
          {fieldErrors.targetDate ? (
            <FormControl.Validation variant="error">
              {fieldErrors.targetDate}
            </FormControl.Validation>
          ) : null}
        </FormControl>

        {isDebt ? (
          <FormControl>
            <FormControl.Label>Linked debt</FormControl.Label>
            <Select
              block
              value={linkedDebtId ?? ""}
              onChange={(e) => setLinkedDebtId(e.target.value || null)}
            >
              <Select.Option value="">Not linked</Select.Option>
              {debtOptions.map((debt) => (
                <Select.Option key={debt.id} value={debt.id}>
                  {debt.name}
                </Select.Option>
              ))}
            </Select>
            <FormControl.Caption>
              The goal reads this debt&apos;s balance and rate. The
              bucket&apos;s monthly amount is the payment in the payoff
              projection.
            </FormControl.Caption>
          </FormControl>
        ) : null}

        <FormControl>
          <FormControl.Label>Funded by</FormControl.Label>
          <Select
            block
            value={fundingBucketId ?? ""}
            validationStatus={fieldErrors.fundingBucketId ? "error" : undefined}
            onChange={(e) => setFundingBucketId(e.target.value || null)}
          >
            <Select.Option value="">No funding source</Select.Option>
            {availableBuckets.map((option) => (
              <Select.Option key={option.id} value={option.id}>
                {`${option.name} — ${option.monthly} / mo`}
              </Select.Option>
            ))}
          </Select>
          {fieldErrors.fundingBucketId ? (
            <FormControl.Validation variant="error">
              {fieldErrors.fundingBucketId}
            </FormControl.Validation>
          ) : availableBuckets.length === 0 ? (
            <FormControl.Caption>
              {isDebt
                ? "No debt bucket is free to fund this goal."
                : "No savings bucket is free to fund this goal."}{" "}
              Each bucket funds one goal. Add or free a bucket on the Budgets
              tab.
            </FormControl.Caption>
          ) : (
            <FormControl.Caption>
              The bucket&rsquo;s monthly amount is what funds this goal.
              Changing the goal never changes the bucket.
            </FormControl.Caption>
          )}
        </FormControl>

        {/* The dialog's buttons sit outside the form; this lets Enter save. */}
        <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
      </form>
    </Dialog>
  );
}
