import { formatIsoDate } from "@/lib/dates/format";
import type { GoalTrajectory, GoalTrajectoryStatus } from "@/types/finance";

const STATUS_LABELS: Record<GoalTrajectoryStatus, string> = {
  funded: "Funded",
  on_track: "On track",
  off_track: "Off track",
};

export function goalTrajectoryStatusLabel(
  status: GoalTrajectoryStatus,
): string {
  return STATUS_LABELS[status];
}

/**
 * The single rendering of a goal trajectory, shared by the setup wizard's
 * pre-launch preview and the dashboard. Both show the same projection, so
 * formatting it in two places let them disagree — the wizard rendered
 * "Projected Aug 23, 2046" while the dashboard rendered the raw
 * "Projected 2046-08-23" for the identical value.
 *
 * Returns null when there is no trajectory (debt-purpose goals, whose
 * forecast is out of scope until rate history ships — rules.md Savings and
 * goals #14). Callers decide whether a goal has funding worth describing.
 */
export function formatGoalTrajectory(
  trajectory: GoalTrajectory | null,
): string | null {
  if (!trajectory) return null;

  const status = goalTrajectoryStatusLabel(trajectory.status);
  return trajectory.projectedCompletionDate
    ? `Projected ${formatIsoDate(trajectory.projectedCompletionDate)} · ${status}`
    : `${status} · projection`;
}
