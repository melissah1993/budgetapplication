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
  RocketIcon,
  ArrowLeftIcon,
  CalendarIcon,
} from "@primer/octicons-react";
import { projectNonDebtGoalTrajectory } from "@/domain/goals/goal-trajectory";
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

  const isDebt = isDebtWizardGoal(goal.type);
  const trajectory = isDebt
    ? null
    : projectNonDebtGoalTrajectory({
        targetCents: dollarsToCents(goal.targetAmount),
        currentCents: dollarsToCents(goal.currentAmount),
        recurringCommittedCents: dollarsToCents(fundingBucket.monthlyTarget),
        asOfDate,
        targetDate: goal.targetDate || null,
      });
  const statusLabel =
    trajectory?.status === "funded"
      ? "Funded"
      : trajectory?.status === "on_track"
        ? "On track"
        : trajectory?.status === "off_track"
          ? "Off track"
          : null;

  return (
    <>
      <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
        Funded by {fundingBucket.name || "Untitled bucket"}
      </Text>
      {trajectory?.projectedCompletionDate ? (
        <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
          Projected {formatTargetDate(trajectory.projectedCompletionDate)}
          {statusLabel ? ` · ${statusLabel}` : ""}
        </Text>
      ) : statusLabel && !isDebt ? (
        <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
          {statusLabel} · projection
        </Text>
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
    <div className={`${styles.panel} ${styles.stepEnter}`}>
      <div className={styles.stepHead}>
        <span className={styles.stepHeadIcon}>
          <RocketIcon size={22} />
        </span>
        <div>
          <Text size="small" weight="semibold" className={styles.eyebrow}>
            Step 4 of 4
          </Text>
          <Heading as="h1" variant="medium">
            Review your financial plan
          </Heading>
          <Text
            as="p"
            style={{ color: "var(--fgColor-muted)", marginTop: "0.25rem" }}
          >
            Here&apos;s your flight plan. Double-check the numbers &mdash; you
            can jump back to adjust anything before launch.
          </Text>
        </div>
      </div>

      <div className={styles.reviewGrid}>
        {/* Spending plan */}
        <section className={styles.reviewCard}>
          <div className={styles.reviewCardHead}>
            <div
              style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}
            >
              <MeterIcon size={18} />
              <Heading as="h2" variant="small">
                Spending plan
              </Heading>
            </div>
            <Link
              as="button"
              onClick={onEditBuckets}
              muted
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.25rem",
              }}
            >
              <PencilIcon size={14} /> Edit
            </Link>
          </div>

          {selected.length === 0 ? (
            <Text style={{ color: "var(--fgColor-muted)" }}>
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
                    <Text
                      as="span"
                      size="small"
                      style={{ color: "var(--fgColor-muted)" }}
                    >
                      {" "}
                      /mo
                    </Text>
                  </Text>
                </div>
              ))}
              <div
                className={styles.allocRow}
                style={{
                  marginTop: "0.5rem",
                  borderTop: "1px solid var(--borderColor-default)",
                }}
              >
                <Text weight="semibold">Total monthly</Text>
                <Text className={styles.num} weight="semibold">
                  {formatUSD(monthlyTotal)}
                </Text>
              </div>
              <Text
                as="p"
                size="small"
                style={{ color: "var(--fgColor-muted)", marginTop: "0.75rem" }}
              >
                {selected.length} active bucket
                {selected.length === 1 ? "" : "s"}
              </Text>
            </>
          )}
        </section>

        {/* Goals */}
        <section className={styles.reviewCard}>
          <div className={styles.reviewCardHead}>
            <div
              style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}
            >
              <GoalIcon size={18} />
              <Heading as="h2" variant="small">
                Goals
              </Heading>
            </div>
            <Link
              as="button"
              onClick={onEditGoals}
              muted
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.25rem",
              }}
            >
              <PencilIcon size={14} /> Edit
            </Link>
          </div>

          {goals.length === 0 ? (
            <Text style={{ color: "var(--fgColor-muted)" }}>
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
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.5rem",
                        minWidth: 0,
                      }}
                    >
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
                      <Text
                        size="small"
                        style={{ color: "var(--fgColor-muted)" }}
                      >
                        {formatUSD(goal.currentAmount)} /{" "}
                        {formatUSD(goal.targetAmount)}
                      </Text>
                      <ProgressBar
                        progress={pct}
                        barSize="small"
                        aria-label={`${goal.name} progress`}
                      />
                    </>
                  ) : (
                    <Text
                      size="small"
                      style={{ color: "var(--fgColor-muted)" }}
                    >
                      Pay down {formatUSD(goal.currentAmount)} to a $0 balance
                    </Text>
                  )}

                  {goal.targetDate ? (
                    <Text
                      size="small"
                      style={{
                        color: "var(--fgColor-muted)",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.25rem",
                      }}
                    >
                      <CalendarIcon size={12} />{" "}
                      {formatTargetDate(goal.targetDate)}
                    </Text>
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
        </section>
      </div>

      {error ? (
        <Flash variant="danger" style={{ marginTop: "1.25rem" }}>
          {error}
        </Flash>
      ) : null}

      <div className={styles.summaryBar}>
        <div className={styles.summaryStats}>
          <div className={styles.summaryStat}>
            <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
              Ready for launch
            </Text>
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
            leadingVisual={RocketIcon}
            onClick={onLaunch}
            loading={launching}
          >
            Launch Mission Control
          </Button>
        </div>
      </div>
    </div>
  );
}
