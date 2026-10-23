"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { Checkbox, Dialog, Flash, FormControl, TextInput } from "@primer/react";
import { CurrencyInput } from "@/components/ui/currency-input";
import { type PromotionFormValues } from "@/features/debts";
import { centsToDollarInput, parseDollarsToCents } from "@/lib/money/parse";
import type { PromotionFormField } from "@/lib/validation/promotion";
import { savePromotionAction } from "@/server/actions/promotions";
import styles from "./debts.module.css";

export function PromotionDialog({
  initial,
  debtName,
  onClose,
  onSaved,
}: {
  initial: PromotionFormValues;
  debtName: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const formId = useId();
  const [balance, setBalance] = useState<bigint | null>(
    initial.balance === "" ? null : parseDollarsToCents(initial.balance),
  );
  const [expiresOn, setExpiresOn] = useState(initial.expiresOn);
  const [isDeferredInterest, setDeferredInterest] = useState(
    initial.isDeferredInterest,
  );
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<PromotionFormField, string>>
  >({});
  const [pending, startTransition] = useTransition();
  const creating = initial.id === null;

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    if (balance === null || expiresOn === "") {
      setError("Enter the remaining balance and the expiration date.");
      return;
    }
    startTransition(async () => {
      const result = await savePromotionAction({
        id: initial.id,
        debtId: initial.debtId,
        balance: centsToDollarInput(balance),
        expiresOn,
        isDeferredInterest,
      });
      if (!result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      onSaved();
    });
  }

  return (
    <Dialog
      title={
        creating
          ? "Add promotional balance"
          : `Edit promotional balance on ${debtName}`
      }
      onClose={onClose}
      footerButtons={[
        { buttonType: "normal", content: "Cancel", onClick: onClose },
        {
          buttonType: "primary",
          content: pending
            ? "Saving…"
            : creating
              ? "Add promotional balance"
              : "Save promotional balance",
          disabled: pending,
          type: "submit",
          form: formId,
        },
      ]}
    >
      <form id={formId} className={styles.form} onSubmit={submit} noValidate>
        {error ? <Flash variant="danger">{error}</Flash> : null}
        <CurrencyInput
          label="Remaining balance"
          mode="cents"
          value={balance}
          onChange={setBalance}
          validationMessage={fieldErrors.balance}
        />
        <FormControl required>
          <FormControl.Label>Expires</FormControl.Label>
          <TextInput
            block
            type="date"
            value={expiresOn}
            validationStatus={fieldErrors.expiresOn ? "error" : undefined}
            onChange={(event) => setExpiresOn(event.target.value)}
          />
          <FormControl.Caption>
            A deferred-interest balance on {debtName} is flagged at 90, 60, 30,
            14, and 7 days before this date. It stays separate from the rest of
            the debt.
          </FormControl.Caption>
          {fieldErrors.expiresOn ? (
            <FormControl.Validation variant="error">
              {fieldErrors.expiresOn}
            </FormControl.Validation>
          ) : null}
        </FormControl>
        <FormControl>
          <Checkbox
            checked={isDeferredInterest}
            onChange={(event) => setDeferredInterest(event.target.checked)}
          />
          <FormControl.Label>Deferred interest</FormControl.Label>
          <FormControl.Caption>
            Leave this on when interest can be charged back if the balance is
            not paid before it expires.
          </FormControl.Caption>
        </FormControl>
      </form>
    </Dialog>
  );
}
