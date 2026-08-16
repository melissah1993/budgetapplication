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
  AlertIcon,
} from "@primer/octicons-react";
import {
  type Bucket,
  type BucketPurpose,
  type Goal,
  PURPOSE_LABELS,
  PURPOSE_ORDER,
  SPENDING_TYPE_LABELS,
  PRIORITY_LABELS,
  PRIORITY_VARIANT,
  formatUSD,
  formatTargetDate,
  goalTracksCurrentAmount,
  sumByPurpose,
} from "./setup-types";
import { forecastGoal } from "./forecast";
import { GOAL_TYPE_ICON } from "./goal-icons";
import styles from "./setup.module.css";

const PURPOSE_SWATCH: Record<BucketPurpose, string> = {
  spending: "var(--bgColor-accent-emphasis)",
  savings: "var(--bgColor-success-emphasis)",
  debt: "var(--bgColor-danger-emphasis)",
};

interface ReviewStepProps {
  buckets: Bucket[];
  goals: Goal[];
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
  onEditBuckets,
  onEditGoals,
  onBack,
  onLaunch,
  launching,
  error,
}: ReviewStepProps) {
  const selected = useMemo(() => buckets.filter((b) => b.selected), [buckets]);
  const totals = useMemo(() => sumByPurpose(selected), [selected]);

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
            Here&apos;s your flight plan. Each goal is funded by a bucket &mdash;
            double-check the numbers and trajectories before launch.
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
              {PURPOSE_ORDER.map((p) => (
                <div key={p} className={styles.allocRow}>
                  <div className={styles.allocLeft}>
                    <span
                      className={styles.swatch}
                      style={{ background: PURPOSE_SWATCH[p] }}
                    />
                    <Text>{PURPOSE_LABELS[p]}</Text>
                  </div>
                  <Text className={styles.num} weight="semibold">
                    {formatUSD(totals[p])}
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
              {totals.spending > 0 ? (
                <Text
                  as="p"
                  size="small"
                  style={{
                    color: "var(--fgColor-muted)",
                    marginTop: "0.5rem",
                  }}
                >
                  {SPENDING_TYPE_LABELS.essential} {formatUSD(totals.essential)}
                  {" · "}
                  {SPENDING_TYPE_LABELS.discretionary}{" "}
                  {formatUSD(totals.discretionary)}
                </Text>
              ) : null}
              <div
                className={styles.allocRow}
                style={{
                  marginTop: "0.5rem",
                  borderTop: "1px solid var(--borderColor-default)",
                }}
              >
                <Text weight="semibold">Total monthly allocation</Text>
                <Text className={styles.num} weight="semibold">
                  {formatUSD(totals.total)}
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
              const isDebt = goal.type === "debt_payoff";
              const fundingBucket =
                selected.find((b) => b.id === goal.fundFromBucketId) ?? null;
              const forecast = forecastGoal(goal, fundingBucket);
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
                      {formatUSD(goal.currentAmount)} remaining
                      {goal.apr > 0 ? ` · APR ${goal.apr}%` : ""}
                    </Text>
                  )}

                  {fundingBucket ? (
                    <Text
                      size="small"
                      style={{ color: "var(--fgColor-muted)" }}
                    >
                      Funded by {fundingBucket.name} —{" "}
                      {formatUSD(fundingBucket.monthlyTarget)}/mo
                    </Text>
                  ) : (
                    <Text
                      size="small"
                      style={{
                        color: "var(--fgColor-attention, var(--fgColor-muted))",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.25rem",
                      }}
                    >
                      <AlertIcon size={12} /> No funding bucket selected
                    </Text>
                  )}

                  {forecast &&
                  (forecast.status === "on" ||
                    forecast.status === "off" ||
                    forecast.status === "unknown") ? (
                    <div
                      className={styles.reviewForecast}
                      data-status={forecast.status}
                    >
                      <Text size="small" className={styles.forecastDetail}>
                        {forecast.detail}
                      </Text>
                      {forecast.status === "off" ? (
                        <Label variant="attention">Off trajectory</Label>
                      ) : forecast.status === "on" ? (
                        <Label variant="success">On trajectory</Label>
                      ) : null}
                    </div>
                  ) : null}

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
                      <CalendarIcon size={12} /> Target:{" "}
                      {formatTargetDate(goal.targetDate)}
                    </Text>
                  ) : null}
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
