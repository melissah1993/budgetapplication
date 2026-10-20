"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { Dialog, Flash, FormControl, TextInput } from "@primer/react";
import { CurrencyInput } from "@/components/ui/currency-input";
import type { PaycheckMarkValues } from "@/features/paychecks";
import { centsToDollarInput } from "@/lib/money/parse";
import type { PaycheckOutcomeField } from "@/lib/validation/paycheck";
import { recordPaycheckAction } from "@/server/actions/paychecks";
import styles from "./paychecks.module.css";

interface MarkReceivedDialogProps {
  mark: PaycheckMarkValues;
  onClose: () => void;
  /** Called instead of `onClose` once the paycheck is recorded. */
  onSaved: () => void;
}

/**
 * Records a payday as received: the day the money arrived and how much.
 * Only received pay can count as cash; expected pay never does.
 */
export function MarkReceivedDialog({
  mark,
  onClose,
  onSaved,
}: MarkReceivedDialogProps) {
  const dateRef = useRef<HTMLInputElement>(null);
  const [receivedOn, setReceivedOn] = useState(mark.defaultReceivedOn);
  const [amountCents, setAmountCents] = useState<bigint | null>(
    mark.expectedAmountCents,
  );
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<PaycheckOutcomeField, string>>
  >({});
  const [pending, startTransition] = useTransition();

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (pending) return;
    setError(null);
    setFieldErrors({});
    startTransition(async () => {
      const result = await recordPaycheckAction({
        scheduleId: mark.scheduleId,
        expectedOn: mark.expectedOn,
        outcome: "received",
        receivedOn: receivedOn || null,
        amount: amountCents === null ? null : centsToDollarInput(amountCents),
      });
      if (result.ok) {
        onSaved();
        return;
      }
      setError(result.error);
      setFieldErrors(result.fieldErrors ?? {});
    });
  }

  return (
    <Dialog
      title="Mark paycheck received"
      subtitle={`${mark.scheduleName}, ${mark.dateLabel}`}
      onClose={onClose}
      width="medium"
      initialFocusRef={dateRef}
      footerButtons={[
        { content: "Cancel", onClick: onClose, disabled: pending },
        {
          content: "Mark received",
          buttonType: "primary",
          onClick: () => submit(),
          loading: pending,
        },
      ]}
    >
      <form className={styles.form} onSubmit={submit} noValidate>
        {error ? <Flash variant="danger">{error}</Flash> : null}

        <FormControl required>
          <FormControl.Label>Day it arrived</FormControl.Label>
          <TextInput
            ref={dateRef}
            block
            type="date"
            value={receivedOn}
            max={mark.latestReceivedOn}
            validationStatus={fieldErrors.receivedOn ? "error" : undefined}
            onChange={(e) => setReceivedOn(e.target.value)}
          />
          {fieldErrors.receivedOn ? (
            <FormControl.Validation variant="error">
              {fieldErrors.receivedOn}
            </FormControl.Validation>
          ) : null}
        </FormControl>

        <CurrencyInput
          label="Amount that arrived"
          mode="cents"
          value={amountCents}
          onChange={setAmountCents}
          required
          caption="What landed in your account, which may differ from what you expected."
          validationMessage={fieldErrors.amount}
        />

        {/* The dialog's buttons sit outside the form; this lets Enter save. */}
        <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
      </form>
    </Dialog>
  );
}
