"use client";

import { useState, useTransition } from "react";
import { Checkbox, Dialog, Flash, FormControl, Select } from "@primer/react";
import {
  takesBucket,
  type LedgerOption,
  type LedgerRowView,
} from "@/features/transactions";
import type { CorrectionInput } from "@/lib/validation/correction";
import {
  correctTransactionsAction,
  voidManualTransactionAction,
} from "@/server/actions/transactions";
import type { TransactionType } from "@/types/finance";
import styles from "./transactions.module.css";

/** Types that count as spending, so "Count toward spending" means something. */
const SPENDING_TYPES = new Set<TransactionType>([
  "purchase",
  "fee",
  "interest",
  "cash_withdrawal",
]);

interface TransactionEditDialogProps {
  row: LedgerRowView;
  /** Other rows this month from the same merchant that can take a bucket. */
  siblings: LedgerRowView[];
  buckets: LedgerOption[];
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Corrects one transaction, and optionally its merchant's other rows this
 * month (rules.md Transactions #12; US-032, US-151). The bank's own
 * description is shown and never editable (Transactions #11). Every change
 * is audited by the database.
 */
export function TransactionEditDialog({
  row,
  siblings,
  buckets,
  onClose,
  onSaved,
}: TransactionEditDialogProps) {
  const start = row.edit;
  const [type, setType] = useState<TransactionType>(start.type);
  const [bucket, setBucket] = useState(start.bucketId ?? "");
  const [reviewed, setReviewed] = useState(true);
  const [counts, setCounts] = useState(start.countsTowardSpending);
  const [applyToOthers, setApplyToOthers] = useState(false);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingVoid, setConfirmingVoid] = useState(false);
  const [pending, startTransition] = useTransition();

  function voidEntry() {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      const result = await voidManualTransactionAction(row.id);
      if (result.ok) {
        onSaved();
        return;
      }
      setError(result.error);
      setConfirmingVoid(false);
    });
  }

  const typeChanged = type !== start.type;
  const bucketAllowed = takesBucket(type);
  const chosenBucket = bucketAllowed ? bucket || null : null;
  const bucketChanged = chosenBucket !== start.bucketId;
  const offerOthers = siblings.length > 0 && !typeChanged && bucketAllowed;
  const bucketName = buckets.find((b) => b.value === chosenBucket)?.label;

  function save() {
    if (pending) return;
    const others = offerOthers && applyToOthers;
    const input: CorrectionInput = { ids: [row.id] };
    if (others) input.ids.push(...siblings.map((s) => s.id));
    if (typeChanged) input.transactionType = type;
    if (bucketChanged || (others && chosenBucket !== null)) {
      input.bucketId = chosenBucket;
    }
    if (start.needsReview && reviewed) input.reviewed = true;
    if (SPENDING_TYPES.has(type) && counts !== start.countsTowardSpending) {
      input.countsTowardSpending = counts;
    }
    if (remember && chosenBucket !== null) input.remember = true;

    if (
      input.transactionType === undefined &&
      input.bucketId === undefined &&
      input.reviewed === undefined &&
      input.countsTowardSpending === undefined
    ) {
      onClose();
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await correctTransactionsAction(input);
      if (result.ok) {
        onSaved();
        return;
      }
      setError(result.error);
    });
  }

  return (
    <Dialog
      title="Edit transaction"
      onClose={onClose}
      width="large"
      footerButtons={
        confirmingVoid
          ? [
              {
                content: "Keep it",
                onClick: () => setConfirmingVoid(false),
                disabled: pending,
              },
              {
                content: "Void entry",
                buttonType: "danger",
                onClick: voidEntry,
                loading: pending,
              },
            ]
          : [
              ...(start.voidable
                ? [
                    {
                      content: "Void entry",
                      buttonType: "danger" as const,
                      onClick: () => setConfirmingVoid(true),
                      disabled: pending,
                    },
                  ]
                : []),
              { content: "Cancel", onClick: onClose, disabled: pending },
              {
                content: "Save changes",
                buttonType: "primary" as const,
                onClick: save,
                loading: pending,
              },
            ]
      }
    >
      <div className={styles.dialogBody}>
        {error ? <Flash variant="danger">{error}</Flash> : null}
        {confirmingVoid ? (
          <Flash variant="warning">
            Void this entry? It stays in the ledger marked voided and stops
            counting.
            {row.edit.type === "transfer_in" ||
            row.edit.type === "transfer_out" ||
            row.edit.type === "credit_card_payment" ||
            row.edit.type === "debt_payment"
              ? " The other account's side is voided with it."
              : ""}
          </Flash>
        ) : null}

        <dl className={styles.facts}>
          <div>
            <dt>Date</dt>
            <dd>{row.date}</dd>
          </div>
          <div>
            <dt>Amount</dt>
            <dd>{row.amount}</dd>
          </div>
          <div>
            <dt>Account</dt>
            <dd>{row.account}</dd>
          </div>
          <div className={styles.factWide}>
            <dt>
              {start.entered
                ? "Your description"
                : "Description from your bank"}
            </dt>
            <dd>{row.raw ?? row.merchant}</dd>
          </div>
        </dl>
        <p className={styles.caption}>
          {start.entered
            ? "You added this transaction. To change its date or amount, void it and add it again."
            : "The bank's description, date, and amount stay as imported."}{" "}
          Every change you make here is recorded.
        </p>

        <FormControl>
          <FormControl.Label>Type</FormControl.Label>
          <Select
            block
            value={type}
            disabled={start.typeOptions.length === 1}
            onChange={(e) => setType(e.target.value as TransactionType)}
          >
            {start.typeOptions.map((option) => (
              <Select.Option key={option.value} value={option.value}>
                {option.label}
              </Select.Option>
            ))}
          </Select>
          {start.typeLockedReason ? (
            <FormControl.Caption>{start.typeLockedReason}</FormControl.Caption>
          ) : (
            <FormControl.Caption>
              Transfers and card payments are never counted as spending.
            </FormControl.Caption>
          )}
        </FormControl>

        {bucketAllowed ? (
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
        ) : (
          <p className={styles.caption}>
            {start.bucketId
              ? "This type doesn't go in a bucket, so saving takes it out of its bucket."
              : "This type doesn't go in a bucket."}
          </p>
        )}

        {SPENDING_TYPES.has(type) ? (
          <FormControl layout="horizontal">
            <Checkbox
              checked={counts}
              onChange={(e) => setCounts(e.target.checked)}
            />
            <FormControl.Label>Count toward spending</FormControl.Label>
            <FormControl.Caption>
              Turn off for a one-off you don&apos;t want in your totals.
            </FormControl.Caption>
          </FormControl>
        ) : null}

        {start.needsReview ? (
          <FormControl layout="horizontal">
            <Checkbox
              checked={reviewed}
              onChange={(e) => setReviewed(e.target.checked)}
            />
            <FormControl.Label>Mark as reviewed</FormControl.Label>
          </FormControl>
        ) : null}

        {offerOthers ? (
          <FormControl layout="horizontal">
            <Checkbox
              checked={applyToOthers}
              onChange={(e) => setApplyToOthers(e.target.checked)}
            />
            <FormControl.Label>
              Also apply to {siblings.length} other{" "}
              {siblings.length === 1 ? "transaction" : "transactions"} from{" "}
              {row.merchant} this month
            </FormControl.Label>
          </FormControl>
        ) : null}

        {chosenBucket !== null && start.merchantKey.length >= 3 ? (
          <FormControl layout="horizontal">
            <Checkbox
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            <FormControl.Label>
              Put {row.merchant} in {bucketName} on future imports
            </FormControl.Label>
          </FormControl>
        ) : null}
      </div>
    </Dialog>
  );
}
