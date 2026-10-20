"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { Dialog, Flash, FormControl, Select, TextInput } from "@primer/react";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  LAST_DAY_OF_MONTH,
  type ProjectedCadence,
  type WeekendRule,
} from "@/domain/paychecks/schedule";
import {
  CADENCE_OPTIONS,
  WEEKEND_OPTIONS,
  dayOfMonthLabel,
  type PayScheduleFormValues,
} from "@/features/paychecks";
import { centsToDollarInput } from "@/lib/money/parse";
import {
  FIRST_PAY_DAY_MAX,
  type PayScheduleFormField,
} from "@/lib/validation/pay-schedule";
import { savePayScheduleAction } from "@/server/actions/paychecks";
import styles from "./paychecks.module.css";

interface PayScheduleDialogProps {
  /** Starting values; `initial.id` is null when creating a schedule. */
  initial: PayScheduleFormValues;
  onClose: () => void;
  /** Called instead of `onClose` once the save succeeded. */
  onSaved: () => void;
}

const days = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

function DaySelect({
  label,
  value,
  options,
  error,
  onChange,
}: {
  label: string;
  value: number | null;
  options: number[];
  error?: string;
  onChange: (day: number) => void;
}) {
  return (
    <FormControl required>
      <FormControl.Label>{label}</FormControl.Label>
      <Select
        block
        value={value === null ? "" : String(value)}
        validationStatus={error ? "error" : undefined}
        onChange={(e) => onChange(Number(e.target.value))}
      >
        {options.map((day) => (
          <Select.Option key={day} value={String(day)}>
            {day === LAST_DAY_OF_MONTH
              ? "Last day of the month"
              : `The ${dayOfMonthLabel(day)}`}
          </Select.Option>
        ))}
      </Select>
      {error ? (
        <FormControl.Validation variant="error">{error}</FormControl.Validation>
      ) : null}
    </FormControl>
  );
}

/** Create or edit a pay schedule. */
export function PayScheduleDialog({
  initial,
  onClose,
  onSaved,
}: PayScheduleDialogProps) {
  const formId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const editing = initial.id !== null;

  const [name, setName] = useState(initial.name);
  const [cadence, setCadence] = useState<ProjectedCadence>(initial.cadence);
  const [amountCents, setAmountCents] = useState(initial.amountCents);
  const [anchorDate, setAnchorDate] = useState(initial.anchorDate);
  const [payDay, setPayDay] = useState(initial.payDay);
  const [secondPayDay, setSecondPayDay] = useState(initial.secondPayDay);
  const [weekendRule, setWeekendRule] = useState<WeekendRule>(
    initial.weekendRule,
  );
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<PayScheduleFormField, string>>
  >({});
  const [pending, startTransition] = useTransition();

  function changeFirstDay(day: number) {
    setPayDay(day);
    // Keep the second payday after the first.
    if (secondPayDay !== null && secondPayDay <= day) {
      setSecondPayDay(Math.min(day + 1, LAST_DAY_OF_MONTH));
    }
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (pending) return;
    setError(null);
    setFieldErrors({});

    startTransition(async () => {
      const result = await savePayScheduleAction({
        id: initial.id,
        name,
        cadence,
        amount: amountCents === null ? "" : centsToDollarInput(amountCents),
        anchorDate: cadence === "biweekly" ? anchorDate || null : null,
        payDay: cadence === "biweekly" ? null : payDay,
        secondPayDay: cadence === "semimonthly" ? secondPayDay : null,
        weekendRule,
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
      title={editing ? "Edit pay schedule" : "Add pay schedule"}
      onClose={onClose}
      width="large"
      initialFocusRef={nameRef}
      footerButtons={[
        { content: "Cancel", onClick: onClose, disabled: pending },
        {
          content: editing ? "Save changes" : "Add pay schedule",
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
            maxLength={80}
            autoComplete="off"
            placeholder="e.g. Main job"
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
          <FormControl required>
            <FormControl.Label>How often you&apos;re paid</FormControl.Label>
            <Select
              block
              value={cadence}
              validationStatus={fieldErrors.cadence ? "error" : undefined}
              onChange={(e) => setCadence(e.target.value as ProjectedCadence)}
            >
              {CADENCE_OPTIONS.map((option) => (
                <Select.Option key={option.value} value={option.value}>
                  {option.label}
                </Select.Option>
              ))}
            </Select>
          </FormControl>

          <CurrencyInput
            label="Take-home pay per paycheck"
            mode="cents"
            value={amountCents}
            onChange={setAmountCents}
            required
            caption="After taxes and deductions: what reaches your account."
            validationMessage={fieldErrors.amount}
          />
        </div>

        {cadence === "biweekly" ? (
          <FormControl required>
            <FormControl.Label>A payday</FormControl.Label>
            <TextInput
              block
              type="date"
              value={anchorDate}
              validationStatus={fieldErrors.anchorDate ? "error" : undefined}
              onChange={(e) => setAnchorDate(e.target.value)}
            />
            {fieldErrors.anchorDate ? (
              <FormControl.Validation variant="error">
                {fieldErrors.anchorDate}
              </FormControl.Validation>
            ) : (
              <FormControl.Caption>
                Your next payday or your most recent one. Paydays repeat every
                14 days from it.
              </FormControl.Caption>
            )}
          </FormControl>
        ) : (
          <>
            <div className={styles.formRow}>
              {cadence === "semimonthly" ? (
                <>
                  <DaySelect
                    label="First payday"
                    value={payDay}
                    options={days(1, FIRST_PAY_DAY_MAX)}
                    error={fieldErrors.payDay}
                    onChange={changeFirstDay}
                  />
                  <DaySelect
                    label="Second payday"
                    value={secondPayDay}
                    options={days((payDay ?? 1) + 1, LAST_DAY_OF_MONTH)}
                    error={fieldErrors.secondPayDay}
                    onChange={setSecondPayDay}
                  />
                </>
              ) : (
                <DaySelect
                  label="Payday"
                  value={payDay}
                  options={days(1, LAST_DAY_OF_MONTH)}
                  error={fieldErrors.payDay}
                  onChange={setPayDay}
                />
              )}
            </div>

            <FormControl>
              <FormControl.Label>When payday is on a weekend</FormControl.Label>
              <Select
                block
                value={weekendRule}
                onChange={(e) => setWeekendRule(e.target.value as WeekendRule)}
              >
                {WEEKEND_OPTIONS.map((option) => (
                  <Select.Option key={option.value} value={option.value}>
                    {option.label}
                  </Select.Option>
                ))}
              </Select>
              <FormControl.Caption>
                A day past the end of a short month means its last day. Bank
                holidays aren&apos;t accounted for.
              </FormControl.Caption>
            </FormControl>
          </>
        )}

        {/* The dialog's buttons sit outside the form; this lets Enter save. */}
        <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
      </form>
    </Dialog>
  );
}
