"use client";

import { useMemo } from "react";
import {
  Button,
  Heading,
  Text,
  Label,
  Link,
  ProgressBar,
  Flash,
} from "@primer/react";
import {
  MeterIcon,
  GoalIcon,
  PencilIcon,
  CheckIcon,
  ArrowLeftIcon,
  CalendarIcon,
} from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { projectNonDebtGoalTrajectory } from "@/domain/goals/goal-trajectory";
import { formatGoalTrajectory } from "@/features/goals/trajectory-display";
import { dollarsToCents } from "@/lib/money/serialize";
import {
  type Bucket,
  type BucketType,
  type Goal,
  BUCKET_TYPE_LABELS,
  BUCKET_TYPE_ORDER,
  PRIORITY_LABELS,
  PRIORITY_VARIANT,
  formatUSD,
  formatTargetDate,
  goalTracksCurrentAmount,
  isDebtWizardGoal,
} from "./setup-types";
import { GOAL_TYPE_ICON } from "./goal-icons";
import { ImportedTransactions } from "./import/imported-transactions";
import type { ImportSummary } from "@/features/onboarding";
import styles from "./setup.module.css";

const TYPE_SWATCH: Record<BucketType, string> = {
  essential: "var(--bgColor-accent-emphasis)",
  discretionary: "var(--fgColor-muted)",
  savings: "var(--bgColor-success-emphasis)",
  debt: "var(--bgColor-danger-emphasis)",
};

function GoalFundingNote({
  goal,
  selectedBuckets,
  asOfDate,
}: {
  goal: Goal;
  selectedBuckets: Bucket[];
  asOfDate: string;
}) {
  const fundingBucket = selectedBuckets.find(
    (bucket) => bucket.id === goal.fundingBucketId,
  );
  if (!fundingBucket) return null;

  const trajectoryLabel = isDebtWizardGoal(goal.type)
    ? null
    : formatGoalTrajectory(
        projectNonDebtGoalTrajectory({
          targetCents: dollarsToCents(goal.targetAmount),
          currentCents: dollarsToCents(goal.currentAmount),
          recurringCommittedCents: dollarsToCents(fundingBucket.monthlyTarget),
          asOfDate,
          targetDate: goal.targetDate || null,
        }),
      );

  return (
    <>
      <span className={styles.reviewGoalNote}>
        Funded by {fundingBucket.name || "Untitled bucket"}
      </span>
      {trajectoryLabel ? (
        <span className={styles.reviewGoalNote}>{trajectoryLabel}</span>
      ) : null}
    </>
  );
}

interface ReviewStepProps {
  buckets: Bucket[];
  goals: Goal[];
  /**
   * Server-derived YYYY-MM-DD. Taken as a prop rather than read from the
   * browser clock so this preview and the dashboard agree on "today" across
   * timezones and UTC day boundaries.
   */
  asOfDate: string;
  onEditBuckets: () => void;
  onEditGoals: () => void;
  onBack: () => void;
  onLaunch: () => void;
  launching: boolean;
  error?: string | null;
  /** Defaults to the manual path's "Step 4 of 4". */
  eyebrow?: string;
  /**
   * Statement-first onboarding: what will be saved from the import, and
   * D1's choice to keep the transactions or use them for setup only.
   */
  statementImport?: {
    summary: ImportSummary;
    keep: boolean;
    onKeepChange: (keep: boolean) => void;
  } | null;
  /** The plan came from statements that a reload has since cleared. */
  statementsCleared?: boolean;
}

export function ReviewStep({
  buckets,
  goals,
  asOfDate,
  onEditBuckets,
  onEditGoals,
  onBack,
  onLaunch,
  launching,
  error,
  eyebrow = "Step 4 of 4",
  statementImport = null,
  statementsCleared = false,
}: ReviewStepProps) {
  const selected = useMemo(() => buckets.filter((b) => b.selected), [buckets]);

  const totalsByType = useMemo(() => {
    const totals: Record<BucketType, number> = {
      essential: 0,
      discretionary: 0,
      savings: 0,
      debt: 0,
    };
    for (const b of selected) totals[b.type] += b.monthlyTarget || 0;
    return totals;
  }, [selected]);

  const monthlyTotal = useMemo(
    () => selected.reduce((sum, b) => sum + (b.monthlyTarget || 0), 0),
    [selected],
  );

  return (
    <div className={styles.stepEnter}>
      <div className={styles.stepHead}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <Heading as="h1" className={styles.stepTitle}>
          Review your financial plan
        </Heading>
        <Text as="p" className={styles.stepLede}>
          Double-check the numbers &mdash; you can go back and adjust anything
          before saving.
        </Text>
      </div>

      <div className={styles.reviewGrid}>
        {/* Spending plan */}
        <Card as="section">
          <div className={styles.reviewCardHead}>
            <div className={styles.inline}>
              <MeterIcon size={16} />
              <Heading as="h2" variant="small">
                Spending plan
              </Heading>
            </div>
            <Link
              as="button"
              onClick={onEditBuckets}
              muted
              className={styles.editLink}
            >
              <PencilIcon size={14} /> Edit
            </Link>
          </div>

          {selected.length === 0 ? (
            <Text className={styles.muted}>
              No buckets selected. You can add them later from the Budgets
              screen.
            </Text>
          ) : (
            <>
              {BUCKET_TYPE_ORDER.map((t) => (
                <div key={t} className={styles.allocRow}>
                  <div className={styles.allocLeft}>
                    <span
                      className={styles.swatch}
                      style={{ background: TYPE_SWATCH[t] }}
                    />
                    <Text>{BUCKET_TYPE_LABELS[t]}</Text>
                  </div>
                  <Text className={styles.num} weight="semibold">
                    {formatUSD(totalsByType[t])}
                    <Text as="span" size="small" className={styles.muted}>
                      {" "}
                      /mo
                    </Text>
                  </Text>
                </div>
              ))}
              <div className={`${styles.allocRow} ${styles.allocTotal}`}>
                <Text weight="semibold">Total monthly</Text>
                <Text className={styles.num} weight="semibold">
                  {formatUSD(monthlyTotal)}
                </Text>
              </div>
              <p className={styles.reviewNote}>
                {selected.length} active bucket
                {selected.length === 1 ? "" : "s"}
              </p>
            </>
          )}
        </Card>

        {/* Goals */}
        <Card as="section">
          <div className={styles.reviewCardHead}>
            <div className={styles.inline}>
              <GoalIcon size={16} />
              <Heading as="h2" variant="small">
                Goals
              </Heading>
            </div>
            <Link
              as="button"
              onClick={onEditGoals}
              muted
              className={styles.editLink}
            >
              <PencilIcon size={14} /> Edit
            </Link>
          </div>

          {goals.length === 0 ? (
            <Text className={styles.muted}>
              No goals yet. You can add them later from the Goals screen.
            </Text>
          ) : (
            goals.map((goal) => {
              const Icon = GOAL_TYPE_ICON[goal.type];
              const tracks = goalTracksCurrentAmount(goal.type);
              const pct =
                tracks && goal.targetAmount > 0
                  ? Math.min(
                      100,
                      Math.round(
                        (goal.currentAmount / goal.targetAmount) * 100,
                      ),
                    )
                  : 0;
              return (
                <div key={goal.id} className={styles.reviewGoal}>
                  <div className={styles.reviewGoalTop}>
                    <div className={styles.inline}>
                      <Icon size={16} />
                      <Text weight="semibold">
                        {goal.name || "Untitled goal"}
                      </Text>
                    </div>
                    <Label variant={PRIORITY_VARIANT[goal.priority]}>
                      {PRIORITY_LABELS[goal.priority]} Priority
                    </Label>
                  </div>

                  {tracks ? (
                    <>
                      <span
                        className={`${styles.reviewGoalNote} ${styles.num}`}
                      >
                        {formatUSD(goal.currentAmount)} /{" "}
                        {formatUSD(goal.targetAmount)}
                      </span>
                      <ProgressBar
                        progress={pct}
                        barSize="small"
                        aria-label={`${goal.name} progress`}
                      />
                    </>
                  ) : (
                    <span className={styles.reviewGoalNote}>
                      Pay down {formatUSD(goal.currentAmount)} to a $0 balance
                    </span>
                  )}

                  {goal.targetDate ? (
                    <span className={styles.reviewGoalNote}>
                      <CalendarIcon size={12} />{" "}
                      {formatTargetDate(goal.targetDate)}
                    </span>
                  ) : null}

                  <GoalFundingNote
                    goal={goal}
                    selectedBuckets={selected}
                    asOfDate={asOfDate}
                  />
                </div>
              );
            })
          )}
        </Card>
      </div>

      {statementImport ? (
        <ImportedTransactions {...statementImport} disabled={launching} />
      ) : null}
      {statementsCleared && !statementImport ? (
        <Flash variant="warning" className={styles.reviewError}>
          The statements were cleared when this page reloaded, so only the plan
          will be saved. To keep the transactions too, choose Import statements
          again.
        </Flash>
      ) : null}

      {error ? (
        <Flash variant="danger" className={styles.reviewError}>
          {error}
        </Flash>
      ) : null}

      <div className={styles.summaryBar}>
        <div className={styles.summaryStats}>
          <div className={styles.summaryStat}>
            <span className={styles.summaryLabel}>Ready to save</span>
            <span className={styles.summaryValue}>
              {selected.length} buckets &middot; {goals.length} goals
            </span>
          </div>
        </div>
        <div className={styles.navButtons}>
          <Button
            variant="invisible"
            leadingVisual={ArrowLeftIcon}
            onClick={onBack}
            disabled={launching}
          >
            Back
          </Button>
          <Button
            variant="primary"
            size="large"
            leadingVisual={CheckIcon}
            onClick={onLaunch}
            loading={launching}
          >
            Save plan
          </Button>
        </div>
      </div>
    </div>
  );
}
