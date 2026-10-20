"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Flash, IconButton } from "@primer/react";
import {
  CalendarIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { FinancialMetric } from "@/components/ui/financial-metric";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  PAYCHECKS_DESCRIPTION,
  emptyPayScheduleForm,
  type PayScheduleFormValues,
  type PayScheduleView,
  type PaychecksViewModel,
} from "@/features/paychecks";
import { setPayScheduleActiveAction } from "@/server/actions/paychecks";
import { DeletePayScheduleDialog } from "./delete-pay-schedule-dialog";
import { PayScheduleDialog } from "./pay-schedule-dialog";
import styles from "./paychecks.module.css";

type OpenDialog =
  | { kind: "form"; initial: PayScheduleFormValues }
  | { kind: "delete"; schedule: PayScheduleView }
  | null;

export function PaychecksView({ schedules, next, months }: PaychecksViewModel) {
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

  function setActive(schedule: PayScheduleView, active: boolean) {
    setToggleError(null);
    setTogglingId(schedule.id);
    startTransition(async () => {
      const result = await setPayScheduleActiveAction(schedule.id, active);
      setTogglingId(null);
      if (result.ok) router.refresh();
      else setToggleError(result.error);
    });
  }

  const addButton = (
    <Button
      variant="primary"
      leadingVisual={PlusIcon}
      onClick={() =>
        setDialog({ kind: "form", initial: emptyPayScheduleForm() })
      }
    >
      Add pay schedule
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Paychecks"
        description={PAYCHECKS_DESCRIPTION}
        actions={addButton}
      />

      {schedules.length === 0 ? (
        <EmptyState
          icon={CalendarIcon}
          variant="outlined"
          title="No pay schedule yet"
          description="Add when you're paid and how much you take home. Safe to Spend needs your next payday to know how far ahead to plan."
          action={addButton}
        />
      ) : (
        <div className={styles.stack}>
          <Card>
            <h2 className={styles.cardTitle}>Next payday</h2>
            {next ? (
              <>
                <FinancialMetric size="medium" className={styles.metric}>
                  {next.dateLabel}
                </FinancialMetric>
                <p className={styles.caption}>
                  {next.amountLabel} expected from {next.scheduleName}. Expected
                  pay isn&apos;t counted as cash until it arrives.
                </p>
              </>
            ) : (
              <p className={styles.caption}>
                No upcoming payday: every schedule is paused.
              </p>
            )}
          </Card>

          <section aria-labelledby="schedules-heading">
            <div className={styles.sectionHead}>
              <h2 id="schedules-heading" className={styles.sectionHeading}>
                Pay schedules
              </h2>
            </div>
            {toggleError ? (
              <Flash variant="danger" className={styles.pageError}>
                {toggleError}
              </Flash>
            ) : null}
            <Card padding="none">
              <ul className={styles.rows}>
                {schedules.map((schedule) => (
                  <li
                    key={schedule.id}
                    className={`${styles.row} ${schedule.isActive ? "" : styles.paused}`}
                  >
                    <div className={styles.rowMain}>
                      <span className={styles.rowName}>{schedule.name}</span>
                      <div className={styles.rowMeta}>
                        <span>{schedule.cadenceLabel}</span>
                        {schedule.weekendLabel ? (
                          <span>{schedule.weekendLabel}</span>
                        ) : null}
                        {schedule.nextLabel ? (
                          <span>{schedule.nextLabel}</span>
                        ) : null}
                      </div>
                      {!schedule.isActive || schedule.threePaycheckLabel ? (
                        <div className={styles.badges}>
                          {schedule.isActive ? null : (
                            <StatusBadge status="neutral">Paused</StatusBadge>
                          )}
                          {schedule.threePaycheckLabel ? (
                            <StatusBadge status="info">
                              {schedule.threePaycheckLabel}
                            </StatusBadge>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                    <span className={styles.rowAmount}>
                      {schedule.amountLabel}
                      <span className={styles.rowAmountUnit}>/ paycheck</span>
                    </span>
                    <div className={styles.rowActions}>
                      <IconButton
                        icon={PencilIcon}
                        variant="invisible"
                        aria-label={`Edit ${schedule.name}`}
                        onClick={() =>
                          setDialog({ kind: "form", initial: schedule.form })
                        }
                      />
                      <Button
                        size="small"
                        loading={togglingId === schedule.id}
                        aria-label={`${schedule.isActive ? "Pause" : "Resume"} ${schedule.name}`}
                        onClick={() => setActive(schedule, !schedule.isActive)}
                      >
                        {schedule.isActive ? "Pause" : "Resume"}
                      </Button>
                      <IconButton
                        icon={TrashIcon}
                        variant="invisible"
                        aria-label={`Delete ${schedule.name}`}
                        onClick={() => setDialog({ kind: "delete", schedule })}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </section>

          <section aria-labelledby="upcoming-heading">
            <div className={styles.sectionHead}>
              <h2 id="upcoming-heading" className={styles.sectionHeading}>
                Upcoming paydays
              </h2>
            </div>
            <div className={styles.months}>
              {months.map((month) => (
                <Card
                  key={month.month}
                  as="section"
                  aria-labelledby={`month-${month.month}`}
                >
                  <div className={styles.sectionHead}>
                    <h3
                      id={`month-${month.month}`}
                      className={styles.sectionHeading}
                    >
                      {month.monthLabel}
                    </h3>
                    <span className={styles.sectionTotal}>
                      {month.totalLabel}
                    </span>
                  </div>
                  {month.threePaycheckSchedules.length > 0 ? (
                    <div className={`${styles.badges} ${styles.monthBadges}`}>
                      <StatusBadge status="info">
                        Three-paycheck month:{" "}
                        {month.threePaycheckSchedules.join(", ")}
                      </StatusBadge>
                    </div>
                  ) : null}
                  {month.paydays.length === 0 ? (
                    <p className={styles.none}>No more paydays this month.</p>
                  ) : (
                    <ul className={styles.paydays}>
                      {month.paydays.map((payday) => (
                        <li key={payday.key} className={styles.payday}>
                          <span>
                            <span className={styles.paydayDate}>
                              {payday.dateLabel}
                            </span>
                            <span className={styles.paydayName}>
                              {payday.scheduleName}
                            </span>
                          </span>
                          <span className={styles.paydayAmount}>
                            {payday.amountLabel}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              ))}
            </div>
          </section>

          <details className={styles.assumptions}>
            <summary>Assumptions behind these dates</summary>
            <ul className={styles.bullets}>
              <li>
                Paydays are projected from your schedules, not confirmed by your
                employer or bank.
              </li>
              <li>
                Bank holidays aren&apos;t accounted for, so a payday on a
                holiday may arrive a day early or late.
              </li>
              <li>
                Amounts are the take-home pay you entered. Expected pay is not
                counted as available cash, and paychecks can&apos;t be marked
                received yet.
              </li>
            </ul>
          </details>
        </div>
      )}

      {dialog?.kind === "form" ? (
        <PayScheduleDialog
          initial={dialog.initial}
          onClose={closeDialog}
          onSaved={afterSave}
        />
      ) : null}
      {dialog?.kind === "delete" ? (
        <DeletePayScheduleDialog
          schedule={dialog.schedule}
          onClose={closeDialog}
          onSaved={afterSave}
        />
      ) : null}
    </>
  );
}
