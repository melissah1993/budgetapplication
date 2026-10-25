"use client";

import { useId } from "react";
import {
  Button,
  Checkbox,
  Flash,
  FormControl,
  Heading,
  IconButton,
  Select,
  TextInput,
} from "@primer/react";
import { TrashIcon } from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import {
  READINESS_MESSAGES,
  fileErrorMessage,
  flipSign,
  mappingErrorMessage,
  previewStatement,
  readinessProblems,
  rowErrorMessage,
  updateMapping,
  type AmountLayout,
  type MappingDraft,
  type OnboardingAccount,
  type StatementDraft,
} from "@/features/onboarding";
import { formatIsoDate } from "@/lib/dates/format";
import type { DateOrder } from "@/lib/dates/parse-statement-date";
import { formatCents } from "@/lib/money/format";
import styles from "./import.module.css";

interface StatementCardProps {
  draft: StatementDraft;
  accounts: OnboardingAccount[];
  onChange: (draft: StatementDraft) => void;
  onRemove: () => void;
}

const DATE_ORDER_LABELS: Record<DateOrder, string> = {
  ymd: "Year first (2026-03-04)",
  mdy: "Month first (03/04/2026 is March 4)",
  dmy: "Day first (03/04/2026 is 3 April)",
};

const LAYOUT_LABELS: Record<AmountLayout, string> = {
  signed: "One amount column",
  split: "Money out and money in columns",
  direction: "An amount and a debit/credit column",
};

const MAX_ROW_MESSAGES = 5;

function ColumnSelect({
  label,
  header,
  value,
  optional,
  onChange,
}: {
  label: string;
  header: string[];
  value: number | null;
  optional?: boolean;
  onChange: (value: number | null) => void;
}) {
  return (
    <FormControl>
      <FormControl.Label>{label}</FormControl.Label>
      <Select
        block
        value={value === null ? "" : String(value)}
        onChange={(e) =>
          onChange(e.target.value === "" ? null : Number(e.target.value))
        }
      >
        <Select.Option value="">
          {optional ? "None" : "Choose a column"}
        </Select.Option>
        {header.map((name, index) => (
          <Select.Option key={`${index}-${name}`} value={String(index)}>
            {name}
          </Select.Option>
        ))}
      </Select>
    </FormControl>
  );
}

/** One statement file: its account, how its columns read, and a check. */
export function StatementCard({
  draft,
  accounts,
  onChange,
  onRemove,
}: StatementCardProps) {
  const id = useId();
  const mapping = draft.mapping;
  const set = (patch: Partial<MappingDraft>) =>
    onChange(updateMapping(draft, patch));
  const preview = previewStatement(draft);
  const problems = readinessProblems(draft);
  const samples = preview.result?.transactions.slice(0, 2) ?? [];
  const unreadable =
    (preview.result?.errors.length ?? 0) + draft.skippedLines.length;
  const orders: DateOrder[] =
    draft.dateOrders.length > 0 ? draft.dateOrders : ["ymd", "mdy", "dmy"];

  return (
    <Card
      as="section"
      aria-labelledby={`${id}-title`}
      className={styles.statementCard}
    >
      <div className={styles.statementHead}>
        <Heading as="h2" id={`${id}-title`} className={styles.statementTitle}>
          {draft.fileLabel}
        </Heading>
        <IconButton
          icon={TrashIcon}
          variant="invisible"
          aria-label={`Remove ${draft.fileLabel}`}
          onClick={onRemove}
        />
      </div>

      {draft.fileError ? (
        <Flash variant="danger">
          {fileErrorMessage(draft.fileError)} Remove this file to continue.
        </Flash>
      ) : (
        <>
          <FormControl required>
            <FormControl.Label>Account</FormControl.Label>
            <Select
              block
              value={draft.accountId ?? ""}
              onChange={(e) =>
                onChange({ ...draft, accountId: e.target.value || null })
              }
            >
              <Select.Option value="">Choose the account</Select.Option>
              {accounts.map((account) => (
                <Select.Option key={account.id} value={account.id}>
                  {account.name}
                  {account.masked ? ` (${account.masked})` : ""}
                </Select.Option>
              ))}
            </Select>
          </FormControl>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Columns</legend>
            <div className={styles.fieldGrid}>
              <ColumnSelect
                label="Date"
                header={draft.header}
                value={mapping.dateColumn}
                onChange={(dateColumn) => set({ dateColumn })}
              />
              <FormControl>
                <FormControl.Label>How dates are written</FormControl.Label>
                <Select
                  block
                  value={mapping.dateOrder ?? ""}
                  onChange={(e) =>
                    set({
                      dateOrder: (e.target.value || null) as DateOrder | null,
                    })
                  }
                >
                  <Select.Option value="">Choose</Select.Option>
                  {orders.map((order) => (
                    <Select.Option key={order} value={order}>
                      {DATE_ORDER_LABELS[order]}
                    </Select.Option>
                  ))}
                </Select>
                {draft.dateOrders.length > 1 ? (
                  <FormControl.Caption>
                    Every date in this file fits more than one order, so you
                    choose.
                  </FormControl.Caption>
                ) : null}
              </FormControl>
            </div>

            <div
              className={styles.checkGroup}
              role="group"
              aria-labelledby={`${id}-desc`}
            >
              <span id={`${id}-desc`} className={styles.groupLabel}>
                Description
              </span>
              {draft.header.map((name, index) => (
                <FormControl key={`${index}-${name}`} layout="horizontal">
                  <Checkbox
                    checked={mapping.descriptionColumns.includes(index)}
                    onChange={(e) =>
                      set({
                        descriptionColumns: e.target.checked
                          ? [...mapping.descriptionColumns, index].sort(
                              (a, b) => a - b,
                            )
                          : mapping.descriptionColumns.filter(
                              (c) => c !== index,
                            ),
                      })
                    }
                  />
                  <FormControl.Label>{name}</FormControl.Label>
                </FormControl>
              ))}
            </div>

            <FormControl>
              <FormControl.Label>Amounts</FormControl.Label>
              <Select
                block
                value={mapping.amountLayout}
                onChange={(e) =>
                  set({ amountLayout: e.target.value as AmountLayout })
                }
              >
                {(Object.keys(LAYOUT_LABELS) as AmountLayout[]).map(
                  (layout) => (
                    <Select.Option key={layout} value={layout}>
                      {LAYOUT_LABELS[layout]}
                    </Select.Option>
                  ),
                )}
              </Select>
            </FormControl>

            <div className={styles.fieldGrid}>
              {mapping.amountLayout === "split" ? (
                <>
                  <ColumnSelect
                    label="Money out"
                    header={draft.header}
                    value={mapping.outflowColumn}
                    onChange={(outflowColumn) => set({ outflowColumn })}
                  />
                  <ColumnSelect
                    label="Money in"
                    header={draft.header}
                    value={mapping.inflowColumn}
                    onChange={(inflowColumn) => set({ inflowColumn })}
                  />
                </>
              ) : (
                <ColumnSelect
                  label="Amount"
                  header={draft.header}
                  value={mapping.amountColumn}
                  onChange={(amountColumn) => set({ amountColumn })}
                />
              )}
              {mapping.amountLayout === "direction" ? (
                <ColumnSelect
                  label="Debit or credit"
                  header={draft.header}
                  value={mapping.directionColumn}
                  onChange={(directionColumn) => set({ directionColumn })}
                />
              ) : null}
              <ColumnSelect
                label="Status (optional)"
                header={draft.header}
                value={mapping.statusColumn}
                optional
                onChange={(statusColumn) => set({ statusColumn })}
              />
            </div>

            {mapping.amountLayout === "direction" ? (
              <div className={styles.fieldGrid}>
                <FormControl>
                  <FormControl.Label>
                    Values that mean money out
                  </FormControl.Label>
                  <TextInput
                    block
                    value={mapping.outflowValues}
                    onChange={(e) => set({ outflowValues: e.target.value })}
                  />
                </FormControl>
                <FormControl>
                  <FormControl.Label>
                    Values that mean money in
                  </FormControl.Label>
                  <TextInput
                    block
                    value={mapping.inflowValues}
                    onChange={(e) => set({ inflowValues: e.target.value })}
                  />
                </FormControl>
              </div>
            ) : null}
          </fieldset>

          {preview.mappingErrors.length > 0 ? (
            <Flash variant="warning">
              {preview.mappingErrors.map(mappingErrorMessage).join(" ")}
            </Flash>
          ) : null}

          {samples.length > 0 ? (
            <div className={styles.sampleBox}>
              <span className={styles.groupLabel}>
                Do these read the right way round?
              </span>
              <ul className={styles.sampleList}>
                {samples.map(({ line, transaction }) => (
                  <li key={line}>
                    <span>{formatIsoDate(transaction.occurredOn)}</span>
                    <span className={styles.sampleDescription}>
                      {transaction.rawDescription}
                    </span>
                    <span className={styles.sampleAmount}>
                      {transaction.direction === "outflow"
                        ? "Money out"
                        : "Money in"}{" "}
                      {formatCents(transaction.amountCents)}
                    </span>
                  </li>
                ))}
              </ul>
              {draft.signConfirmed ? (
                <span className={styles.confirmed}>Confirmed.</span>
              ) : (
                <div className={styles.sampleActions}>
                  <Button
                    size="small"
                    onClick={() => onChange({ ...draft, signConfirmed: true })}
                  >
                    Yes, that&apos;s right
                  </Button>
                  <Button
                    size="small"
                    variant="invisible"
                    onClick={() => onChange(flipSign(draft))}
                  >
                    No, money in and out are swapped
                  </Button>
                </div>
              )}
            </div>
          ) : null}

          {preview.result ? (
            <>
              <div className={styles.fieldGrid}>
                <FormControl>
                  <FormControl.Label>Statement starts</FormControl.Label>
                  <TextInput
                    type="date"
                    block
                    value={draft.periodStart}
                    onChange={(e) =>
                      onChange({ ...draft, periodStart: e.target.value })
                    }
                  />
                </FormControl>
                <FormControl>
                  <FormControl.Label>Statement ends</FormControl.Label>
                  <TextInput
                    type="date"
                    block
                    value={draft.periodEnd}
                    onChange={(e) =>
                      onChange({ ...draft, periodEnd: e.target.value })
                    }
                  />
                  <FormControl.Caption>
                    Defaults to the first and last transaction. Set the
                    statement&apos;s own dates if they differ, so full months
                    count.
                  </FormControl.Caption>
                </FormControl>
              </div>

              <p className={styles.summary}>
                {preview.result.transactions.length} transactions read
                {preview.result.skippedZero > 0
                  ? ` · ${preview.result.skippedZero} with a zero amount left out`
                  : ""}
                {preview.result.errors.length + draft.skippedLines.length > 0
                  ? ` · ${unreadable} ${unreadable === 1 ? "row" : "rows"} can't be read`
                  : ""}
              </p>
              {draft.leftOutLines > 0 ? (
                <Flash variant="warning">
                  {draft.leftOutLines === 1
                    ? "1 line starts with a date but has no amount on the same line, so it was left out."
                    : `${draft.leftOutLines} lines start with a date but have no amount on the same line, so they were left out.`}{" "}
                  Check the count against your statement, and add anything
                  missing by hand.
                </Flash>
              ) : null}
              {preview.result.errors.length + draft.skippedLines.length > 0 ? (
                <ul className={styles.rowErrors}>
                  {draft.skippedLines.slice(0, MAX_ROW_MESSAGES).map((line) => (
                    <li key={`skip-${line}`}>
                      Line {line}: the number of cells doesn&apos;t match the
                      header.
                    </li>
                  ))}
                  {preview.result.errors
                    .slice(0, MAX_ROW_MESSAGES)
                    .map((error) => (
                      <li key={`${error.line}-${error.field}`}>
                        {rowErrorMessage(error, draft.format)}
                      </li>
                    ))}
                </ul>
              ) : null}
            </>
          ) : null}
        </>
      )}

      {problems.length > 0 && !draft.fileError ? (
        <ul className={styles.problems} aria-label="Still to do">
          {problems.map((problem) => (
            <li key={problem}>{READINESS_MESSAGES[problem]}</li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
