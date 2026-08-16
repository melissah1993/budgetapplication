"use client";

import {
  FormControl,
  TextInput,
  Select,
  SegmentedControl,
  IconButton,
  Button,
  Text,
  Label,
  ProgressBar,
} from "@primer/react";
import { TrashIcon, PlusIcon } from "@primer/octicons-react";
import {
  type Bucket,
  type Goal,
  type GoalType,
  type Priority,
  GOAL_TYPE_LABELS,
  GOAL_TYPE_ORDER,
  PURPOSE_LABELS,
  compatiblePurposeForGoal,
  formatUSD,
  goalTracksCurrentAmount,
} from "./setup-types";
import { forecastGoal } from "./forecast";
import { GOAL_TYPE_ICON } from "./goal-icons";
import styles from "./setup.module.css";

const PRIORITY_ORDER: Priority[] = ["high", "medium", "low"];

interface GoalCardProps {
  goal: Goal;
  /** Selected buckets whose purpose can fund this goal. */
  compatibleBuckets: Bucket[];
  /** The currently chosen funding bucket, if any. */
  fundingBucket: Bucket | null;
  onChange: (patch: Partial<Goal>) => void;
  onRemove: () => void;
  /** Create a compatible funding bucket and link it to this goal. */
  onCreateFundingBucket: () => void;
}

/**
 * Reusable goal editor card. A goal is funded by exactly one bucket — the
 * bucket is the source of the recurring monthly contribution, so the goal
 * never carries its own monthly amount. Once funded, a small forecast shows
 * projected completion / payoff and whether the allocation stays on trajectory.
 */
export function GoalCard({
  goal,
  compatibleBuckets,
  fundingBucket,
  onChange,
  onRemove,
  onCreateFundingBucket,
}: GoalCardProps) {
  const Icon = GOAL_TYPE_ICON[goal.type];
  const isDebt = goal.type === "debt_payoff";
  const tracksCurrent = goalTracksCurrentAmount(goal.type);
  const purposeLabel = PURPOSE_LABELS[compatiblePurposeForGoal(goal.type)];

  const nameInvalid = goal.name.trim().length === 0;
  const targetInvalid = !isDebt && goal.targetAmount <= 0;
  const currentOverTarget =
    tracksCurrent &&
    goal.targetAmount > 0 &&
    goal.currentAmount > goal.targetAmount;
  const fundInvalid = !goal.fundFromBucketId;

  const pct =
    tracksCurrent && goal.targetAmount > 0
      ? Math.min(
          100,
          Math.round((goal.currentAmount / goal.targetAmount) * 100),
        )
      : 0;

  const forecast = forecastGoal(goal, fundingBucket);

  const statusChip =
    forecast == null ? null : forecast.status === "off" ? (
      <Label variant="attention">Off trajectory</Label>
    ) : forecast.status === "on" ? (
      <Label variant="success">On trajectory</Label>
    ) : forecast.status === "reached" ? (
      <Label variant="success">Reached</Label>
    ) : (
      <Label variant="secondary">Needs funding</Label>
    );

  return (
    <div className={styles.goalCard}>
      <div className={styles.goalCardHead}>
        <span className={styles.goalTypeIcon}>
          <Icon size={18} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
            {GOAL_TYPE_LABELS[goal.type]}
          </Text>
        </div>
        <IconButton
          icon={TrashIcon}
          variant="invisible"
          size="small"
          aria-label={`Remove ${goal.name || "goal"}`}
          onClick={onRemove}
        />
      </div>

      <FormControl>
        <FormControl.Label>{isDebt ? "Debt name" : "Name"}</FormControl.Label>
        <TextInput
          block
          value={goal.name}
          placeholder={isDebt ? "e.g. AMEX" : "e.g. Emergency Fund"}
          validationStatus={nameInvalid ? "error" : undefined}
          onChange={(e) => onChange({ name: e.target.value })}
        />
        {nameInvalid ? (
          <FormControl.Validation variant="error">
            Give your goal a name
          </FormControl.Validation>
        ) : null}
      </FormControl>

      <div className={styles.goalFields}>
        <FormControl>
          <FormControl.Label>Goal type</FormControl.Label>
          <Select
            block
            value={goal.type}
            onChange={(e) => onChange({ type: e.target.value as GoalType })}
          >
            {GOAL_TYPE_ORDER.map((t) => (
              <Select.Option key={t} value={t}>
                {GOAL_TYPE_LABELS[t]}
              </Select.Option>
            ))}
          </Select>
        </FormControl>

        {isDebt ? (
          <FormControl>
            <FormControl.Label>Current balance</FormControl.Label>
            <TextInput
              block
              type="number"
              min={0}
              step={100}
              leadingVisual="$"
              value={goal.currentAmount}
              onChange={(e) =>
                onChange({ currentAmount: Math.max(0, Number(e.target.value)) })
              }
            />
            <FormControl.Caption>Target is a $0 balance</FormControl.Caption>
          </FormControl>
        ) : (
          <FormControl>
            <FormControl.Label>Target amount</FormControl.Label>
            <TextInput
              block
              type="number"
              min={0}
              step={100}
              leadingVisual="$"
              value={goal.targetAmount}
              validationStatus={targetInvalid ? "error" : undefined}
              onChange={(e) =>
                onChange({ targetAmount: Math.max(0, Number(e.target.value)) })
              }
            />
          </FormControl>
        )}

        {isDebt ? (
          <>
            <FormControl>
              <FormControl.Label>APR</FormControl.Label>
              <TextInput
                block
                type="number"
                min={0}
                step={0.1}
                trailingVisual="%"
                value={goal.apr}
                onChange={(e) =>
                  onChange({ apr: Math.max(0, Number(e.target.value)) })
                }
              />
              <FormControl.Caption>Editable if it changes</FormControl.Caption>
            </FormControl>
            <FormControl>
              <FormControl.Label>Minimum monthly payment</FormControl.Label>
              <TextInput
                block
                type="number"
                min={0}
                step={10}
                leadingVisual="$"
                value={goal.minimumPayment}
                onChange={(e) =>
                  onChange({
                    minimumPayment: Math.max(0, Number(e.target.value)),
                  })
                }
              />
            </FormControl>
          </>
        ) : (
          <FormControl>
            <FormControl.Label>Saved so far</FormControl.Label>
            <TextInput
              block
              type="number"
              min={0}
              step={100}
              leadingVisual="$"
              value={goal.currentAmount}
              validationStatus={currentOverTarget ? "error" : undefined}
              onChange={(e) =>
                onChange({ currentAmount: Math.max(0, Number(e.target.value)) })
              }
            />
          </FormControl>
        )}

        <FormControl>
          <FormControl.Label>Target date (optional)</FormControl.Label>
          <TextInput
            block
            type="date"
            value={goal.targetDate}
            onChange={(e) => onChange({ targetDate: e.target.value })}
          />
        </FormControl>
      </div>

      <FormControl required>
        <FormControl.Label>Fund from</FormControl.Label>
        {compatibleBuckets.length > 0 ? (
          <Select
            block
            value={goal.fundFromBucketId ?? ""}
            onChange={(e) =>
              onChange({ fundFromBucketId: e.target.value || null })
            }
          >
            <Select.Option value="">Select a bucket&hellip;</Select.Option>
            {compatibleBuckets.map((b) => (
              <Select.Option key={b.id} value={b.id}>
                {(b.name || "Untitled bucket") +
                  " — " +
                  formatUSD(b.monthlyTarget) +
                  "/mo"}
              </Select.Option>
            ))}
          </Select>
        ) : (
          <Button
            leadingVisual={PlusIcon}
            onClick={onCreateFundingBucket}
            block
          >
            Create a funding bucket
          </Button>
        )}
        {fundInvalid ? (
          <FormControl.Validation variant="error">
            Choose a {purposeLabel} bucket to fund this goal
          </FormControl.Validation>
        ) : (
          <FormControl.Caption>
            Funded by a {purposeLabel} bucket
          </FormControl.Caption>
        )}
      </FormControl>

      {compatibleBuckets.length > 0 ? (
        <Button
          variant="invisible"
          size="small"
          leadingVisual={PlusIcon}
          onClick={onCreateFundingBucket}
          style={{ alignSelf: "flex-start" }}
        >
          New funding bucket
        </Button>
      ) : null}

      <div className={styles.field}>
        <span className={styles.fieldLabel}>Priority</span>
        <SegmentedControl
          aria-label="Goal priority"
          size="small"
          onChange={(index) => onChange({ priority: PRIORITY_ORDER[index] })}
        >
          {PRIORITY_ORDER.map((p) => (
            <SegmentedControl.Button key={p} selected={goal.priority === p}>
              {p.charAt(0).toUpperCase() + p.slice(1)}
            </SegmentedControl.Button>
          ))}
        </SegmentedControl>
      </div>

      {tracksCurrent ? (
        <div className={styles.progressWrap}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: "0.75rem",
              color: "var(--fgColor-muted)",
            }}
          >
            <span>{formatUSD(goal.currentAmount)}</span>
            <span>{formatUSD(goal.targetAmount)}</span>
          </div>
          <ProgressBar
            progress={pct}
            barSize="small"
            aria-label="Goal progress"
          />
        </div>
      ) : (
        <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
          Balance to eliminate: {formatUSD(goal.currentAmount)}
        </Text>
      )}

      {forecast ? (
        <div className={styles.forecast} data-status={forecast.status}>
          <div className={styles.forecastHead}>
            <Text size="small" weight="semibold">
              Funded by {fundingBucket?.name || "bucket"} —{" "}
              {formatUSD(fundingBucket?.monthlyTarget ?? 0)}/mo
            </Text>
            {statusChip}
          </div>
          {isDebt &&
          forecast.interestThisMonth != null &&
          forecast.status !== "unknown" ? (
            <Text size="small" className={styles.forecastMeta}>
              Est. interest this month {formatUSD(forecast.interestThisMonth)}
              {forecast.totalInterest
                ? ` · ~${formatUSD(forecast.totalInterest)} remaining`
                : ""}
            </Text>
          ) : null}
          <Text size="small" className={styles.forecastDetail}>
            {forecast.detail}
          </Text>
        </div>
      ) : null}
    </div>
  );
}
