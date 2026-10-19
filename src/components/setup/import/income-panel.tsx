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
  incomeView,
  takeHomeInvalid,
  type IncomeDraft,
  type PayCadence,
} from "@/features/onboarding";
import type { IncomeValidation } from "@/domain/plan-suggestions/suggest";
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

/**
 * The income check beside the plan (D2, §6.7). The figure is used here
 * only and not saved. A plan over income can still be saved, with the
 * user's explicit acknowledgment (D4); no amount is changed for them.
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
              validationStatus={invalid ? "error" : undefined}
              onChange={(e) =>
                onIncomeChange({ ...income, takeHome: e.target.value })
              }
            />
            {invalid ? (
              <FormControl.Validation variant="error">
                Enter an amount like 2000 or 2,000.50.
              </FormControl.Validation>
            ) : (
              <FormControl.Caption>
                Used to check the plan; not saved.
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
