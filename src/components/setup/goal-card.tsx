"use client";

import {
  FormControl,
  TextInput,
  Select,
  SegmentedControl,
  IconButton,
  Text,
  ProgressBar,
} from "@primer/react";
import { TrashIcon } from "@primer/octicons-react";
import {
  type Bucket,
  type Goal,
  type GoalType,
  type Priority,
  GOAL_TYPE_LABELS,
  GOAL_TYPE_ORDER,
  compatibleFundingBuckets,
  formatUSD,
  goalTracksCurrentAmount,
  isDebtWizardGoal,
} from "./setup-types";
import { GOAL_TYPE_ICON } from "./goal-icons";
import styles from "./setup.module.css";

const PRIORITY_ORDER: Priority[] = ["high", "medium", "low"];

interface GoalCardProps {
  goal: Goal;
  buckets: Bucket[];
  claimedBucketIds: string[];
  onChange: (patch: Partial<Goal>) => void;
  onRemove: () => void;
}

/**
 * Reusable goal editor card. Likely to become a shared Mission Control
 * component (reused on the Goals management screen).
 */
export function GoalCard({
  goal,
  buckets,
  claimedBucketIds,
  onChange,
  onRemove,
}: GoalCardProps) {
  const Icon = GOAL_TYPE_ICON[goal.type];
  const isDebt = isDebtWizardGoal(goal.type);
  const tracksCurrent = goalTracksCurrentAmount(goal.type);
  const compatibleBuckets = compatibleFundingBuckets(goal.type, buckets);
  const fundingOptions = compatibleBuckets.filter(
    (bucket) =>
      bucket.id === goal.fundingBucketId ||
      !claimedBucketIds.includes(bucket.id),
  );
  // An empty dropdown has two very different causes, and the caption below has
  // to tell them apart: no compatible bucket is selected at all, or every
  // compatible bucket already funds another goal (one bucket, one goal).
  const noCompatibleBucket = compatibleBuckets.length === 0;
  const allCompatibleClaimed =
    !noCompatibleBucket && fundingOptions.length === 0;

  const nameInvalid = goal.name.trim().length === 0;
  const targetInvalid = !isDebt && goal.targetAmount <= 0;
  const currentOverTarget =
    tracksCurrent &&
    goal.targetAmount > 0 &&
    goal.currentAmount > goal.targetAmount;

  const pct =
    tracksCurrent && goal.targetAmount > 0
      ? Math.min(
          100,
          Math.round((goal.currentAmount / goal.targetAmount) * 100),
        )
      : 0;

  return (
    <div className={styles.goalCard}>
      <div className={styles.goalCardHead}>
        <span className={styles.goalTypeIcon}>
          <Icon size={18} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Text
            weight="semibold"
            className={styles.goalCardTitle}
            style={{
              color: goal.name.trim() ? undefined : "var(--fgColor-muted)",
            }}
          >
            {goal.name.trim() || "New goal"}
          </Text>
          <Text
            as="p"
            size="small"
            style={{ color: "var(--fgColor-muted)", margin: 0 }}
          >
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
        <FormControl.Label>Name</FormControl.Label>
        <TextInput
          block
          value={goal.name}
          placeholder="e.g. Emergency Fund"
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
            onChange={(e) => {
              const nextType = e.target.value as GoalType;
              const stillCompatible = compatibleFundingBuckets(
                nextType,
                buckets,
              ).some((bucket) => bucket.id === goal.fundingBucketId);
              onChange({
                type: nextType,
                fundingBucketId: stillCompatible ? goal.fundingBucketId : null,
              });
            }}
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

        {tracksCurrent ? (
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
        ) : null}

        <FormControl>
          <FormControl.Label>Target date (optional)</FormControl.Label>
          <TextInput
            block
            type="date"
            value={goal.targetDate}
            onChange={(e) => onChange({ targetDate: e.target.value })}
          />
        </FormControl>

        <div className={styles.full}>
          <FormControl>
            <FormControl.Label>Funding bucket</FormControl.Label>
            <Select
              block
              value={goal.fundingBucketId ?? ""}
              onChange={(e) =>
                onChange({
                  fundingBucketId: e.target.value ? e.target.value : null,
                })
              }
            >
              <Select.Option value="">None</Select.Option>
              {fundingOptions.map((bucket) => (
                <Select.Option key={bucket.id} value={bucket.id}>
                  {bucket.name || "Untitled bucket"}
                </Select.Option>
              ))}
            </Select>
            <FormControl.Caption>
              {noCompatibleBucket
                ? isDebt
                  ? "No debt bucket is selected. Go back to Buckets and select one to fund this payoff."
                  : "No savings bucket is selected. Go back to Buckets and select one to fund this goal."
                : allCompatibleClaimed
                  ? "Every compatible bucket already funds another goal. A bucket can fund only one."
                  : isDebt
                    ? "A debt bucket can fund this payoff goal. Forecast comes later."
                    : "A savings bucket's monthly target is this goal's recurring commitment."}
            </FormControl.Caption>
          </FormControl>
        </div>
      </div>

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
    </div>
  );
}
