"use client";

import NextLink from "next/link";
import { Text, Flash, Link } from "@primer/react";
import {
  AlertIcon,
  GoalIcon,
  InfoIcon,
  CreditCardIcon,
} from "@primer/octicons-react";
import { BudgetComparisonChart } from "@/components/charts/budget-comparison-chart";
import { GoalProgressVisualization } from "@/components/charts/goal-progress";
import { IncomeExpenseChart } from "@/components/charts/income-expense-chart";
import { SpendingDonutChart } from "@/components/charts/spending-donut-chart";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Eyebrow } from "@/components/ui/eyebrow";
import { FinancialMetric } from "@/components/ui/financial-metric";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import type {
  BudgetView,
  CashPositionView,
  DashboardViewModel,
  FlowSeriesView,
  MonthMetricView,
  SafeToSpendView,
  SpendingBreakdownView,
  UpcomingBillsView,
} from "@/features/dashboard";
import styles from "./dashboard.module.css";

const TRUNCATION_NOTE =
  "This month has more transactions than this view loads, so the total can be short.";

export type DashboardViewProps = DashboardViewModel;

function SafeToSpendCard({ safeToSpend }: { safeToSpend: SafeToSpendView }) {
  if (safeToSpend.status === "withheld") {
    return (
      <Card
        as="section"
        variant="emphasis"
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
          until the projection has been checked against the Safe to Spend rules.
        </p>
      </Card>
    );
  }

  if (safeToSpend.status === "unavailable") {
    return (
      <Card
        as="section"
        variant="emphasis"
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
      className={styles.spanAll}
      aria-labelledby="safe-to-spend-heading"
    >
      <div className={styles.hero}>
        <div>
          <h2 id="safe-to-spend-heading" className={styles.cardTitle}>
            Safe to spend
          </h2>
          <FinancialMetric size="medium" className={styles.heroMetric}>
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
              {safeToSpend.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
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
            {safeToSpend.assumptions.map((assumption) => (
              <li key={assumption}>{assumption}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </Card>
  );
}

function CashCard({ cash }: { cash: CashPositionView }) {
  return (
    <Card as="section" aria-labelledby="cash-heading">
      <h2 id="cash-heading" className={styles.cardTitle}>
        Total cash
      </h2>
      {cash.status === "available" ? (
        <>
          <p className={styles.classification}>{cash.timingLabel}</p>
          <FinancialMetric size="small">{cash.total}</FinancialMetric>
          <p className={styles.caption}>{cash.caption}</p>
          {cash.periodNote ? (
            <p className={styles.caption}>{cash.periodNote}</p>
          ) : null}
        </>
      ) : (
        <>
          <p className={styles.unavailable}>{cash.message}</p>
          <p className={styles.caption}>
            No open checking or cash account is on file.
          </p>
        </>
      )}
      {cash.protectedSavings ? (
        <p className={styles.caption}>{cash.protectedSavings}</p>
      ) : null}
    </Card>
  );
}

function ActivityCard({
  id,
  title,
  metric,
}: {
  id: string;
  title: string;
  metric: MonthMetricView;
}) {
  return (
    <Card as="section" aria-labelledby={id}>
      <h2 id={id} className={styles.cardTitle}>
        {title}
      </h2>
      {metric.status === "actual" ? (
        <>
          <p className={styles.classification}>Actual</p>
          <FinancialMetric size="small">{metric.amount}</FinancialMetric>
          {metric.comparison ? (
            <p className={styles.caption}>{metric.comparison}</p>
          ) : null}
          {metric.truncated ? (
            <p className={styles.caption}>{TRUNCATION_NOTE}</p>
          ) : null}
        </>
      ) : (
        <p className={styles.unavailable}>{metric.message}</p>
      )}
      {metric.status === "unavailable" && metric.truncated ? (
        <p className={styles.caption}>{TRUNCATION_NOTE}</p>
      ) : null}
    </Card>
  );
}

function SpendingCard({ spending }: { spending: SpendingBreakdownView }) {
  return (
    <Card as="section" aria-labelledby="spending-breakdown-heading">
      <h2 id="spending-breakdown-heading" className={styles.cardTitle}>
        Spending by category
      </h2>
      <p className={styles.caption}>
        Recorded purchases, fees, and categorized withdrawals, after refunds.
        Transfers and card payments are excluded.
      </p>
      {spending.status === "empty" ? (
        <p className={styles.unavailable}>{spending.message}</p>
      ) : (
        <>
          <FinancialMetric size="small">{spending.total}</FinancialMetric>
          <p className={styles.classification}>Actual</p>
          {spending.truncated ? (
            <p className={styles.caption}>{TRUNCATION_NOTE}</p>
          ) : null}
          {spending.note ? (
            <p className={styles.caption}>{spending.note}</p>
          ) : null}
          <SpendingDonutChart
            slices={spending.slices}
            summary={`Spending by category, ${spending.total} actual.`}
          />
        </>
      )}
    </Card>
  );
}

function FlowCard({ flow }: { flow: FlowSeriesView }) {
  return (
    <Card as="section" aria-labelledby="income-expense-heading">
      <h2 id="income-expense-heading" className={styles.cardTitle}>
        Income and expenses
      </h2>
      <p className={styles.caption}>
        Actual income and spending. A month is omitted until it has recorded
        activity, and scheduled pay is not shown as income.
      </p>
      {flow.status === "empty" ? (
        <p className={styles.unavailable}>{flow.message}</p>
      ) : (
        <>
          {flow.truncated ? (
            <p className={styles.caption}>{TRUNCATION_NOTE}</p>
          ) : null}
          <IncomeExpenseChart months={flow.months} summary={flow.summary} />
        </>
      )}
    </Card>
  );
}

function PlannedAllocationCard({
  budget,
  planMonthNote,
}: {
  budget: BudgetView;
  planMonthNote: string | null;
}) {
  return (
    <Card as="section" aria-labelledby="planned-allocation-heading">
      <div className={styles.sectionHead}>
        <h2 id="planned-allocation-heading" className={styles.cardTitle}>
          Monthly planned allocation
        </h2>
        <Link as={NextLink} href="/budgets">
          View budgets
        </Link>
      </div>

      {planMonthNote ? <p className={styles.caption}>{planMonthNote}</p> : null}

      {budget.status === "setup_incomplete" ? (
        <p className={styles.caption}>
          Finish setup to create your monthly plan.
        </p>
      ) : budget.status === "no_buckets" ? (
        <p className={styles.caption}>Your plan has no active buckets.</p>
      ) : (
        <>
          <FinancialMetric size="small" className={styles.cardMetric}>
            {budget.totalPlanned}
          </FinancialMetric>
          <p className={styles.caption}>
            {budget.discretionaryOver ? (
              <>
                Planned across your buckets this month. Discretionary budget:{" "}
                {budget.discretionaryOver} — a different number than safe to
                spend.
              </>
            ) : budget.discretionaryRemaining === null ? (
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
          {budget.status === "tracking" ? (
            <BudgetComparisonChart rows={budget.buckets} />
          ) : (
            <ul className={`${styles.rows} ${styles.rowsSpaced}`}>
              {budget.buckets.map((bucket) => (
                <li key={bucket.id} className={styles.row}>
                  <span className={styles.rowLabel}>
                    {bucket.name}{" "}
                    <span className={styles.rowMeta}>({bucket.typeLabel})</span>
                  </span>
                  <span className={styles.num}>{bucket.planned} planned</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Card>
  );
}

function BillsCard({ bills }: { bills: UpcomingBillsView }) {
  return (
    <Card as="section" aria-labelledby="upcoming-bills-heading">
      <div className={styles.sectionHead}>
        <h2 id="upcoming-bills-heading" className={styles.cardTitle}>
          Upcoming bills
        </h2>
        <Link as={NextLink} href="/bills">
          View bills
        </Link>
      </div>
      <p className={styles.caption}>
        Scheduled from your bill list. These amounts are not spending already
        recorded.
      </p>
      {bills.status === "empty" ? (
        <EmptyState
          icon={CreditCardIcon}
          description={bills.message}
          action={
            <Link as={NextLink} href="/bills">
              Go to bills
            </Link>
          }
        />
      ) : (
        <ul className={styles.rows}>
          {bills.items.map((bill) => (
            <li key={bill.id} className={styles.bill}>
              <div className={styles.billTop}>
                <span className={styles.billName}>{bill.name}</span>
                <span className={styles.num}>
                  {bill.amount}
                  {bill.estimateLabel ? ` ${bill.estimateLabel}` : ""}
                </span>
              </div>
              <span className={styles.billNote}>{bill.dueLabel}</span>
              <span className={styles.billNote}>{bill.accountLabel}</span>
              <span className={styles.billNote}>{bill.statusLabel}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function DashboardView({
  safeToSpend,
  budget,
  goals,
  setupIncomplete,
  period,
  canImport,
  cash,
  income,
  spending,
  exclusionNote,
  spendingBreakdown,
  flow,
  planMonthNote,
  bills,
}: DashboardViewProps) {
  const safeToSpendSpans = safeToSpend.status === "available";

  return (
    <>
      <PageHeader
        title="Overview"
        description="Your financial picture, all in one place."
        actions={
          <div className={styles.actions}>
            {canImport ? (
              <Link as={NextLink} href="/imports">
                Import
              </Link>
            ) : null}
            <NextLink href="/transactions" className={styles.action}>
              Transactions
            </NextLink>
          </div>
        }
      />

      <div className={styles.toolbar}>
        <nav className={styles.monthNav} aria-label="Reporting month">
          {period.previousHref ? (
            <Link as={NextLink} href={period.previousHref}>
              Previous month
            </Link>
          ) : null}
          <span className={styles.monthLabel}>{period.label}</span>
          {period.nextHref ? (
            <Link as={NextLink} href={period.nextHref}>
              Next month
            </Link>
          ) : null}
        </nav>
      </div>

      {setupIncomplete ? (
        <Flash variant="warning" className={styles.banner}>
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

      <div className={styles.metrics}>
        {safeToSpendSpans ? null : (
          <SafeToSpendCard safeToSpend={safeToSpend} />
        )}
        <CashCard cash={cash} />
        <ActivityCard
          id="monthly-income-heading"
          title="Monthly income"
          metric={income}
        />
        <ActivityCard
          id="monthly-spending-heading"
          title="Monthly spending"
          metric={spending}
        />
      </div>

      <div className={styles.grid}>
        {safeToSpendSpans ? (
          <SafeToSpendCard safeToSpend={safeToSpend} />
        ) : null}

        {exclusionNote ? (
          <p className={`${styles.caption} ${styles.spanAll}`}>
            {exclusionNote}
          </p>
        ) : null}

        <SpendingCard spending={spendingBreakdown} />
        <FlowCard flow={flow} />
        <PlannedAllocationCard budget={budget} planMonthNote={planMonthNote} />
        <BillsCard bills={bills} />

        <Card as="section" aria-labelledby="active-goals-heading">
          <div className={styles.sectionHead}>
            <h2 id="active-goals-heading" className={styles.cardTitle}>
              Active goals
            </h2>
            <Link as={NextLink} href="/goals">
              View goals
            </Link>
          </div>

          {goals.length === 0 ? (
            <EmptyState
              icon={GoalIcon}
              description="No active goals yet. Committed goal contributions still reduce safe-to-spend when allocated."
            />
          ) : (
            <ul className={styles.goals}>
              {goals.map((goal) => (
                <li key={goal.id} className={styles.goal}>
                  <div className={styles.goalTop}>
                    <span className={styles.goalName}>{goal.name}</span>
                    {goal.trackLabel ? (
                      <StatusBadge
                        status={
                          goal.trackLabel === "Off track"
                            ? "warning"
                            : "success"
                        }
                      >
                        {goal.trackLabel}
                      </StatusBadge>
                    ) : null}
                  </div>
                  <GoalProgressVisualization
                    name={goal.name}
                    progress={goal.progress}
                    amountLabel={goal.amountLabel}
                  />
                  <span className={styles.goalNote}>{goal.fundingLabel}</span>
                  {goal.monthlyFunding ? (
                    <span className={styles.goalNote}>
                      {goal.monthlyFunding}
                    </span>
                  ) : null}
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
