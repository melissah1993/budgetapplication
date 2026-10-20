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
  type PaycheckMarkValues,
  type PaydayView,
  type PayScheduleFormValues,
  type PayScheduleView,
  type PaychecksViewModel,
} from "@/features/paychecks";
import {
  recordPaycheckAction,
  setPayScheduleActiveAction,
  undoPaycheckAction,
} from "@/server/actions/paychecks";
import { MarkReceivedDialog } from "./mark-received-dialog";
import { PaydayItem } from "./payday-item";
import { DeletePayScheduleDialog } from "./delete-pay-schedule-dialog";
import { PayScheduleDialog } from "./pay-schedule-dialog";
import styles from "./paychecks.module.css";

type OpenDialog =
  | { kind: "form"; initial: PayScheduleFormValues }
  | { kind: "delete"; schedule: PayScheduleView }
  | { kind: "received"; mark: PaycheckMarkValues }
  | null;

export function PaychecksView({
  schedules,
  next,
  months,
  recent,
}: PaychecksViewModel) {
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [paydayError, setPaydayError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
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

  function settle(
    key: string,
    action: () => Promise<{ ok: boolean; error?: string }>,
  ) {
    setPaydayError(null);
    setBusyKey(key);
    startTransition(async () => {
      const result = await action();
      setBusyKey(null);
      if (result.ok) router.refresh();
      else setPaydayError(result.error ?? null);
    });
  }

  const skip = (mark: PaycheckMarkValues) =>
    settle(`${mark.scheduleId}:${mark.expectedOn}`, () =>
      recordPaycheckAction({
        scheduleId: mark.scheduleId,
        expectedOn: mark.expectedOn,
        outcome: "skipped",
        receivedOn: null,
        amount: null,
      }),
    );

  const undo = (payday: PaydayView) =>
    settle(payday.key, () =>
      undoPaycheckAction(payday.undo!.scheduleId, payday.undo!.expectedOn),
    );

  const paydayItem = (payday: PaydayView) => (
    <PaydayItem
      key={payday.key}
      payday={payday}
      busyKey={busyKey}
      onMark={(mark) => setDialog({ kind: "received", mark })}
      onSkip={skip}
      onUndo={undo}
    />
  );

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

          {paydayError ? (
            <Flash variant="danger" className={styles.pageError}>
              {paydayError}
            </Flash>
          ) : null}

          <Card as="section" aria-labelledby="recent-heading">
            <h2 id="recent-heading" className={styles.cardTitle}>
              Recent paydays
            </h2>
            <p className={styles.caption}>
              Mark each payday received once the money is in your account, or
              skipped if it didn&apos;t come. Only received pay can count as
              cash.
            </p>
            {recent.length === 0 ? (
              <p className={styles.none}>No paydays in the last five weeks.</p>
            ) : (
              <ul className={styles.paydays}>{recent.map(paydayItem)}</ul>
            )}
          </Card>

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
                  <div className={styles.monthHead}>
                    <h3
                      id={`month-${month.month}`}
                      className={styles.sectionHeading}
                    >
                      {month.monthLabel}
                    </h3>
                    <span className={styles.monthTotal}>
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
                      {month.paydays.map(paydayItem)}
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
                Amounts are the take-home pay you entered. Expected pay is never
                counted as available cash; pay you mark received counts only if
                it arrived after your balances were last updated.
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
      {dialog?.kind === "received" ? (
        <MarkReceivedDialog
          mark={dialog.mark}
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
