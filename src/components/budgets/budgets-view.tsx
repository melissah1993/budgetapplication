"use client";

import { useState } from "react";
import { usePendingSave } from "@/components/ui/use-pending-save";
import { Button, Flash, IconButton } from "@primer/react";
import {
  ArchiveIcon,
  PencilIcon,
  PlusIcon,
  StackIcon,
} from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { FinancialMetric } from "@/components/ui/financial-metric";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  BUDGETS_DESCRIPTION,
  type BucketView,
  type BudgetsViewModel,
} from "@/features/budgets";
import { restoreBucketAction } from "@/server/actions/budgets";
import { ArchiveBucketDialog } from "./archive-bucket-dialog";
import { BucketFormDialog } from "./bucket-form-dialog";
import styles from "./budgets.module.css";

type OpenDialog =
  | { kind: "create" }
  | { kind: "edit"; bucket: BucketView }
  | { kind: "archive"; bucket: BucketView }
  | null;

export function BudgetsView({
  monthLabel,
  totalPlanned,
  groups,
  archived,
}: BudgetsViewModel) {
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [, startSave] = usePendingSave();

  const closeDialog = () => setDialog(null);

  function restore(bucketId: string) {
    setRestoreError(null);
    setRestoringId(bucketId);
    startSave(async () => {
      const result = await restoreBucketAction(bucketId);
      setRestoringId(null);
      if (!result.ok) setRestoreError(result.error);
    });
  }

  const addButton = (
    <Button
      variant="primary"
      leadingVisual={PlusIcon}
      onClick={() => setDialog({ kind: "create" })}
    >
      Add bucket
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Budgets"
        description={BUDGETS_DESCRIPTION}
        actions={addButton}
      />

      <div className={styles.stack}>
        {/* The plan total — the one emphasized card on this screen. */}
        <Card
          as="section"
          variant="emphasis"
          padding="large"
          aria-labelledby="planned-total-heading"
        >
          <h2 id="planned-total-heading" className={styles.cardTitle}>
            Monthly planned allocation &middot; {monthLabel}
          </h2>
          <FinancialMetric className={styles.metric}>
            {totalPlanned}
          </FinancialMetric>
          <p className={styles.caption}>
            This is what you plan to put in each bucket, not what you have
            spent. Spending data starts after your first import.
          </p>
          <div className={styles.badges}>
            <StatusBadge status="info">Plan</StatusBadge>
          </div>
        </Card>

        {groups.length === 0 ? (
          <EmptyState
            icon={StackIcon}
            variant="outlined"
            title="No buckets in your plan"
            description="Add a bucket for each thing your money needs to do each month."
            action={addButton}
          />
        ) : (
          groups.map((group) => (
            <section
              key={group.purpose}
              aria-labelledby={`group-${group.purpose}-heading`}
            >
              <h2
                id={`group-${group.purpose}-heading`}
                className={styles.groupHeading}
              >
                {group.label}{" "}
                <span className={styles.groupCount}>
                  {group.buckets.length}{" "}
                  {group.buckets.length === 1 ? "bucket" : "buckets"}
                </span>
              </h2>
              <Card padding="none">
                <ul className={styles.rows}>
                  {group.buckets.map((bucket) => (
                    <li key={bucket.id} className={styles.row}>
                      <div className={styles.rowMain}>
                        <span className={styles.rowName}>{bucket.name}</span>
                        <div className={styles.rowMeta}>
                          {bucket.classificationLabel ? (
                            <span>{bucket.classificationLabel}</span>
                          ) : null}
                          <span>{bucket.capLabel}</span>
                          {bucket.fundedGoal ? (
                            <span>Funds {bucket.fundedGoal.name}</span>
                          ) : null}
                        </div>
                      </div>
                      <span className={styles.rowAmount}>
                        {bucket.planned}
                        <span className={styles.rowAmountUnit}>
                          planned / mo
                        </span>
                      </span>
                      <div className={styles.rowActions}>
                        <IconButton
                          icon={PencilIcon}
                          variant="invisible"
                          aria-label={`Edit ${bucket.name}`}
                          onClick={() => setDialog({ kind: "edit", bucket })}
                        />
                        <IconButton
                          icon={ArchiveIcon}
                          variant="invisible"
                          aria-label={`Archive ${bucket.name}`}
                          onClick={() => setDialog({ kind: "archive", bucket })}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          ))
        )}

        {archived.length > 0 ? (
          <details className={styles.archived}>
            <summary>
              Archived buckets ({archived.length}) &mdash; not in your plan
            </summary>
            <div className={styles.archivedList}>
              {restoreError ? (
                <Flash variant="danger" className={styles.pageError}>
                  {restoreError}
                </Flash>
              ) : null}
              <Card variant="subtle" padding="none">
                <ul className={styles.rows}>
                  {archived.map((bucket) => (
                    <li
                      key={bucket.id}
                      className={`${styles.row} ${styles.archivedRow}`}
                    >
                      <div className={styles.rowMain}>
                        <span className={styles.rowName}>{bucket.name}</span>
                        <div className={styles.rowMeta}>
                          <span>{bucket.typeLabel}</span>
                          <span>Archived {bucket.archivedOn}</span>
                        </div>
                      </div>
                      <Button
                        size="small"
                        loading={restoringId === bucket.id}
                        aria-label={`Restore ${bucket.name}`}
                        onClick={() => restore(bucket.id)}
                      >
                        Restore
                      </Button>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </details>
        ) : null}
      </div>

      {dialog?.kind === "create" ? (
        <BucketFormDialog bucket={null} onClose={closeDialog} />
      ) : null}
      {dialog?.kind === "edit" ? (
        <BucketFormDialog bucket={dialog.bucket} onClose={closeDialog} />
      ) : null}
      {dialog?.kind === "archive" ? (
        <ArchiveBucketDialog bucket={dialog.bucket} onClose={closeDialog} />
      ) : null}
    </>
  );
}
