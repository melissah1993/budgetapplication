"use client";

import { useState } from "react";
import Form from "next/form";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import {
  Button,
  Flash,
  FormControl,
  IconButton,
  Select,
  TextInput,
} from "@primer/react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ListUnorderedIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
} from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { FinancialMetric } from "@/components/ui/financial-metric";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  takesBucket,
  type LedgerRowView,
  type LedgerViewModel,
} from "@/features/transactions";
import { ledgerHref } from "@/lib/validation/ledger";
import { AddTransactionDialog } from "./add-transaction-dialog";
import { TransactionEditDialog } from "./transaction-edit-dialog";
import styles from "./transactions.module.css";

const PAGE = 50;

const DESCRIPTION =
  "Everything in your accounts, month by month. Transfers and card payments are shown but never counted as spending.";

/**
 * The transaction ledger. Filters travel in the URL (ids and fixed values
 * only); the text search stays in the browser, so what you search for is
 * never sent anywhere.
 */
export function LedgerView(model: LedgerViewModel) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [editing, setEditing] = useState<LedgerRowView | null>(null);
  const [adding, setAdding] = useState(false);
  const router = useRouter();

  const addButton = model.entry ? (
    <Button
      variant="primary"
      leadingVisual={PlusIcon}
      onClick={() => setAdding(true)}
    >
      Add transaction
    </Button>
  ) : null;

  const addDialog =
    adding && model.entry ? (
      <AddTransactionDialog
        options={model.entry}
        buckets={model.editBuckets}
        initialAccountId={model.filter.account || null}
        onClose={() => setAdding(false)}
        onSaved={(occurredOn) => {
          setAdding(false);
          // Show the entry's month, unfiltered, so the new row is in view.
          router.push(
            ledgerHref({
              month: occurredOn.slice(0, 7),
              accountId: null,
              bucket: null,
              show: "all",
            }),
          );
          router.refresh();
        }}
      />
    ) : null;

  if (!model.hasTransactions) {
    return (
      <>
        <PageHeader
          title="Transactions"
          description={DESCRIPTION}
          actions={addButton}
        />
        <EmptyState
          variant="outlined"
          icon={ListUnorderedIcon}
          title="No transactions yet"
          description={
            model.entry
              ? "Add a transaction yourself, or import a statement."
              : "Add an account first, then add transactions or import a statement."
          }
          action={
            model.entry ? (
              <NextLink href="/imports">Go to Imports</NextLink>
            ) : (
              <NextLink href="/accounts">Go to Accounts</NextLink>
            )
          }
        />
        {addDialog}
      </>
    );
  }

  const needle = query.trim().toLowerCase();
  const matching = needle
    ? model.rows.filter((row) => row.searchText.includes(needle))
    : model.rows;
  const visible = matching.slice(0, shown);

  return (
    <>
      <PageHeader
        title="Transactions"
        description={DESCRIPTION}
        actions={addButton}
      />

      <Form
        // Remount on every navigation so the selects show the current filter.
        key={`${model.filter.month}|${model.filter.account}|${model.filter.bucket}|${model.filter.show}`}
        action="/transactions"
        className={styles.filters}
      >
        <FormControl>
          <FormControl.Label>Month</FormControl.Label>
          <Select name="month" defaultValue={model.filter.month} block>
            {model.options.months.map((option) => (
              <Select.Option key={option.value} value={option.value}>
                {option.label}
              </Select.Option>
            ))}
          </Select>
        </FormControl>
        <FormControl>
          <FormControl.Label>Account</FormControl.Label>
          <Select name="account" defaultValue={model.filter.account} block>
            <Select.Option value="">All accounts</Select.Option>
            {model.options.accounts.map((option) => (
              <Select.Option key={option.value} value={option.value}>
                {option.label}
              </Select.Option>
            ))}
          </Select>
        </FormControl>
        <FormControl>
          <FormControl.Label>Bucket</FormControl.Label>
          <Select name="bucket" defaultValue={model.filter.bucket} block>
            <Select.Option value="">All buckets</Select.Option>
            {model.options.buckets.map((option) => (
              <Select.Option key={option.value} value={option.value}>
                {option.label}
              </Select.Option>
            ))}
          </Select>
        </FormControl>
        <FormControl>
          <FormControl.Label>Show</FormControl.Label>
          <Select name="show" defaultValue={model.filter.show} block>
            {model.options.groups.map((option) => (
              <Select.Option key={option.value} value={option.value}>
                {option.label}
              </Select.Option>
            ))}
          </Select>
        </FormControl>
        <div className={styles.filterActions}>
          <Button type="submit">Apply filters</Button>
          {model.filtered ? (
            <NextLink href={model.clearHref} className={styles.clearLink}>
              Clear filters
            </NextLink>
          ) : null}
        </div>
      </Form>

      <div className={styles.monthBar}>
        {model.previousMonthHref ? (
          <NextLink href={model.previousMonthHref} className={styles.monthLink}>
            <ArrowLeftIcon size={16} /> Earlier month
          </NextLink>
        ) : (
          <span />
        )}
        <h2 className={styles.monthTitle}>{model.monthLabel}</h2>
        {model.nextMonthHref ? (
          <NextLink href={model.nextMonthHref} className={styles.monthLink}>
            Later month <ArrowRightIcon size={16} />
          </NextLink>
        ) : (
          <span />
        )}
      </div>

      <ul
        className={styles.summary}
        aria-label={`Totals for ${model.monthLabel}`}
      >
        {model.summary.map((item) => (
          <Card as="li" key={item.label} className={styles.summaryItem}>
            <span className={styles.summaryLabel}>{item.label}</span>
            <FinancialMetric size="medium">{item.value}</FinancialMetric>
            <span className={styles.caption}>{item.caption}</span>
          </Card>
        ))}
      </ul>
      {model.filtered ? (
        <p className={styles.caption}>
          Totals and rows follow the filters above.
        </p>
      ) : null}

      {model.truncated ? (
        <Flash variant="warning" className={styles.flash}>
          This month has more transactions than the ledger shows at once. Filter
          by account or bucket to see the rest.
        </Flash>
      ) : null}

      <div className={styles.searchRow}>
        <FormControl className={styles.search}>
          <FormControl.Label>Search this month</FormControl.Label>
          <TextInput
            block
            leadingVisual={SearchIcon}
            value={query}
            placeholder="Merchant or bank description"
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE);
            }}
          />
          <FormControl.Caption>
            Searched on this device; nothing you type is sent.
          </FormControl.Caption>
        </FormControl>
        <p className={styles.count} aria-live="polite">
          {matching.length === model.rows.length
            ? `${model.rows.length.toLocaleString("en-US")} ${model.rows.length === 1 ? "transaction" : "transactions"}`
            : `${matching.length.toLocaleString("en-US")} of ${model.rows.length.toLocaleString("en-US")} match`}
        </p>
      </div>

      {matching.length === 0 ? (
        <EmptyState
          icon={SearchIcon}
          title="Nothing matches"
          description={
            needle
              ? "No transaction this month matches that search."
              : "No transactions match these filters this month."
          }
        />
      ) : (
        <div className={styles.tableWrap}>
          {/* Explicit roles keep table semantics when rows stack at phone width. */}
          <table className={styles.table} role="table">
            <caption className={styles.visuallyHidden}>
              Transactions in {model.monthLabel}, newest first
            </caption>
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">
                  Date
                </th>
                <th scope="col" role="columnheader">
                  Description
                </th>
                <th scope="col" role="columnheader">
                  Account
                </th>
                <th scope="col" role="columnheader">
                  Type
                </th>
                <th scope="col" role="columnheader">
                  Bucket
                </th>
                <th
                  scope="col"
                  role="columnheader"
                  className={styles.amountHead}
                >
                  Amount
                </th>
                <th scope="col" role="columnheader">
                  <span className={styles.visuallyHidden}>Edit</span>
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {visible.map((row) => (
                <tr key={row.id} role="row">
                  <td role="cell" data-label="Date" className={styles.date}>
                    {row.date}
                  </td>
                  <td role="cell" data-label="Description">
                    <div className={styles.description}>
                      <span className={styles.merchant}>{row.merchant}</span>
                      {row.flag ? (
                        <StatusBadge status={row.flag.status}>
                          {row.flag.label}
                        </StatusBadge>
                      ) : null}
                      {row.raw ? (
                        <span className={styles.raw}>{row.raw}</span>
                      ) : null}
                    </div>
                  </td>
                  <td role="cell" data-label="Account">
                    {row.account}
                  </td>
                  <td role="cell" data-label="Type">
                    {row.type}
                  </td>
                  <td role="cell" data-label="Bucket">
                    {row.bucket ?? "—"}
                  </td>
                  <td
                    role="cell"
                    data-label="Amount"
                    className={[
                      styles.amount,
                      row.direction === "in" ? styles.amountIn : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <Money cents={row.amountCents} direction={row.direction} />
                  </td>
                  <td role="cell" className={styles.editCell}>
                    <IconButton
                      icon={PencilIcon}
                      variant="invisible"
                      size="small"
                      aria-label={`Edit ${row.merchant}, ${row.date}`}
                      onClick={() => setEditing(row)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing ? (
        <TransactionEditDialog
          row={editing}
          siblings={model.rows.filter(
            (other) =>
              other.id !== editing.id &&
              other.edit.merchantKey !== "" &&
              other.edit.merchantKey === editing.edit.merchantKey &&
              other.edit.typeOptions.length > 1 &&
              takesBucket(other.edit.type),
          )}
          buckets={model.editBuckets}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}
      {addDialog}

      {matching.length > shown ? (
        <Button className={styles.more} onClick={() => setShown(shown + PAGE)}>
          Show {Math.min(PAGE, matching.length - shown)} more
        </Button>
      ) : null}
    </>
  );
}
