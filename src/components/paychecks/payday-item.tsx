"use client";

import { Button } from "@primer/react";
import { StatusBadge } from "@/components/ui/status-badge";
import type { PaycheckMarkValues, PaydayView } from "@/features/paychecks";
import styles from "./paychecks.module.css";

interface PaydayItemProps {
  payday: PaydayView;
  /** The payday whose action is running, by key. */
  busyKey: string | null;
  onMark: (mark: PaycheckMarkValues) => void;
  onSkip: (mark: PaycheckMarkValues) => void;
  onUndo: (payday: PaydayView) => void;
}

/** One payday: its date, schedule, amount, what happened, and what to do. */
export function PaydayItem({
  payday,
  busyKey,
  onMark,
  onSkip,
  onUndo,
}: PaydayItemProps) {
  const busy = busyKey === payday.key;
  const label = `${payday.scheduleName}, ${payday.dateLabel}`;
  return (
    <li className={styles.payday}>
      <div className={styles.paydayMain}>
        <span className={styles.paydayDate}>{payday.dateLabel}</span>
        <span className={styles.paydayName}>{payday.scheduleName}</span>
        {payday.status !== "expected" ? (
          <span className={styles.paydayOutcome}>
            <StatusBadge
              status={payday.status === "received" ? "success" : "neutral"}
            >
              {payday.outcomeLabel}
            </StatusBadge>
          </span>
        ) : null}
        {payday.covers.length > 0 ? (
          <div className={styles.covers}>
            <ul
              className={styles.coverList}
              aria-label={`Bills covered by ${label}`}
            >
              {payday.covers.map((cover) => (
                <li key={cover.key} className={styles.cover}>
                  <span>{cover.label}</span>
                  <span className={styles.coverAmount}>
                    {cover.amountLabel}
                  </span>
                </li>
              ))}
            </ul>
            {payday.overAssigned ? (
              <StatusBadge status="warning">{payday.leftLabel}</StatusBadge>
            ) : (
              <span className={styles.coverLeft}>{payday.leftLabel}</span>
            )}
          </div>
        ) : null}
      </div>
      <span className={styles.paydayEnd}>
        <span className={styles.paydayAmount}>
          {payday.amountLabel}
          {payday.status === "expected" ? (
            <span className={styles.paydayAmountNote}> expected</span>
          ) : null}
        </span>
        {payday.status === "expected" && payday.mark ? (
          <span className={styles.paydayActions}>
            <Button
              size="small"
              aria-label={`Mark received: ${label}`}
              onClick={() => onMark(payday.mark!)}
            >
              Mark received
            </Button>
            <Button
              size="small"
              variant="invisible"
              loading={busy}
              aria-label={`Mark skipped: ${label}`}
              onClick={() => onSkip(payday.mark!)}
            >
              Mark skipped
            </Button>
          </span>
        ) : payday.undo ? (
          <Button
            size="small"
            variant="invisible"
            loading={busy}
            aria-label={`Undo: ${label}`}
            onClick={() => onUndo(payday)}
          >
            Undo
          </Button>
        ) : null}
      </span>
    </li>
  );
}
