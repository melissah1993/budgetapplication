"use client";

import { Button, Heading, Text } from "@primer/react";
import {
  GoalIcon,
  PlusIcon,
  ArrowRightIcon,
  ArrowLeftIcon,
} from "@primer/octicons-react";
import { GoalCard } from "./goal-card";
import {
  type Bucket,
  type Goal,
  GOAL_TYPE_DEFAULT_PRIORITY,
  compatiblePurposeForGoal,
  compatibleBucketsForGoal,
  nextId,
} from "./setup-types";
import { monthsUntilISO } from "./forecast";
import styles from "./setup.module.css";

interface GoalsStepProps {
  goals: Goal[];
  buckets: Bucket[];
  onGoalsChange: (goals: Goal[]) => void;
  onBucketsChange: (buckets: Bucket[]) => void;
  onBack: () => void;
  onContinue: () => void;
}

/** Round up to the nearest $10 for tidy default allocations. */
function roundUpTo10(value: number): number {
  return Math.max(0, Math.ceil(value / 10) * 10);
}

/** A useful starting monthly allocation for a freshly created funding bucket. */
function suggestedMonthly(goal: Goal): number {
  if (goal.type === "debt_payoff") {
    if (goal.minimumPayment > 0) return goal.minimumPayment;
    const monthlyInterest = (goal.currentAmount * (goal.apr / 100)) / 12;
    return roundUpTo10(monthlyInterest + goal.currentAmount * 0.02);
  }
  const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
  if (remaining <= 0) return 0;
  const months = monthsUntilISO(goal.targetDate);
  const horizon = months && months > 0 ? months : 24;
  return roundUpTo10(remaining / horizon);
}

export function GoalsStep({
  goals,
  buckets,
  onGoalsChange,
  onBucketsChange,
  onBack,
  onContinue,
}: GoalsStepProps) {
  function patchGoal(id: string, patch: Partial<Goal>) {
    onGoalsChange(goals.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function removeGoal(id: string) {
    onGoalsChange(goals.filter((g) => g.id !== id));
  }

  function addGoal() {
    const fresh: Goal = {
      id: nextId("goal"),
      name: "",
      type: "savings",
      targetAmount: 1000,
      currentAmount: 0,
      targetDate: "",
      priority: GOAL_TYPE_DEFAULT_PRIORITY.savings,
      fundFromBucketId: null,
      apr: 0,
      minimumPayment: 0,
    };
    onGoalsChange([...goals, fresh]);
  }

  /**
   * Create a compatible funding bucket for a goal without losing goal data,
   * then link the goal to it. Savings goals get a Savings bucket; debt goals
   * get a Debt bucket.
   */
  function createFundingBucket(goal: Goal) {
    const purpose = compatiblePurposeForGoal(goal.type);
    const trimmed = goal.name.trim();
    const name =
      purpose === "debt"
        ? trimmed
          ? `${trimmed} Payoff`
          : "Debt Payoff"
        : trimmed
          ? `${trimmed} Savings`
          : "Savings";

    const fresh: Bucket = {
      id: nextId("bucket"),
      name,
      monthlyTarget: suggestedMonthly(goal),
      purpose,
      spendingType: "essential",
      limitMode: "none",
      custom: true,
      selected: true,
    };

    onBucketsChange([...buckets, fresh]);
    onGoalsChange(
      goals.map((g) =>
        g.id === goal.id ? { ...g, fundFromBucketId: fresh.id } : g,
      ),
    );
  }

  return (
    <div className={`${styles.panel} ${styles.stepEnter}`}>
      <div className={styles.stepHead}>
        <span className={styles.stepHeadIcon}>
          <GoalIcon size={22} />
        </span>
        <div>
          <Text size="small" weight="semibold" className={styles.eyebrow}>
            Step 3 of 4
          </Text>
          <Heading as="h1" variant="medium">
            What are you working toward?
          </Heading>
          <Text
            as="p"
            style={{ color: "var(--fgColor-muted)", marginTop: "0.25rem" }}
          >
            Add the goals that matter most, then choose which bucket funds each
            one. The bucket&apos;s monthly allocation drives the forecast, so
            Mission Control can tell you whether you&apos;re on trajectory.
          </Text>
        </div>
      </div>

      {goals.length === 0 ? (
        <div className={styles.empty}>
          <GoalIcon size={24} />
          <Text weight="semibold">No goals yet</Text>
          <Text size="small">
            Add your first goal, or continue and set them up later.
          </Text>
          <Button
            variant="primary"
            leadingVisual={PlusIcon}
            onClick={addGoal}
            style={{ marginTop: "0.5rem" }}
          >
            Add a goal
          </Button>
        </div>
      ) : (
        <div className={styles.goalGrid}>
          {goals.map((goal) => {
            const compatibleBuckets = compatibleBucketsForGoal(
              goal.type,
              buckets,
            );
            const fundingBucket =
              compatibleBuckets.find((b) => b.id === goal.fundFromBucketId) ??
              null;
            return (
              <GoalCard
                key={goal.id}
                goal={goal}
                compatibleBuckets={compatibleBuckets}
                fundingBucket={fundingBucket}
                onChange={(patch) => patchGoal(goal.id, patch)}
                onRemove={() => removeGoal(goal.id)}
                onCreateFundingBucket={() => createFundingBucket(goal)}
              />
            );
          })}
          <button type="button" className={styles.addTile} onClick={addGoal}>
            <PlusIcon size={24} />
            <Text weight="semibold">Add another goal</Text>
            <Text size="small">
              Emergency fund, travel, debt payoff&hellip;
            </Text>
          </button>
        </div>
      )}

      <div className={styles.summaryBar}>
        <div className={styles.summaryStats}>
          <div className={styles.summaryStat}>
            <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
              Goals set
            </Text>
            <span className={styles.summaryValue}>{goals.length}</span>
          </div>
        </div>
        <div className={styles.navButtons}>
          <Button
            variant="invisible"
            leadingVisual={ArrowLeftIcon}
            onClick={onBack}
          >
            Back
          </Button>
          <Button
            variant="primary"
            trailingVisual={ArrowRightIcon}
            onClick={onContinue}
          >
            Review plan
          </Button>
        </div>
      </div>
    </div>
  );
}
