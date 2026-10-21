"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import {
  Checkbox,
  Dialog,
  Flash,
  FormControl,
  Select,
  TextInput,
} from "@primer/react";
import { CurrencyInput } from "@/components/ui/currency-input";
import type { BillAmountKind, BillFrequency } from "@/domain/cash-flow/bills";
import type { FundingStrategy } from "@/domain/cash-flow/bill-funding";
import {
  FREQUENCY_OPTIONS,
  MONTH_OPTIONS,
  STRATEGY_OPTIONS,
  type BillFormValues,
} from "@/features/bills";
import { dayOfMonthLabel } from "@/features/paychecks";
import { centsToDollarInput } from "@/lib/money/parse";
import type { BillFormField } from "@/lib/validation/bill";
import { saveBillAction } from "@/server/actions/bills";
import styles from "./bills.module.css";

interface BillDialogProps {
  /** Starting values; `initial.id` is null when creating a bill. */
  initial: BillFormValues;
  /** Open accounts a bill can be paid from. */
  accountOptions: { value: string; label: string }[];
  /** Active pay schedules a bill can be funded from. */
  scheduleOptions: { value: string; label: string }[];
  onClose: () => void;
  /** Called instead of `onClose` once the save succeeded. */
  onSaved: () => void;
}

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

function Validation({ message }: { message?: string }) {
  return message ? (
    <FormControl.Validation variant="error">{message}</FormControl.Validation>
  ) : null;
}

/** Create or edit a recurring bill. */
export function BillDialog({
  initial,
  accountOptions,
  scheduleOptions,
  onClose,
  onSaved,
}: BillDialogProps) {
  const formId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const editing = initial.id !== null;

  const [name, setName] = useState(initial.name);
  const [amountKind, setAmountKind] = useState<BillAmountKind>(
    initial.amountKind,
  );
  const [amountCents, setAmountCents] = useState(initial.amountCents);
  const [frequency, setFrequency] = useState<BillFrequency>(initial.frequency);
  const [dueDay, setDueDay] = useState(initial.dueDay);
  const [dueMonth, setDueMonth] = useState(initial.dueMonth ?? 1);
  const [paymentAccountId, setPaymentAccountId] = useState(
    initial.paymentAccountId ?? "",
  );
  const [isEssential, setIsEssential] = useState(initial.isEssential);
  const [isAutopay, setIsAutopay] = useState(initial.isAutopay);
  const [strategy, setStrategy] = useState<FundingStrategy>(initial.strategy);
  const [scheduleId, setScheduleId] = useState(initial.scheduleId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<BillFormField, string>>
  >({});
  const [pending, startTransition] = useTransition();

  const variable = amountKind === "variable";

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (pending) return;
    setError(null);
    setFieldErrors({});

    startTransition(async () => {
      const result = await saveBillAction({
        id: initial.id,
        name,
        amountKind,
        amount: amountCents === null ? "" : centsToDollarInput(amountCents),
        frequency,
        dueDay,
        dueMonth: frequency === "monthly" ? null : dueMonth,
        paymentAccountId: paymentAccountId || null,
        isEssential,
        isAutopay,
        strategy,
        scheduleId: scheduleId || null,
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
      title={editing ? "Edit bill" : "Add bill"}
      onClose={onClose}
      width="large"
      initialFocusRef={nameRef}
      footerButtons={[
        { content: "Cancel", onClick: onClose, disabled: pending },
        {
          content: editing ? "Save changes" : "Add bill",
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
            placeholder="e.g. Rent"
            validationStatus={fieldErrors.name ? "error" : undefined}
            onChange={(e) => setName(e.target.value)}
          />
          <Validation message={fieldErrors.name} />
        </FormControl>

        <div className={styles.formRow}>
          <FormControl required>
            <FormControl.Label>Amount</FormControl.Label>
            <Select
              block
              value={amountKind}
              onChange={(e) => setAmountKind(e.target.value as BillAmountKind)}
            >
              <Select.Option value="fixed">The same each time</Select.Option>
              <Select.Option value="variable">It varies</Select.Option>
            </Select>
          </FormControl>

          <CurrencyInput
            label={variable ? "Conservative estimate" : "Amount due"}
            mode="cents"
            value={amountCents}
            onChange={setAmountCents}
            required
            caption={
              variable
                ? "Use the highest recent amount. The bill is planned at this estimate."
                : undefined
            }
            validationMessage={fieldErrors.amount}
          />
        </div>

        <div className={styles.formRow}>
          <FormControl required>
            <FormControl.Label>How often it&apos;s due</FormControl.Label>
            <Select
              block
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as BillFrequency)}
            >
              {FREQUENCY_OPTIONS.map((option) => (
                <Select.Option key={option.value} value={option.value}>
                  {option.label}
                </Select.Option>
              ))}
            </Select>
          </FormControl>

          <FormControl required>
            <FormControl.Label>Due day</FormControl.Label>
            <Select
              block
              value={String(dueDay)}
              validationStatus={fieldErrors.dueDay ? "error" : undefined}
              onChange={(e) => setDueDay(Number(e.target.value))}
            >
              {DAYS.map((day) => (
                <Select.Option key={day} value={String(day)}>
                  {day === 31
                    ? "Last day of the month"
                    : `The ${dayOfMonthLabel(day)}`}
                </Select.Option>
              ))}
            </Select>
            <Validation message={fieldErrors.dueDay} />
          </FormControl>
        </div>

        {frequency === "monthly" ? null : (
          <FormControl required>
            <FormControl.Label>
              {frequency === "annual" ? "Due month" : "A month it's due"}
            </FormControl.Label>
            <Select
              block
              value={String(dueMonth)}
              validationStatus={fieldErrors.dueMonth ? "error" : undefined}
              onChange={(e) => setDueMonth(Number(e.target.value))}
            >
              {MONTH_OPTIONS.map((option) => (
                <Select.Option key={option.value} value={String(option.value)}>
                  {option.label}
                </Select.Option>
              ))}
            </Select>
            {fieldErrors.dueMonth ? (
              <Validation message={fieldErrors.dueMonth} />
            ) : frequency === "quarterly" ? (
              <FormControl.Caption>
                It repeats every three months from this month.
              </FormControl.Caption>
            ) : null}
          </FormControl>
        )}

        <div className={styles.formRow}>
          <FormControl required>
            <FormControl.Label>Paid from</FormControl.Label>
            <Select
              block
              value={paymentAccountId}
              validationStatus={
                fieldErrors.paymentAccountId ? "error" : undefined
              }
              onChange={(e) => setPaymentAccountId(e.target.value)}
            >
              <Select.Option value="" disabled>
                Choose an account
              </Select.Option>
              {accountOptions.map((option) => (
                <Select.Option key={option.value} value={option.value}>
                  {option.label}
                </Select.Option>
              ))}
            </Select>
            {fieldErrors.paymentAccountId ? (
              <Validation message={fieldErrors.paymentAccountId} />
            ) : accountOptions.length === 0 ? (
              <FormControl.Caption>
                Add the account on the Accounts page first.
              </FormControl.Caption>
            ) : null}
          </FormControl>

          <FormControl required>
            <FormControl.Label>Kind of bill</FormControl.Label>
            <Select
              block
              value={isEssential ? "essential" : "optional"}
              onChange={(e) => setIsEssential(e.target.value === "essential")}
            >
              <Select.Option value="essential">Essential</Select.Option>
              <Select.Option value="optional">Optional</Select.Option>
            </Select>
            <FormControl.Caption>
              {isEssential
                ? "Like housing, utilities, or insurance."
                : "Like subscriptions or memberships."}
            </FormControl.Caption>
          </FormControl>
        </div>

        <div className={styles.formRow}>
          <FormControl required>
            <FormControl.Label>Covered by which paydays</FormControl.Label>
            <Select
              block
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as FundingStrategy)}
            >
              {STRATEGY_OPTIONS.map((option) => (
                <Select.Option key={option.value} value={option.value}>
                  {option.label}
                </Select.Option>
              ))}
            </Select>
            <FormControl.Caption>
              {strategy === "split"
                ? "Half from each, so one paycheck isn't stretched."
                : "The paycheck that arrives closest before the due date."}
            </FormControl.Caption>
          </FormControl>

          <FormControl>
            <FormControl.Label>Pay schedule</FormControl.Label>
            <Select
              block
              value={scheduleId}
              validationStatus={fieldErrors.scheduleId ? "error" : undefined}
              onChange={(e) => setScheduleId(e.target.value)}
            >
              <Select.Option value="">Any pay schedule</Select.Option>
              {scheduleOptions.map((option) => (
                <Select.Option key={option.value} value={option.value}>
                  {option.label}
                </Select.Option>
              ))}
            </Select>
            {fieldErrors.scheduleId ? (
              <Validation message={fieldErrors.scheduleId} />
            ) : scheduleOptions.length === 0 ? (
              <FormControl.Caption>
                Add a pay schedule on Paychecks to plan how it&apos;s paid.
              </FormControl.Caption>
            ) : null}
          </FormControl>
        </div>

        <FormControl>
          <Checkbox
            checked={isAutopay}
            onChange={(e) => setIsAutopay(e.target.checked)}
          />
          <FormControl.Label>Paid automatically (autopay)</FormControl.Label>
          <FormControl.Caption>
            Autopay pays the bill on its date. It doesn&apos;t set the money
            aside, so it isn&apos;t counted as funded.
          </FormControl.Caption>
        </FormControl>

        {/* The dialog's buttons sit outside the form; this lets Enter save. */}
        <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
      </form>
    </Dialog>
  );
}
