"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { Dialog, Flash, FormControl, Select, TextInput } from "@primer/react";
import { CurrencyInput } from "@/components/ui/currency-input";
import type {
  LedgerOption,
  ManualEntryOptions,
  ManualKindOption,
} from "@/features/transactions";
import type { ManualEntryKind } from "@/domain/cash-flow/manual-entry";
import { centsToDollarInput } from "@/lib/money/parse";
import {
  MANUAL_DESCRIPTION_MAX,
  type ManualTransactionField,
} from "@/lib/validation/manual-transaction";
import { addManualTransactionAction } from "@/server/actions/transactions";
import styles from "./transactions.module.css";

interface AddTransactionDialogProps {
  options: ManualEntryOptions;
  buckets: LedgerOption[];
  /** The account the ledger is filtered to, to start the form on it. */
  initialAccountId: string | null;
  onClose: () => void;
  /** Called with the entry's date once it is saved. */
  onSaved: (occurredOn: string) => void;
}

/**
 * Adds a transaction typed in by hand (rules.md Transactions #14). Money
 * moved to another of the user's accounts names that account too, and is
 * saved on both, so it is never counted as spending or income.
 */
export function AddTransactionDialog({
  options,
  buckets,
  initialAccountId,
  onClose,
  onSaved,
}: AddTransactionDialogProps) {
  const descriptionRef = useRef<HTMLInputElement>(null);
  const [accountId, setAccountId] = useState(
    options.accounts.find((a) => a.value === initialAccountId)?.value ??
      options.accounts[0]!.value,
  );
  const account = options.accounts.find((a) => a.value === accountId)!;
  const [kindValue, setKindValue] = useState<ManualEntryKind>(
    account.kinds[0]!.value,
  );
  // The chosen kind, or the account's first when it doesn't offer it.
  const kind: ManualKindOption =
    account.kinds.find((k) => k.value === kindValue) ?? account.kinds[0]!;
  const targets = kind.movement
    ? options.targets[kind.value as keyof ManualEntryOptions["targets"]].filter(
        (t) => t.value !== accountId,
      )
    : [];
  const [targetValue, setTargetValue] = useState("");
  const toAccountId = kind.movement
    ? (targets.find((t) => t.value === targetValue)?.value ??
      targets[0]?.value ??
      null)
    : null;
  const [occurredOn, setOccurredOn] = useState(options.today);
  const [amountCents, setAmountCents] = useState<bigint | null>(null);
  const [description, setDescription] = useState("");
  const [bucket, setBucket] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<ManualTransactionField, string>>
  >({});
  const [pending, startTransition] = useTransition();

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (pending) return;
    setError(null);
    setFieldErrors({});
    startTransition(async () => {
      const result = await addManualTransactionAction({
        kind: kind.value,
        accountId,
        toAccountId,
        occurredOn,
        amount: amountCents === null ? "" : centsToDollarInput(amountCents),
        description,
        bucketId: kind.takesBucket && bucket ? bucket : null,
      });
      if (result.ok) {
        onSaved(occurredOn);
        return;
      }
      setError(result.error);
      setFieldErrors(result.fieldErrors ?? {});
    });
  }

  return (
    <Dialog
      title="Add transaction"
      onClose={onClose}
      width="large"
      initialFocusRef={descriptionRef}
      footerButtons={[
        { content: "Cancel", onClick: onClose, disabled: pending },
        {
          content: "Add transaction",
          buttonType: "primary",
          onClick: () => submit(),
          loading: pending,
        },
      ]}
    >
      <form className={styles.dialogBody} onSubmit={submit} noValidate>
        {error ? <Flash variant="danger">{error}</Flash> : null}

        <FormControl required>
          <FormControl.Label>Description</FormControl.Label>
          <TextInput
            ref={descriptionRef}
            block
            value={description}
            maxLength={MANUAL_DESCRIPTION_MAX}
            placeholder="Where or what it was"
            validationStatus={fieldErrors.description ? "error" : undefined}
            onChange={(e) => setDescription(e.target.value)}
          />
          {fieldErrors.description ? (
            <FormControl.Validation variant="error">
              {fieldErrors.description}
            </FormControl.Validation>
          ) : null}
        </FormControl>

        <FormControl required>
          <FormControl.Label>Account</FormControl.Label>
          <Select
            block
            value={accountId}
            validationStatus={fieldErrors.accountId ? "error" : undefined}
            onChange={(e) => setAccountId(e.target.value)}
          >
            {options.accounts.map((option) => (
              <Select.Option key={option.value} value={option.value}>
                {option.label}
              </Select.Option>
            ))}
          </Select>
          {fieldErrors.accountId ? (
            <FormControl.Validation variant="error">
              {fieldErrors.accountId}
            </FormControl.Validation>
          ) : null}
        </FormControl>

        <FormControl required>
          <FormControl.Label>What happened</FormControl.Label>
          <Select
            block
            value={kind.value}
            onChange={(e) => setKindValue(e.target.value as ManualEntryKind)}
          >
            {account.kinds.map((option) => (
              <Select.Option key={option.value} value={option.value}>
                {option.label}
              </Select.Option>
            ))}
          </Select>
          <FormControl.Caption>
            {kind.movement
              ? "Saved on both accounts, and never counted as spending or income."
              : "A purchase on a credit card is spending; paying the card is not."}
          </FormControl.Caption>
        </FormControl>

        {kind.movement ? (
          <FormControl required>
            <FormControl.Label>To account</FormControl.Label>
            <Select
              block
              value={toAccountId ?? ""}
              validationStatus={fieldErrors.toAccountId ? "error" : undefined}
              onChange={(e) => setTargetValue(e.target.value)}
            >
              {targets.map((option) => (
                <Select.Option key={option.value} value={option.value}>
                  {option.label}
                </Select.Option>
              ))}
            </Select>
            {fieldErrors.toAccountId ? (
              <FormControl.Validation variant="error">
                {fieldErrors.toAccountId}
              </FormControl.Validation>
            ) : null}
          </FormControl>
        ) : null}

        <FormControl required>
          <FormControl.Label>Date</FormControl.Label>
          <TextInput
            block
            type="date"
            value={occurredOn}
            max={options.today}
            validationStatus={fieldErrors.occurredOn ? "error" : undefined}
            onChange={(e) => setOccurredOn(e.target.value)}
          />
          {fieldErrors.occurredOn ? (
            <FormControl.Validation variant="error">
              {fieldErrors.occurredOn}
            </FormControl.Validation>
          ) : null}
        </FormControl>

        <CurrencyInput
          label="Amount"
          mode="cents"
          value={amountCents}
          onChange={setAmountCents}
          required
          caption="The amount as a positive number; the type says which way it moved."
          validationMessage={fieldErrors.amount}
        />

        {kind.takesBucket && buckets.length > 0 ? (
          <FormControl>
            <FormControl.Label>Bucket</FormControl.Label>
            <Select
              block
              value={bucket}
              onChange={(e) => setBucket(e.target.value)}
            >
              <Select.Option value="">No bucket</Select.Option>
              {buckets.map((option) => (
                <Select.Option key={option.value} value={option.value}>
                  {option.label}
                </Select.Option>
              ))}
            </Select>
          </FormControl>
        ) : null}

        <p className={styles.caption}>
          Your account balances stay as you last confirmed them. If you import a
          statement that also has this transaction, void one of the two.
        </p>

        {/* The dialog's buttons sit outside the form; this lets Enter save. */}
        <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
      </form>
    </Dialog>
  );
}
