"use client";

import NextLink from "next/link";
import { Text, ProgressBar, Flash, Link } from "@primer/react";
import { AlertIcon, InfoIcon, TelescopeIcon } from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Eyebrow } from "@/components/ui/eyebrow";
import { FinancialMetric } from "@/components/ui/financial-metric";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import styles from "./dashboard.module.css";

export interface DashboardViewProps {
  safeToSpend: {
    amount: string;
    nextPaycheckDate: string | null;
    lineItems: { key: string; label: string; amount: string }[];
    warnings: string[];
    assumptions: string[];
  };
  budget: {
    discretionary: string;
    buckets: { id: string; name: string; type: string; remaining: string }[];
  } | null;
  goals: {
    id: string;
    name: string;
    current: string;
    target: string;
    progress: number;
    fundingLabel: string | null;
    trajectoryLabel: string | null;
  }[];
  /**
   * True until `profiles.onboarded_at` is stamped. Nothing else in the app
   * links back to /setup, so skipping first-run setup left no way to resume it.
   */
  setupIncomplete?: boolean;
}

export function DashboardView({
  safeToSpend,
  budget,
  goals,
  setupIncomplete = false,
}: DashboardViewProps) {
  const warningCount = safeToSpend.warnings.length;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="A projection of what your money can safely do before your next paycheck."
      />

      <div className={styles.grid}>
        {setupIncomplete ? (
          <Flash variant="warning" className={styles.span2}>
            <InfoIcon />
            <Text>
              Your financial setup isn&apos;t finished, so these projections are
              based on defaults.{" "}
              <Link as={NextLink} href="/setup">
                Finish setup
              </Link>
              .
            </Text>
          </Flash>
        ) : null}

        {/* Safe to spend — the one emphasized card on this screen. */}
        <Card
          as="section"
          variant="emphasis"
          padding="large"
          className={styles.span2}
          aria-labelledby="safe-to-spend-heading"
        >
          <div className={styles.hero}>
            <div>
              <h2 id="safe-to-spend-heading" className={styles.cardTitle}>
                Safe to spend
              </h2>
              <FinancialMetric className={styles.heroMetric}>
                {safeToSpend.amount}
              </FinancialMetric>
              <p className={styles.caption}>
                Safe to spend until your next paycheck on{" "}
                <span className={styles.nowrap}>
                  {safeToSpend.nextPaycheckDate ?? "not set"}
                </span>
              </p>
              <div className={styles.badges}>
                <StatusBadge status="info">Projection</StatusBadge>
                {warningCount > 0 ? (
                  <StatusBadge status="warning">
                    {warningCount} caution{warningCount === 1 ? "" : "s"}
                  </StatusBadge>
                ) : null}
              </div>
            </div>

            {safeToSpend.lineItems.length > 0 ? (
              <div className={styles.breakdown}>
                <Eyebrow as="h3">Breakdown</Eyebrow>
                <ul className={styles.rows}>
                  {safeToSpend.lineItems.map((item) => (
                    <li key={item.key} className={styles.row}>
                      <span className={styles.rowLabel}>{item.label}</span>
                      <span className={styles.num}>{item.amount}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          {warningCount > 0 ? (
            <Flash variant="warning" className={styles.warnings}>
              <div className={styles.warningBody}>
                <AlertIcon />
                <ul className={styles.bullets}>
                  {safeToSpend.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            </Flash>
          ) : null}

          {safeToSpend.assumptions.length > 0 ? (
            <details className={styles.assumptions}>
              <summary>
                <InfoIcon size={12} />
                <span>Assumptions</span>
              </summary>
              <ul className={styles.bullets}>
                {safeToSpend.assumptions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </Card>

        {/* Budget remaining — a different number than safe to spend. */}
        <Card as="section" aria-labelledby="budget-remaining-heading">
          <h2 id="budget-remaining-heading" className={styles.cardTitle}>
            Budget remaining
          </h2>

          {budget ? (
            <>
              <FinancialMetric size="medium" className={styles.cardMetric}>
                {budget.discretionary}
              </FinancialMetric>
              <p className={styles.caption}>
                Discretionary budget remaining &mdash; a different number than
                safe to spend.
              </p>
              {budget.buckets.length > 0 ? (
                <ul className={`${styles.rows} ${styles.rowsSpaced}`}>
                  {budget.buckets.map((b) => (
                    <li key={b.id} className={styles.row}>
                      <span className={styles.rowLabel}>
                        {b.name}{" "}
                        <span className={styles.rowMeta}>({b.type})</span>
                      </span>
                      <span className={styles.num}>{b.remaining} left</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : (
            <p className={styles.caption}>
              No monthly budget period configured for today.
            </p>
          )}
        </Card>

        {/* Active goals */}
        <Card as="section" aria-labelledby="active-goals-heading">
          <h2 id="active-goals-heading" className={styles.cardTitle}>
            Active goals
          </h2>

          {goals.length === 0 ? (
            <EmptyState
              icon={TelescopeIcon}
              description="No active goals yet. Committed goal contributions still reduce safe-to-spend when allocated."
            />
          ) : (
            <ul className={styles.goals}>
              {goals.map((goal) => (
                <li key={goal.id} className={styles.goal}>
                  <div className={styles.goalTop}>
                    <span className={styles.goalName}>{goal.name}</span>
                    <span className={styles.num}>
                      {goal.current} / {goal.target}
                    </span>
                  </div>
                  <ProgressBar
                    progress={goal.progress}
                    barSize="small"
                    aria-label={`${goal.name} progress`}
                  />
                  {goal.fundingLabel ? (
                    <span className={styles.goalNote}>{goal.fundingLabel}</span>
                  ) : null}
                  {goal.trajectoryLabel ? (
                    <span className={styles.goalNote}>
                      {goal.trajectoryLabel}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
