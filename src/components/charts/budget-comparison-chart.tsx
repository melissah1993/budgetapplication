import type { PlannedBucketView } from "@/features/dashboard";
import styles from "./charts.module.css";

/** Planned amount against recorded spending. Rendered only while tracking. */
export function BudgetComparisonChart({
  rows,
}: {
  rows: readonly PlannedBucketView[];
}) {
  return (
    <ul className={styles.compare}>
      {rows.map((row) => {
        const over = row.usageLabel === "Over plan";
        const width =
          row.percent == null ? 0 : Math.min(100, Math.max(0, row.percent));
        return (
          <li key={row.id}>
            <div className={styles.compareTop}>
              <span className={styles.name}>
                {row.name}{" "}
                <span className={styles.percent}>({row.typeLabel})</span>
              </span>
              <span className={styles.amount}>
                {row.planned} planned
                {row.actual ? <> · {row.actual} actual</> : null}
                {row.remaining === null ? null : <> · {row.remaining} left</>}
                {row.overLabel ? <> · {row.overLabel}</> : null}
              </span>
            </div>
            <div
              className={styles.track}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(width)}
              aria-valuetext={row.percentLabel ?? row.usageLabel}
              aria-label={`${row.name} ${row.usageLabel ?? "plan"}`}
            >
              <div
                className={over ? styles.fillOver : styles.fill}
                style={{ width: `${width}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
