"use client";

import { useId } from "react";
import {
  Checkbox,
  Flash,
  FormControl,
  Heading,
  Select,
  TextInput,
} from "@primer/react";
import { Card } from "@/components/ui/card";
import { FinancialMetric } from "@/components/ui/financial-metric";
import {
  LAST_DAY_OF_MONTH,
  type WeekendRule,
} from "@/domain/paychecks/schedule";
import type { IncomeValidation } from "@/domain/plan-suggestions/suggest";
import {
  INCOME_PAY_DAY_DEFAULT,
  incomeView,
  payScheduleOptIn,
  takeHomeInvalid,
  type IncomeDraft,
  type PayCadence,
} from "@/features/onboarding";
import {
  WEEKEND_OPTIONS,
  dayOfMonthLabel,
} from "@/features/paychecks/view-model";
import { FIRST_PAY_DAY_MAX } from "@/lib/validation/pay-schedule";
import styles from "./import.module.css";

const CADENCES: Array<[PayCadence, string]> = [
  ["biweekly", "Every two weeks"],
  ["semimonthly", "Twice a month"],
  ["monthly", "Once a month"],
];

interface IncomePanelProps {
  income: IncomeDraft;
  validation: IncomeValidation;
  acknowledged: boolean;
  onIncomeChange: (income: IncomeDraft) => void;
  onAcknowledge: (acknowledged: boolean) => void;
}

const days = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

function DaySelect({
  id,
  label,
  value,
  options,
  error,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  options: number[];
  error?: string;
  onChange: (day: number) => void;
}) {
  return (
    <FormControl required>
      <FormControl.Label htmlFor={id}>{label}</FormControl.Label>
      <Select
        block
        id={id}
        value={String(value)}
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

/**
 * The income check beside the plan (D2, §6.7), and the optional pay
 * schedule (D8). The figure checks the plan either way. It is saved as a
 * pay schedule only when the user ticks the box, after the plan commits.
 * A plan over income can still be saved, with the user's explicit
 * acknowledgment (D4); no amount is changed for them.
 */
export function IncomePanel({
  income,
  validation,
  acknowledged,
  onIncomeChange,
  onAcknowledge,
}: IncomePanelProps) {
  const id = useId();
  const view = incomeView(validation);
  const invalid = takeHomeInvalid(income);
  const optIn = payScheduleOptIn(income);
  const fieldErrors = optIn.status === "incomplete" ? optIn.errors : {};
  const amountError = invalid
    ? "Enter an amount like 2000 or 2,000.50."
    : fieldErrors.amount;
  const payDay = income.payDay ?? INCOME_PAY_DAY_DEFAULT;
  const secondPayDay = income.secondPayDay ?? LAST_DAY_OF_MONTH;
  const weekendRule = income.weekendRule ?? "previous_business_day";

  function changeFirstDay(day: number) {
    onIncomeChange({
      ...income,
      payDay: day,
      secondPayDay:
        secondPayDay <= day
          ? Math.min(day + 1, LAST_DAY_OF_MONTH)
          : secondPayDay,
    });
  }

  return (
    <Card
      as="aside"
      aria-labelledby={`${id}-title`}
      className={styles.incomePanel}
    >
      <Heading as="h2" id={`${id}-title`} className={styles.sectionTitle}>
        Compare with your income
      </Heading>

      <FormControl>
        <FormControl.Label htmlFor={`${id}-mode`}>Income</FormControl.Label>
        <Select
          block
          id={`${id}-mode`}
          value={income.mode}
          onChange={(e) =>
            onIncomeChange({
              ...income,
              mode: e.target.value as IncomeDraft["mode"],
            })
          }
        >
          <Select.Option value="stated">
            I&apos;ll enter my take-home pay
          </Select.Option>
          <Select.Option value="estimate">
            Estimate it from my statements
          </Select.Option>
        </Select>
      </FormControl>

      {income.mode === "stated" ? (
        <>
          <div className={styles.fieldGrid}>
            <FormControl>
              <FormControl.Label htmlFor={`${id}-pay`}>
                Take-home pay per paycheck
              </FormControl.Label>
              <TextInput
                block
                id={`${id}-pay`}
                inputMode="decimal"
                leadingVisual="$"
                value={income.takeHome}
                validationStatus={amountError ? "error" : undefined}
                onChange={(e) =>
                  onIncomeChange({ ...income, takeHome: e.target.value })
                }
              />
              {amountError ? (
                <FormControl.Validation variant="error">
                  {amountError}
                </FormControl.Validation>
              ) : (
                <FormControl.Caption>
                  {income.saveAsSchedule
                    ? "Checks this plan, and is saved as your pay schedule when you save the plan."
                    : "Checks this plan. Save it as your pay schedule below if you want it kept."}
                </FormControl.Caption>
              )}
            </FormControl>
            <FormControl>
              <FormControl.Label htmlFor={`${id}-cadence`}>
                How often you&apos;re paid
              </FormControl.Label>
              <Select
                block
                id={`${id}-cadence`}
                value={income.cadence}
                onChange={(e) =>
                  onIncomeChange({
                    ...income,
                    cadence: e.target.value as PayCadence,
                  })
                }
              >
                {CADENCES.map(([value, label]) => (
                  <Select.Option key={value} value={value}>
                    {label}
                  </Select.Option>
                ))}
              </Select>
            </FormControl>
          </div>

          <FormControl layout="horizontal">
            <Checkbox
              checked={income.saveAsSchedule === true}
              onChange={(e) =>
                onIncomeChange({
                  ...income,
                  saveAsSchedule: e.target.checked,
                  payDay,
                  secondPayDay,
                  weekendRule,
                })
              }
            />
            <FormControl.Label>Save as my pay schedule</FormControl.Label>
          </FormControl>

          {income.saveAsSchedule ? (
            <>
              <FormControl required>
                <FormControl.Label htmlFor={`${id}-schedule-name`}>
                  Pay schedule name
                </FormControl.Label>
                <TextInput
                  block
                  id={`${id}-schedule-name`}
                  value={income.scheduleName ?? ""}
                  maxLength={80}
                  autoComplete="off"
                  placeholder="e.g. Main job"
                  validationStatus={fieldErrors.name ? "error" : undefined}
                  onChange={(e) =>
                    onIncomeChange({ ...income, scheduleName: e.target.value })
                  }
                />
                {fieldErrors.name ? (
                  <FormControl.Validation variant="error">
                    {fieldErrors.name}
                  </FormControl.Validation>
                ) : (
                  <FormControl.Caption>
                    Such as the employer. Shown on Paychecks.
                  </FormControl.Caption>
                )}
              </FormControl>

              {income.cadence === "biweekly" ? (
                <FormControl required>
                  <FormControl.Label htmlFor={`${id}-anchor`}>
                    A payday
                  </FormControl.Label>
                  <TextInput
                    block
                    id={`${id}-anchor`}
                    type="date"
                    value={income.anchorDate ?? ""}
                    validationStatus={
                      fieldErrors.anchorDate ? "error" : undefined
                    }
                    onChange={(e) =>
                      onIncomeChange({ ...income, anchorDate: e.target.value })
                    }
                  />
                  {fieldErrors.anchorDate ? (
                    <FormControl.Validation variant="error">
                      {fieldErrors.anchorDate}
                    </FormControl.Validation>
                  ) : (
                    <FormControl.Caption>
                      Your next payday or your most recent one. Paydays repeat
                      every 14 days from it.
                    </FormControl.Caption>
                  )}
                </FormControl>
              ) : (
                <>
                  <div className={styles.fieldGrid}>
                    {income.cadence === "semimonthly" ? (
                      <>
                        <DaySelect
                          id={`${id}-first-day`}
                          label="First payday"
                          value={payDay}
                          options={days(1, FIRST_PAY_DAY_MAX)}
                          error={fieldErrors.payDay}
                          onChange={changeFirstDay}
                        />
                        <DaySelect
                          id={`${id}-second-day`}
                          label="Second payday"
                          value={secondPayDay}
                          options={days(payDay + 1, LAST_DAY_OF_MONTH)}
                          error={fieldErrors.secondPayDay}
                          onChange={(day) =>
                            onIncomeChange({ ...income, secondPayDay: day })
                          }
                        />
                      </>
                    ) : (
                      <DaySelect
                        id={`${id}-pay-day`}
                        label="Day you're paid"
                        value={payDay}
                        options={days(1, LAST_DAY_OF_MONTH)}
                        error={fieldErrors.payDay}
                        onChange={(day) =>
                          onIncomeChange({ ...income, payDay: day })
                        }
                      />
                    )}
                  </div>

                  <FormControl>
                    <FormControl.Label htmlFor={`${id}-weekend`}>
                      When payday is on a weekend
                    </FormControl.Label>
                    <Select
                      block
                      id={`${id}-weekend`}
                      value={weekendRule}
                      onChange={(e) =>
                        onIncomeChange({
                          ...income,
                          weekendRule: e.target.value as WeekendRule,
                        })
                      }
                    >
                      {WEEKEND_OPTIONS.map((option) => (
                        <Select.Option key={option.value} value={option.value}>
                          {option.label}
                        </Select.Option>
                      ))}
                    </Select>
                    <FormControl.Caption>
                      A day past the end of a short month means its last day.
                      Bank holidays aren&apos;t accounted for.
                    </FormControl.Caption>
                  </FormControl>
                </>
              )}
            </>
          ) : null}
        </>
      ) : null}

      {view.lines.length > 0 ? (
        <dl className={styles.incomeLines}>
          {view.lines.map((line) => (
            <div key={line.label} className={styles.incomeLine}>
              <dt>{line.label}</dt>
              <dd>
                <FinancialMetric as="span" size="small">
                  {line.value}
                </FinancialMetric>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      <Flash
        variant={
          view.status === "critical"
            ? "danger"
            : view.status === "shortfall"
              ? "warning"
              : view.status === "fits"
                ? "success"
                : "default"
        }
      >
        {view.message}
      </Flash>

      {view.needsAcknowledgment ? (
        <FormControl layout="horizontal">
          <Checkbox
            checked={acknowledged}
            onChange={(e) => onAcknowledge(e.target.checked)}
          />
          <FormControl.Label>
            I&apos;ve seen that this plan is more than my income, and I want to
            keep it.
          </FormControl.Label>
        </FormControl>
      ) : null}
    </Card>
  );
}
