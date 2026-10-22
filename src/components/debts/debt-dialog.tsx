"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import {
  Checkbox,
  Dialog,
  Flash,
  FormControl,
  Select,
  TextInput,
} from "@primer/react";
import { CurrencyInput } from "@/components/ui/currency-input";
import { PercentageInput } from "@/components/ui/percentage-input";
import { DEBT_TYPE_OPTIONS, type DebtFormValues } from "@/features/debts";
import {
  centsToDollarInput,
  parseDollarsToCents,
  parsePercentToBasisPoints,
} from "@/lib/money/parse";
import { formatBasisPointsForInput } from "@/lib/money/format";
import type { DebtFormField } from "@/lib/validation/debt";
import { saveDebtAction } from "@/server/actions/debts";
import styles from "./debts.module.css";

export function DebtDialog({
  initial,
  accountOptions,
  onClose,
  onSaved,
}: {
  initial: DebtFormValues;
  accountOptions: { value: string; label: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const formId = useId();
  const [name, setName] = useState(initial.name);
  const [debtType, setDebtType] = useState(initial.debtType);
  const [balance, setBalance] = useState<bigint | null>(
    initial.balance === "" ? null : parseDollarsToCents(initial.balance),
  );
  const [minimum, setMinimum] = useState<bigint | null>(
    initial.minimumPayment === ""
      ? null
      : parseDollarsToCents(initial.minimumPayment),
  );
  const initialApr = parsePercentToBasisPoints(initial.apr);
  const [apr, setApr] = useState<number | null>(
    initial.apr === "" || initialApr === null ? null : Number(initialApr),
  );
  const [effectiveOn, setEffectiveOn] = useState(initial.effectiveOn);
  const [accountId, setAccountId] = useState(initial.accountId ?? "");
  const [markPaid, setMarkPaid] = useState(initial.markPaid);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<DebtFormField, string>>
  >({});
  const [pending, startTransition] = useTransition();
  const creating = initial.id === null;

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    if (
      balance === null ||
      minimum === null ||
      apr === null ||
      Number.isNaN(apr)
    ) {
      setError("Enter the balance, minimum payment, and APR.");
      return;
    }
    startTransition(async () => {
      const result = await saveDebtAction({
        id: initial.id,
        name,
        debtType,
        balance: centsToDollarInput(balance),
        minimumPayment: centsToDollarInput(minimum),
        apr: formatBasisPointsForInput(apr),
        effectiveOn,
        accountId: accountId === "" ? null : accountId,
        markPaid: balance === 0n && markPaid,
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
      title={creating ? "Add debt" : `Edit ${initial.name}`}
      onClose={onClose}
      footerButtons={[
        { buttonType: "normal", content: "Cancel", onClick: onClose },
        {
          buttonType: "primary",
          content: pending ? "Saving…" : creating ? "Add debt" : "Save debt",
          disabled: pending,
          type: "submit",
          form: formId,
        },
      ]}
    >
      <form id={formId} className={styles.form} onSubmit={submit} noValidate>
        {error ? <Flash variant="danger">{error}</Flash> : null}
        <FormControl required>
          <FormControl.Label>Name</FormControl.Label>
          <TextInput
            block
            value={name}
            maxLength={80}
            autoComplete="off"
            placeholder="e.g. Store card"
            validationStatus={fieldErrors.name ? "error" : undefined}
            onChange={(event) => setName(event.target.value)}
          />
          {fieldErrors.name ? (
            <FormControl.Validation variant="error">
              {fieldErrors.name}
            </FormControl.Validation>
          ) : null}
        </FormControl>
        <FormControl required>
          <FormControl.Label>Type</FormControl.Label>
          <Select
            value={debtType}
            onChange={(event) =>
              setDebtType(event.target.value as DebtFormValues["debtType"])
            }
          >
            {DEBT_TYPE_OPTIONS.map((option) => (
              <Select.Option key={option.value} value={option.value}>
                {option.label}
              </Select.Option>
            ))}
          </Select>
        </FormControl>
        <CurrencyInput
          label="Balance"
          mode="cents"
          value={balance}
          onChange={(value) => {
            setBalance(value);
            if (value !== 0n) setMarkPaid(false);
          }}
          validationMessage={fieldErrors.balance}
        />
        <CurrencyInput
          label="Minimum payment"
          mode="cents"
          value={minimum}
          onChange={setMinimum}
          validationMessage={fieldErrors.minimumPayment}
        />
        <PercentageInput
          label="APR"
          mode="basisPoints"
          value={apr}
          onChange={setApr}
          validationMessage={fieldErrors.apr}
        />
        <FormControl required>
          <FormControl.Label>Rate starts</FormControl.Label>
          <TextInput
            block
            type="date"
            value={effectiveOn}
            validationStatus={fieldErrors.effectiveOn ? "error" : undefined}
            onChange={(event) => setEffectiveOn(event.target.value)}
          />
          <FormControl.Caption>
            Earlier rates stay on the debt. This date records the APR above.
          </FormControl.Caption>
          {fieldErrors.effectiveOn ? (
            <FormControl.Validation variant="error">
              {fieldErrors.effectiveOn}
            </FormControl.Validation>
          ) : null}
        </FormControl>
        <FormControl>
          <FormControl.Label>Card, loan, or mortgage</FormControl.Label>
          <Select
            value={accountId}
            onChange={(event) => setAccountId(event.target.value)}
          >
            <Select.Option value="">Not linked</Select.Option>
            {accountOptions.map((option) => (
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
        {balance === 0n ? (
          <FormControl>
            <Checkbox
              checked={markPaid}
              onChange={(event) => setMarkPaid(event.target.checked)}
            />
            <FormControl.Label>Mark paid</FormControl.Label>
            {fieldErrors.markPaid ? (
              <FormControl.Validation variant="error">
                {fieldErrors.markPaid}
              </FormControl.Validation>
            ) : null}
          </FormControl>
        ) : null}
      </form>
    </Dialog>
  );
}
