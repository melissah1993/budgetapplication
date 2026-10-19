"use client";

import { Button, Heading, Text } from "@primer/react";
import {
  GoalIcon,
  PlusIcon,
  ArrowRightIcon,
  ArrowLeftIcon,
} from "@primer/octicons-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Eyebrow } from "@/components/ui/eyebrow";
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
  /** Defaults to the manual path's "Step 3 of 4". */
  eyebrow?: string;
  addBucketHint?: string;
}

export function GoalsStep({
  goals,
  buckets,
  onChange,
  onBack,
  onContinue,
  eyebrow = "Step 3 of 4",
  addBucketHint,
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
    <div className={styles.stepEnter}>
      <div className={styles.stepHead}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <Heading as="h1" className={styles.stepTitle}>
          What are you working toward?
        </Heading>
        <Text as="p" className={styles.stepLede}>
          Add the goals that matter most. Set a target amount, how much
          you&apos;ve saved so far, and a priority so Mission Control knows what
          to plan for first.
        </Text>
      </div>

      {goals.length === 0 ? (
        <EmptyState
          variant="outlined"
          icon={GoalIcon}
          title="No goals yet"
          description="Add your first goal, or continue and set them up later."
          action={
            <Button
              variant="primary"
              leadingVisual={PlusIcon}
              onClick={addGoal}
            >
              Add a goal
            </Button>
          }
        />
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
              addBucketHint={addBucketHint}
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
            <span className={styles.summaryLabel}>Goals set</span>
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
