import styles from "./charts.module.css";

/**
 * Savings progress, or the amount alone when a percent would be misleading
 * (debt goals). The percent is written out; the bar is not the only cue.
 */
export function GoalProgressVisualization({
  name,
  progress,
  amountLabel,
}: {
  name: string;
  progress: number | null;
  amountLabel: string;
}) {
  if (progress === null) {
    return <span className={styles.amount}>{amountLabel}</span>;
  }

  return (
    <>
      <span className={styles.amount}>{amountLabel}</span>
      <div
        className={styles.goalTrack}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        aria-valuetext={`${progress}%`}
        aria-label={`${name} progress`}
      >
        <div className={styles.goalFill} style={{ width: `${progress}%` }} />
      </div>
      <span className={styles.percent}>{progress}%</span>
    </>
  );
}
