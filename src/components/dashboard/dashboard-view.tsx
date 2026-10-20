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
import type {
  BudgetView,
  DashboardViewModel,
  SafeToSpendView,
} from "@/features/dashboard";
import styles from "./dashboard.module.css";

export type DashboardViewProps = DashboardViewModel;

function SafeToSpendCard({ safeToSpend }: { safeToSpend: SafeToSpendView }) {
  if (safeToSpend.status === "withheld") {
    return (
      <Card
        as="section"
        variant="emphasis"
        padding="large"
        className={styles.span2}
        aria-labelledby="safe-to-spend-heading"
      >
        <h2 id="safe-to-spend-heading" className={styles.cardTitle}>
          Safe to spend
        </h2>
        <div className={styles.badges}>
          <StatusBadge status="info">Inputs on file</StatusBadge>
        </div>
        <p className={styles.caption}>
          Your accounts, next payday, and bills are on file. No amount is shown
          yet: it also needs paychecks marked as received and bills assigned to
          the paychecks that cover them, and until then it could overstate what
          is available.
        </p>
      </Card>
    );
  }

  if (safeToSpend.status === "unavailable") {
    return (
      <Card
        as="section"
        variant="emphasis"
        padding="large"
        className={styles.span2}
        aria-labelledby="safe-to-spend-heading"
      >
        <h2 id="safe-to-spend-heading" className={styles.cardTitle}>
          Safe to spend
        </h2>
        <div className={styles.badges}>
          <StatusBadge status="neutral">Not enough data yet</StatusBadge>
        </div>
        <p className={styles.caption}>
          Safe to spend is calculated from real balances, income, and
          obligations. No amount is shown until these are on file, because an
          estimate without them could overstate what is available.
        </p>
        <div className={styles.needed}>
          <Eyebrow as="h3">Still needed</Eyebrow>
          <ul className={styles.bullets}>
            {safeToSpend.missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </Card>
    );
  }

  const warningCount = safeToSpend.warnings.length;

  return (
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
              {safeToSpend.nextPaycheckDate}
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
  );
}

/** The monthly plan — a different number than safe to spend. */
function PlannedAllocationCard({ budget }: { budget: BudgetView }) {
  return (
    <Card as="section" aria-labelledby="planned-allocation-heading">
      <h2 id="planned-allocation-heading" className={styles.cardTitle}>
        Monthly planned allocation
      </h2>

      {budget.status === "setup_incomplete" ? (
        <p className={styles.caption}>
          Finish setup to create your monthly plan.
        </p>
      ) : budget.status === "no_buckets" ? (
        <p className={styles.caption}>Your plan has no active buckets.</p>
      ) : (
        <>
          <FinancialMetric size="medium" className={styles.cardMetric}>
            {budget.totalPlanned}
          </FinancialMetric>
          <p className={styles.caption}>
            {budget.discretionaryRemaining === null ? (
              <>
                Planned across your buckets this month. This is your plan, not
                what you have spent. Spending data starts after your first
                import.
              </>
            ) : (
              <>
                Planned across your buckets this month. Discretionary budget
                remaining: {budget.discretionaryRemaining} &mdash; a different
                number than safe to spend.
              </>
            )}
          </p>
          <ul className={`${styles.rows} ${styles.rowsSpaced}`}>
            {budget.buckets.map((b) => (
              <li key={b.id} className={styles.row}>
                <span className={styles.rowLabel}>
                  {b.name}{" "}
                  <span className={styles.rowMeta}>({b.typeLabel})</span>
                </span>
                <span className={styles.num}>
                  {b.planned} planned
                  {b.remaining === null ? null : <> · {b.remaining} left</>}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

export function DashboardView({
  safeToSpend,
  budget,
  goals,
  setupIncomplete,
}: DashboardViewProps) {
  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Your monthly plan, your goals, and what is safe to spend."
      />

      <div className={styles.grid}>
        {setupIncomplete ? (
          <Flash variant="warning" className={styles.span2}>
            <InfoIcon />
            <Text>
              Your financial setup isn&apos;t finished, so there is no plan to
              show yet.{" "}
              <Link as={NextLink} href="/setup">
                Finish setup
              </Link>
              .
            </Text>
          </Flash>
        ) : null}

        {/* Safe to spend — the one emphasized card on this screen. */}
        <SafeToSpendCard safeToSpend={safeToSpend} />

        <PlannedAllocationCard budget={budget} />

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
                    <span className={styles.num}>{goal.amountLabel}</span>
                  </div>
                  {goal.progress === null ? null : (
                    <ProgressBar
                      progress={goal.progress}
                      barSize="small"
                      aria-label={`${goal.name} progress`}
                    />
                  )}
                  <span className={styles.goalNote}>{goal.fundingLabel}</span>
                  {goal.forecastLabel ? (
                    <span className={styles.goalNote}>
                      {goal.forecastLabel}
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
