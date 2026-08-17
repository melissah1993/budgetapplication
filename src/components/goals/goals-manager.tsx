"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Heading,
  Text,
  Label,
  IconButton,
  SegmentedControl,
  ProgressBar,
  Flash,
  Tooltip,
} from "@primer/react";
import { Blankslate } from "@primer/react/experimental";
import {
  GoalIcon,
  PlusIcon,
  PencilIcon,
  PlayIcon,
  PauseIcon,
  CheckCircleIcon,
  CalendarIcon,
  InfoIcon,
  TelescopeIcon,
} from "@primer/octicons-react";
import { GOAL_TYPE_ICON } from "@/components/setup/goal-icons";
import {
  type ManagedGoal,
  type GoalStatus,
  GOAL_TYPE_LABELS,
  GOAL_STATUS_LABELS,
  GOAL_STATUS_VARIANT,
  PRIORITY_LABELS,
  PRIORITY_VARIANT,
  formatUSD,
  formatTargetDate,
  buildSeedGoals,
  makeEmptyGoal,
  goalProgressPct,
  amountRemaining,
  monthsToTarget,
  totalMonthlyCommitted,
  sortGoals,
} from "./goal-model";
import { GoalFormDialog } from "./goal-form-dialog";
import styles from "./goals.module.css";

type Filter = "all" | "active" | "paused" | "completed";
const FILTERS: Filter[] = ["all", "active", "paused", "completed"];
const FILTER_LABELS: Record<Filter, string> = {
  all: "All",
  active: "Active",
  paused: "Paused",
  completed: "Completed",
};

interface DialogState {
  mode: "create" | "edit";
  goal: ManagedGoal;
}

export function GoalsManager() {
  const [goals, setGoals] = useState<ManagedGoal[]>(() => buildSeedGoals());
  const [filter, setFilter] = useState<Filter>("all");
  const [dialog, setDialog] = useState<DialogState | null>(null);

  const counts = useMemo(
    () => ({
      active: goals.filter((g) => g.status === "active").length,
      paused: goals.filter((g) => g.status === "paused").length,
      completed: goals.filter((g) => g.status === "completed").length,
    }),
    [goals],
  );

  const filtered = useMemo(() => {
    const list =
      filter === "all" ? goals : goals.filter((g) => g.status === filter);
    return sortGoals(list);
  }, [goals, filter]);

  function upsert(goal: ManagedGoal) {
    setGoals((prev) => {
      const exists = prev.some((g) => g.id === goal.id);
      return exists
        ? prev.map((g) => (g.id === goal.id ? goal : g))
        : [...prev, goal];
    });
    setDialog(null);
  }

  function setStatus(id: string, status: GoalStatus) {
    setGoals((prev) => prev.map((g) => (g.id === id ? { ...g, status } : g)));
  }

  const hasGoals = goals.length > 0;

  return (
    <div className={styles.page}>
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerMain}>
          <span className={styles.headIcon}>
            <GoalIcon size={22} />
          </span>
          <div>
            <Text size="small" weight="semibold" className={styles.eyebrow}>
              Mission Objectives
            </Text>
            <Heading as="h1" variant="medium">
              Goals
            </Heading>
            <Text
              as="p"
              style={{
                color: "var(--fgColor-muted)",
                marginTop: "0.25rem",
                maxWidth: "60ch",
              }}
            >
              Your savings targets and the monthly contribution committed to
              each. Track progress, pause, and celebrate the ones you reach.
            </Text>
          </div>
        </div>
        <div className={styles.headerActions}>
          <Button
            variant="primary"
            leadingVisual={PlusIcon}
            onClick={() => setDialog({ mode: "create", goal: makeEmptyGoal() })}
          >
            New goal
          </Button>
        </div>
      </header>

      {/* Summary stats */}
      <section className={styles.stats} aria-label="Goal summary">
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Active goals</span>
          <span className={styles.statValue}>{counts.active}</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Monthly committed</span>
          <span className={styles.statValue}>
            {formatUSD(totalMonthlyCommitted(goals))}
          </span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Completed</span>
          <span className={styles.statValue}>{counts.completed}</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Paused</span>
          <span className={styles.statValue}>{counts.paused}</span>
        </div>
      </section>

      {/* Goals list */}
      <section className={styles.panel} aria-label="Goals">
        <div className={styles.panelHead}>
          <div className={styles.panelHeadLeft}>
            <Heading as="h2" variant="small">
              Your goals
            </Heading>
          </div>
          <SegmentedControl aria-label="Filter goals" size="small">
            {FILTERS.map((f) => (
              <SegmentedControl.Button
                key={f}
                selected={filter === f}
                onClick={() => setFilter(f)}
              >
                {FILTER_LABELS[f]}
              </SegmentedControl.Button>
            ))}
          </SegmentedControl>
        </div>

        {!hasGoals ? (
          <Blankslate border={false} spacious>
            <Blankslate.Visual>
              <TelescopeIcon size={28} />
            </Blankslate.Visual>
            <Blankslate.Heading>No goals yet</Blankslate.Heading>
            <Blankslate.Description>
              Set your first objective — an emergency fund, a trip, or paying
              down debt — and commit a monthly contribution.
            </Blankslate.Description>
            <Blankslate.PrimaryAction
              onClick={() =>
                setDialog({ mode: "create", goal: makeEmptyGoal() })
              }
            >
              Create a goal
            </Blankslate.PrimaryAction>
          </Blankslate>
        ) : filtered.length === 0 ? (
          <Blankslate border={false}>
            <Blankslate.Visual>
              <GoalIcon size={24} />
            </Blankslate.Visual>
            <Blankslate.Heading>Nothing to show</Blankslate.Heading>
            <Blankslate.Description>
              No goals match this filter. Try a different one.
            </Blankslate.Description>
          </Blankslate>
        ) : (
          <div className={styles.goalGrid}>
            {filtered.map((goal) => (
              <GoalCard
                key={goal.id}
                goal={goal}
                onEdit={() => setDialog({ mode: "edit", goal })}
                onSetStatus={setStatus}
              />
            ))}
          </div>
        )}
      </section>

      {/* Dashboard integration preview */}
      <DashboardGoalsPreview goals={goals} />

      {dialog ? (
        <GoalFormDialog
          initial={dialog.goal}
          existing={goals}
          mode={dialog.mode}
          onSave={upsert}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}

function GoalCard({
  goal,
  onEdit,
  onSetStatus,
}: {
  goal: ManagedGoal;
  onEdit: () => void;
  onSetStatus: (id: string, status: GoalStatus) => void;
}) {
  const Icon = GOAL_TYPE_ICON[goal.type];
  const pct = goalProgressPct(goal);
  const remaining = amountRemaining(goal);
  const months = monthsToTarget(goal);
  const isDebt = goal.type === "debt_payoff";
  const isCompleted = goal.status === "completed";

  return (
    <article
      className={`${styles.goalCard} ${goal.status === "paused" ? styles.goalCardPaused : ""}`}
    >
      <div className={styles.goalCardHead}>
        <span className={styles.goalTypeIcon}>
          <Icon size={18} />
        </span>
        <div className={styles.goalTitleWrap}>
          <span className={styles.goalName}>{goal.name}</span>
          <span className={styles.goalType}>{GOAL_TYPE_LABELS[goal.type]}</span>
        </div>
        <div className={styles.goalBadges}>
          <Label variant={GOAL_STATUS_VARIANT[goal.status]}>
            {GOAL_STATUS_LABELS[goal.status]}
          </Label>
          <Label variant={PRIORITY_VARIANT[goal.priority]}>
            {PRIORITY_LABELS[goal.priority]}
          </Label>
        </div>
      </div>

      <div className={styles.amounts}>
        <span className={styles.amountCurrent}>
          {isDebt
            ? formatUSD(goal.currentAmount)
            : formatUSD(goal.currentAmount)}
        </span>
        <span className={styles.amountTarget}>
          {isDebt ? "balance remaining" : `of ${formatUSD(goal.targetAmount)}`}
        </span>
      </div>

      <ProgressBar
        progress={pct}
        aria-label={`${goal.name} progress: ${pct}%`}
      />

      <div className={styles.metaRow}>
        <span className={styles.metaItem}>
          {isCompleted ? (
            <>
              <CheckCircleIcon size={14} />
              <span>Reached</span>
            </>
          ) : isDebt ? (
            <>
              <span>Left to pay off</span>
              <span className={styles.metaNum}>{formatUSD(remaining)}</span>
            </>
          ) : (
            <>
              <span>Remaining</span>
              <span className={styles.metaNum}>{formatUSD(remaining)}</span>
            </>
          )}
        </span>
        <span className={styles.metaItem}>
          <CalendarIcon size={14} />
          <span>{formatTargetDate(goal.targetDate)}</span>
        </span>
      </div>

      <div className={styles.metaRow}>
        <span className={styles.metaItem}>
          <span>Monthly</span>
          <span className={styles.metaNum}>
            {formatUSD(goal.monthlyContribution)}
          </span>
        </span>
        {!isCompleted ? (
          <span className={styles.metaItem}>
            <span>ETA</span>
            <span className={styles.metaNum}>
              {months === null
                ? "no contribution"
                : months === 0
                  ? "ready"
                  : `${months} mo`}
            </span>
          </span>
        ) : null}
      </div>

      <div className={styles.cardActions}>
        <Button
          size="small"
          variant="invisible"
          leadingVisual={PencilIcon}
          onClick={onEdit}
        >
          Edit
        </Button>
        <div className={styles.cardActionsSpacer} />
        {goal.status !== "completed" ? (
          <Tooltip text="Mark as reached" direction="n">
            <IconButton
              icon={CheckCircleIcon}
              variant="invisible"
              size="small"
              aria-label={`Mark ${goal.name} as reached`}
              onClick={() => onSetStatus(goal.id, "completed")}
            />
          </Tooltip>
        ) : null}
        {goal.status === "active" ? (
          <Tooltip text="Pause goal" direction="n">
            <IconButton
              icon={PauseIcon}
              variant="invisible"
              size="small"
              aria-label={`Pause ${goal.name}`}
              onClick={() => onSetStatus(goal.id, "paused")}
            />
          </Tooltip>
        ) : (
          <Tooltip text="Resume goal" direction="n">
            <IconButton
              icon={PlayIcon}
              variant="invisible"
              size="small"
              aria-label={`Resume ${goal.name}`}
              onClick={() => onSetStatus(goal.id, "active")}
            />
          </Tooltip>
        )}
      </div>
    </article>
  );
}

/**
 * Preview of how the Dashboard's "Active goals" card derives from this data.
 * Progress reflects user-entered amounts today; automated contributions and
 * transaction-derived progress arrive in a later sprint.
 */
function DashboardGoalsPreview({ goals }: { goals: ManagedGoal[] }) {
  const active = sortGoals(goals.filter((g) => g.status === "active")).slice(
    0,
    3,
  );
  const committed = totalMonthlyCommitted(goals);

  return (
    <section
      className={styles.panel}
      aria-label="Dashboard integration preview"
    >
      <div className={styles.panelHead}>
        <div className={styles.panelHeadLeft}>
          <Heading as="h2" variant="small">
            Dashboard preview &mdash; Active goals card
          </Heading>
        </div>
        <Label variant="accent">
          <InfoIcon size={12} /> Preview
        </Label>
      </div>

      <div className={styles.panelBody}>
        <Text as="p" size="small" style={{ color: "var(--fgColor-muted)" }}>
          The dashboard surfaces your active goals and their progress. Committed
          contributions total {formatUSD(committed)} per month and reduce
          safe-to-spend once allocated.
        </Text>

        {active.length === 0 ? (
          <Flash variant="default" style={{ marginTop: "1rem" }}>
            <InfoIcon size={16} /> No active goals to surface on the dashboard.
          </Flash>
        ) : (
          <div style={{ marginTop: "0.75rem" }}>
            {active.map((goal) => (
              <div key={goal.id} className={styles.previewGoal}>
                <div className={styles.previewGoalTop}>
                  <Text size="medium" weight="semibold">
                    {goal.name}
                  </Text>
                  <Text size="small" className={styles.num}>
                    {formatUSD(goal.currentAmount)}
                    {goal.type === "debt_payoff"
                      ? " left"
                      : ` / ${formatUSD(goal.targetAmount)}`}
                  </Text>
                </div>
                <ProgressBar
                  progress={goalProgressPct(goal)}
                  aria-label={`${goal.name} progress`}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
