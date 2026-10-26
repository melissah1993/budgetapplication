"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { SpendingSliceView } from "@/features/dashboard";
import styles from "./charts.module.css";

function chartColor(index: number): string {
  return `var(--mc-chart-${(index % 8) + 1}, var(--fgColor-accent))`;
}

/**
 * Hover text uses the formatted amount. Slice size is the category share,
 * which is not itself a dollar figure.
 */
export function SpendingTooltipContent({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: SpendingSliceView }>;
}) {
  const slice = payload?.[0]?.payload;
  if (!active || !slice) return null;
  return (
    <div className={styles.tooltip}>
      <p className={styles.tooltipTitle}>{slice.name}</p>
      <p className={styles.tooltipAmount}>{slice.amount}</p>
      <p className={styles.tooltipMeta}>{slice.percentLabel}</p>
      <p className={styles.tooltipMeta}>Actual</p>
    </div>
  );
}

/**
 * Category spending. The legend is the accessible list and the drill-down:
 * color is never the only label.
 */
export function SpendingDonutChart({
  slices,
  summary,
}: {
  slices: readonly SpendingSliceView[];
  summary: string;
}) {
  // Recharts copies every data key onto the slice element. The legend
  // owns the transaction link, so that href stays off the path.
  const data = slices.map((slice) => ({
    name: slice.name,
    percent: slice.percent,
    amount: slice.amount,
    percentLabel: slice.percentLabel,
  }));
  const single = data.length === 1;

  return (
    <figure className={styles.figure}>
      <div className={styles.plot}>
        <div className={styles.donutChart} role="group" aria-label={summary}>
          <ResponsiveContainer
            width="100%"
            height="100%"
            initialDimension={{ width: 176, height: 176 }}
          >
            <PieChart>
              <Pie
                data={data}
                dataKey="percent"
                nameKey="name"
                startAngle={90}
                endAngle={-270}
                innerRadius="62%"
                outerRadius="88%"
                paddingAngle={single ? 0 : 2}
                cornerRadius={single ? 0 : 3}
                stroke="none"
                isAnimationActive="auto"
                rootTabIndex={0}
              >
                {data.map((slice, index) => (
                  <Cell
                    key={`${slice.name}-${index}`}
                    fill={chartColor(index)}
                  />
                ))}
              </Pie>
              <Tooltip
                content={(props) => (
                  <SpendingTooltipContent
                    active={props.active}
                    payload={props.payload}
                  />
                )}
                cursor={false}
                wrapperStyle={{ zIndex: 5, outline: "none" }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul className={styles.legend}>
          {slices.map((slice, index) => (
            <li key={slice.id}>
              <a href={slice.href}>
                <span
                  className={styles.swatch}
                  style={{ background: chartColor(index) }}
                  aria-hidden="true"
                />
                <span className={styles.name}>{slice.name}</span>
                <span className={styles.amount}>{slice.amount}</span>
                <span className={styles.percent}>{slice.percentLabel}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.srOnly}>
        <table>
          <caption>{summary}</caption>
          <thead>
            <tr>
              <th scope="col">Category</th>
              <th scope="col">Amount</th>
              <th scope="col">Share</th>
            </tr>
          </thead>
          <tbody>
            {slices.map((slice) => (
              <tr key={slice.id}>
                <td>{slice.name}</td>
                <td>{slice.amount}</td>
                <td>{slice.percentLabel}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
