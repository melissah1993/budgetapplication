"use client";

import { useId } from "react";
import { Checkbox, FormControl, Heading, Select, Text } from "@primer/react";
import { LAST_DAY_OF_MONTH } from "@/domain/paychecks/schedule";
import type { BillSuggestion } from "@/domain/plan-suggestions/suggest-bills";
import type { BillChoice } from "@/features/onboarding";
import { dayOfMonthLabel } from "@/features/paychecks/view-model";
import { formatCents } from "@/lib/money/format";
import styles from "./import.module.css";

interface BillsPanelProps {
  bills: readonly BillSuggestion[];
  choices: Readonly<Record<string, BillChoice>>;
  onChoicesChange: (choices: Record<string, BillChoice>) => void;
}

const days = Array.from({ length: LAST_DAY_OF_MONTH }, (_, i) => i + 1);

function chargedAround(dueDay: number): string {
  const day =
    dueDay >= LAST_DAY_OF_MONTH ? "last day" : dayOfMonthLabel(dueDay);
  return `Charged around the ${day} — check your bill's due date`;
}

function amountLine(bill: BillSuggestion): string {
  const cadence =
    bill.cadence === "annual"
      ? "every year"
      : bill.cadence === "quarterly"
        ? "every 3 months"
        : "every month";
  if (!bill.rangeCents) return `${formatCents(bill.amountCents)} ${cadence}`;
  return `Estimate ${formatCents(bill.amountCents)} ${cadence}, seen from ${formatCents(bill.rangeCents.lowCents)} to ${formatCents(bill.rangeCents.highCents)}`;
}

/**
 * Recurring charges offered as bills (D9). Every one stays off until the
 * user ticks it. Ticking does not save; that happens after the plan commits.
 */
export function BillsPanel({
  bills,
  choices,
  onChoicesChange,
}: BillsPanelProps) {
  const titleId = useId();
  if (bills.length === 0) return null;

  function setChoice(bill: BillSuggestion, next: BillChoice) {
    onChoicesChange({ ...choices, [bill.key]: next });
  }

  return (
    <section className={styles.section} aria-labelledby={titleId}>
      <Heading as="h2" id={titleId} className={styles.sectionTitle}>
        Bills we found
      </Heading>
      <Text as="p" className={styles.accountMeta}>
        Save a bill by ticking it. It is saved when you save the plan.
      </Text>
      <ul className={styles.accountList}>
        {bills.map((bill) => {
          const choice = choices[bill.key];
          const approved = choice?.approved === true;
          const dueDay = choice?.dueDay ?? bill.dueDay;
          const essential = choice?.essential ?? bill.essential;
          return (
            <li key={bill.key} className={styles.billOffer}>
              <FormControl layout="horizontal">
                <Checkbox
                  checked={approved}
                  onChange={(event) =>
                    setChoice(bill, {
                      approved: event.target.checked,
                      dueDay,
                      essential,
                    })
                  }
                />
                <FormControl.Label>{bill.name}</FormControl.Label>
              </FormControl>
              <span className={styles.accountMeta}>{amountLine(bill)}</span>
              <span className={styles.accountMeta}>
                {chargedAround(dueDay)}
              </span>
              {bill.paidByCard ? (
                <span className={styles.accountMeta}>Paid by card</span>
              ) : null}
              {approved ? (
                <div className={styles.fieldGrid}>
                  <FormControl>
                    <FormControl.Label htmlFor={`${bill.key}-day`}>
                      Due day for {bill.name}
                    </FormControl.Label>
                    <Select
                      block
                      id={`${bill.key}-day`}
                      value={String(dueDay)}
                      onChange={(event) =>
                        setChoice(bill, {
                          approved: true,
                          dueDay: Number(event.target.value),
                          essential,
                        })
                      }
                    >
                      {days.map((day) => (
                        <Select.Option key={day} value={String(day)}>
                          {day === LAST_DAY_OF_MONTH
                            ? "Last day of the month"
                            : `The ${dayOfMonthLabel(day)}`}
                        </Select.Option>
                      ))}
                    </Select>
                  </FormControl>
                  <FormControl layout="horizontal">
                    <Checkbox
                      checked={essential}
                      onChange={(event) =>
                        setChoice(bill, {
                          approved: true,
                          dueDay,
                          essential: event.target.checked,
                        })
                      }
                    />
                    <FormControl.Label>
                      {bill.name} is essential
                    </FormControl.Label>
                  </FormControl>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
