"use client";

import { useState, useTransition } from "react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { Button, Flash, IconButton, Link } from "@primer/react";
import {
  ChecklistIcon,
  PencilIcon,
  PlusIcon,
  SyncIcon,
  TrashIcon,
} from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge, type Status } from "@/components/ui/status-badge";
import type { FundingStatus } from "@/domain/cash-flow/bill-funding";
import {
  BILLS_DESCRIPTION,
  emptyBillForm,
  type BillFormValues,
  type BillView,
  type BillsViewModel,
} from "@/features/bills";
import { setBillActiveAction } from "@/server/actions/bills";
import { BillDialog } from "./bill-dialog";
import { DeleteBillDialog } from "./delete-bill-dialog";
import styles from "./bills.module.css";

type OpenDialog =
  | { kind: "form"; initial: BillFormValues }
  | { kind: "delete"; bill: BillView }
  | null;

/** Funding as a status badge: never color alone (ui-tracking.md). */
const FUNDING_BADGE: Record<FundingStatus, Status> = {
  funded: "success",
  partly_funded: "info",
  planned: "neutral",
  uncovered: "warning",
};

export function BillsView({
  bills,
  dueSoon,
  accountOptions,
  scheduleOptions,
}: BillsViewModel) {
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const router = useRouter();

  const closeDialog = () => setDialog(null);

  /** As on Accounts: ask for the page again after a write. */
  const afterSave = () => {
    setDialog(null);
    router.refresh();
  };

  function setActive(bill: BillView, active: boolean) {
    setToggleError(null);
    setTogglingId(bill.id);
    startTransition(async () => {
      const result = await setBillActiveAction(bill.id, active);
      setTogglingId(null);
      if (result.ok) router.refresh();
      else setToggleError(result.error);
    });
  }

  const addButton = (
    <Button
      variant="primary"
      leadingVisual={PlusIcon}
      onClick={() => setDialog({ kind: "form", initial: emptyBillForm() })}
    >
      Add bill
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Bills"
        description={BILLS_DESCRIPTION}
        actions={addButton}
      />

      {bills.length === 0 ? (
        <EmptyState
          icon={ChecklistIcon}
          variant="outlined"
          title="No bills yet"
          description="Add what you pay regularly, like rent, utilities, insurance, and subscriptions. Safe to Spend needs your recurring bills to know what's already spoken for."
          action={addButton}
        />
      ) : (
        <div className={styles.stack}>
          <Card as="section" aria-labelledby="due-soon-heading">
            <h2 id="due-soon-heading" className={styles.cardTitle}>
              Due before your next payday
            </h2>
            {dueSoon.status === "no_payday" ? (
              <p className={styles.caption}>
                Add a{" "}
                <Link as={NextLink} href="/paychecks">
                  pay schedule
                </Link>{" "}
                to see which bills fall due before you&apos;re next paid.
              </p>
            ) : (
              <>
                <p className={styles.totalLine}>{dueSoon.totalLabel}</p>
                {dueSoon.items.length === 0 ? (
                  <p className={styles.none}>
                    Nothing is due before {dueSoon.paydayLabel}.
                  </p>
                ) : (
                  <ul className={styles.dueList}>
                    {dueSoon.items.map((item) => (
                      <li key={item.key} className={styles.dueItem}>
                        <span>
                          <span className={styles.dueDate}>
                            {item.dateLabel}
                          </span>
                          <span className={styles.dueName}>{item.name}</span>
                          <span className={styles.dueName}>
                            {item.fundingLabel}
                          </span>
                        </span>
                        <span className={styles.dueAmount}>
                          {item.amountLabel}
                          {item.isEstimate ? " (estimate)" : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </Card>

          <section aria-labelledby="bills-heading">
            <div className={styles.sectionHead}>
              <h2 id="bills-heading" className={styles.sectionHeading}>
                Recurring bills
              </h2>
            </div>
            {toggleError ? (
              <Flash variant="danger" className={styles.pageError}>
                {toggleError}
              </Flash>
            ) : null}
            <Card padding="none">
              <ul className={styles.rows}>
                {bills.map((bill) => (
                  <li
                    key={bill.id}
                    className={`${styles.row} ${bill.isActive ? "" : styles.paused}`}
                  >
                    <div className={styles.rowMain}>
                      <span className={styles.rowName}>{bill.name}</span>
                      <div className={styles.rowMeta}>
                        <span>{bill.cadenceLabel}</span>
                        <span>{bill.essentialLabel}</span>
                        {bill.nextDueLabel ? (
                          <span>{bill.nextDueLabel}</span>
                        ) : null}
                        <span>{bill.accountLabel}</span>
                        <span>{bill.fundingRuleLabel}</span>
                      </div>
                      <div className={styles.badges}>
                        {bill.isActive ? null : (
                          <StatusBadge status="neutral">Paused</StatusBadge>
                        )}
                        {bill.isEstimate ? (
                          <StatusBadge status="info">Estimate</StatusBadge>
                        ) : null}
                        <StatusBadge
                          status={
                            bill.autopayLabel === "Autopay on"
                              ? "success"
                              : "neutral"
                          }
                          icon={SyncIcon}
                        >
                          {bill.autopayLabel}
                        </StatusBadge>
                        {bill.fundingLabel ? (
                          <StatusBadge
                            status={
                              bill.fundingStatus
                                ? FUNDING_BADGE[bill.fundingStatus]
                                : "neutral"
                            }
                          >
                            {bill.fundingLabel}
                          </StatusBadge>
                        ) : null}
                      </div>
                    </div>
                    <span className={styles.rowAmount}>
                      {bill.amountLabel}
                      <span className={styles.rowAmountUnit}>
                        {bill.periodLabel}
                      </span>
                    </span>
                    <div className={styles.rowActions}>
                      <IconButton
                        icon={PencilIcon}
                        variant="invisible"
                        aria-label={`Edit ${bill.name}`}
                        onClick={() =>
                          setDialog({ kind: "form", initial: bill.form })
                        }
                      />
                      <Button
                        size="small"
                        loading={togglingId === bill.id}
                        aria-label={`${bill.isActive ? "Pause" : "Resume"} ${bill.name}`}
                        onClick={() => setActive(bill, !bill.isActive)}
                      >
                        {bill.isActive ? "Pause" : "Resume"}
                      </Button>
                      <IconButton
                        icon={TrashIcon}
                        variant="invisible"
                        aria-label={`Delete ${bill.name}`}
                        onClick={() => setDialog({ kind: "delete", bill })}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </section>

          <details className={styles.assumptions}>
            <summary>Assumptions behind these dates</summary>
            <ul className={styles.bullets}>
              <li>
                Due dates are projected from each bill&apos;s schedule. A bill
                due on a day a month doesn&apos;t have falls on its last day.
              </li>
              <li>
                A bill that varies is planned at the estimate you entered until
                its actual amount is known.
              </li>
              <li>
                Paying a bill isn&apos;t tracked yet, so a bill whose date has
                passed is not shown as due, even if it&apos;s still unpaid.
              </li>
              <li>
                Autopay and funding are separate: funding becomes known once
                bills can be assigned to the paychecks that cover them.
              </li>
            </ul>
          </details>
        </div>
      )}

      {dialog?.kind === "form" ? (
        <BillDialog
          initial={dialog.initial}
          accountOptions={accountOptions}
          scheduleOptions={scheduleOptions}
          onClose={closeDialog}
          onSaved={afterSave}
        />
      ) : null}
      {dialog?.kind === "delete" ? (
        <DeleteBillDialog
          bill={dialog.bill}
          onClose={closeDialog}
          onSaved={afterSave}
        />
      ) : null}
    </>
  );
}
