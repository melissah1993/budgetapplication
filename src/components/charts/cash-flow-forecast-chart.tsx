import styles from "./charts.module.css";

export interface CashFlowForecastPoint {
  label: string;
  /** An already-formatted projected amount. */
  amount: string;
  /** Display height, 0–100, computed by the caller. */
  share: number;
}

/**
 * A projection chart. Pass null until a real forecast exists: this renders
 * an explicit unavailable state and draws no line.
 */
export function CashFlowForecastChart({
  series,
}: {
  series: readonly CashFlowForecastPoint[] | null;
}) {
  if (!series || series.length === 0) {
    return (
      <p className={styles.percent}>
        Not available yet. Projected balances, expected paychecks, upcoming
        bills, and shortfalls will show here once that projection exists. This
        section is not a forecast.
      </p>
    );
  }

  const points = series
    .map((point, index) => {
      const x = series.length === 1 ? 50 : (index / (series.length - 1)) * 100;
      const y = 100 - Math.min(100, Math.max(0, point.share));
      return `${x},${y}`;
    })
    .join(" ");

  const summary = series
    .map((point) => `${point.label} ${point.amount}`)
    .join(", ");

  return (
    <figure className={styles.figure}>
      <svg
        className={styles.forecastPlot}
        viewBox="0 0 100 100"
        role="img"
        aria-label={`Projected balances. ${summary}`}
        preserveAspectRatio="none"
      >
        <polyline className={styles.forecastLine} points={points} />
      </svg>
      <div className={styles.srOnly}>
        <table>
          <caption>Projected balances. These figures are a projection.</caption>
          <thead>
            <tr>
              <th scope="col">Point</th>
              <th scope="col">Projected amount</th>
            </tr>
          </thead>
          <tbody>
            {series.map((point) => (
              <tr key={point.label}>
                <td>{point.label}</td>
                <td>{point.amount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
