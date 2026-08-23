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
  nextId,
} from "./setup-types";
import styles from "./setup.module.css";

interface GoalsStepProps {
  goals: Goal[];
  buckets: Bucket[];
  onChange: (goals: Goal[]) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function GoalsStep({
  goals,
  buckets,
  onChange,
  onBack,
  onContinue,
}: GoalsStepProps) {
  function patchGoal(id: string, patch: Partial<Goal>) {
    onChange(goals.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function removeGoal(id: string) {
    onChange(goals.filter((g) => g.id !== id));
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
      fundingBucketId: null,
    };
    onChange([...goals, fresh]);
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
            Add the goals that matter most. Set a target amount, how much
            you&apos;ve saved so far, and a priority so Mission Control knows
            what to plan for first.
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
          {goals.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              buckets={buckets}
              claimedBucketIds={goals
                .filter(
                  (other) => other.id !== goal.id && other.fundingBucketId,
                )
                .map((other) => other.fundingBucketId as string)}
              onChange={(patch) => patchGoal(goal.id, patch)}
              onRemove={() => removeGoal(goal.id)}
            />
          ))}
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
