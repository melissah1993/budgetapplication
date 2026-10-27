"use client";

import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { XAxisTickContentProps } from "recharts";
import type { FlowMonthView } from "@/features/dashboard";
import styles from "./charts.module.css";

/**
 * Hover text uses formatted dollars. Bar height is `incomeShare` /
 * `spendingShare`, a display scale, so those numbers never appear here.
 */
export function FlowTooltipContent({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: FlowMonthView }>;
}) {
  const month = payload?.[0]?.payload;
  if (!active || !month) return null;
  return (
    <div className={styles.tooltip}>
      <p className={styles.tooltipTitle}>{month.label}</p>
      <p className={styles.tooltipMeta}>Actual</p>
      <p className={styles.tooltipRow}>
        <span>Income</span>
        <span>{month.income}</span>
      </p>
      <p className={styles.tooltipRow}>
        <span>Spending</span>
        <span>{month.spending}</span>
      </p>
      <p className={styles.tooltipNet}>
        <span>Net</span>
        <span>{month.net}</span>
      </p>
    </div>
  );
}

function MonthTick({
  x,
  y,
  index,
  months,
}: {
  x: number | string;
  y: number | string;
  index: number;
  months: readonly FlowMonthView[];
}) {
  const month = months[index];
  if (month == null) return <g />;
  return (
    <g transform={`translate(${x},${y})`}>
      <text className={styles.tickLabel} dy={12} textAnchor="middle">
        {month.label}
      </text>
      <text className={styles.tickNet} dy={28} textAnchor="middle">
        {month.net}
      </text>
    </g>
  );
}

/** Actual income and spending by month. Bar height is display scale only. */
export function IncomeExpenseChart({
  months,
  summary,
}: {
  months: readonly FlowMonthView[];
  summary: string;
}) {
  const data = months.map((month) => ({
    label: month.label,
    income: month.income,
    spending: month.spending,
    net: month.net,
    incomeShare: month.incomeShare,
    spendingShare: month.spendingShare,
  }));

  return (
    <figure className={styles.figure}>
      <div className={styles.flowChart} role="group" aria-label={summary}>
        <ResponsiveContainer
          width="100%"
          height="100%"
          initialDimension={{ width: 360, height: 216 }}
        >
          <BarChart
            data={data}
            margin={{ top: 8, right: 4, left: 4, bottom: 0 }}
            barGap={3}
            barCategoryGap="28%"
          >
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              interval={0}
              height={44}
              tick={(props: XAxisTickContentProps) => (
                <MonthTick
                  x={props.x}
                  y={props.y}
                  index={props.index}
                  months={months}
                />
              )}
            />
            <YAxis hide width={0} domain={[0, 100]} />
            <Tooltip
              content={(props) => (
                <FlowTooltipContent
                  active={props.active}
                  payload={props.payload}
                />
              )}
              cursor={{ fill: "var(--bgColor-muted)" }}
              wrapperStyle={{ zIndex: 5, outline: "none" }}
            />
            <Bar
              dataKey="incomeShare"
              name="Income"
              fill="var(--mc-chart-income, var(--fgColor-accent))"
              radius={[3, 3, 0, 0]}
              maxBarSize={22}
              isAnimationActive="auto"
            />
            <Bar
              dataKey="spendingShare"
              name="Spending"
              fill="var(--mc-chart-expense, var(--fgColor-attention))"
              radius={[3, 3, 0, 0]}
              maxBarSize={22}
              isAnimationActive="auto"
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className={styles.key}>
        <li className={styles.keyItem}>
          <span
            className={styles.swatch}
            style={{
              background: "var(--mc-chart-income, var(--fgColor-accent))",
            }}
            aria-hidden="true"
          />
          Income
        </li>
        <li className={styles.keyItem}>
          <span
            className={styles.swatch}
            style={{
              background: "var(--mc-chart-expense, var(--fgColor-attention))",
            }}
            aria-hidden="true"
          />
          Spending
        </li>
        <li className={`${styles.keyItem} ${styles.netKey}`}>
          Net, under each month
        </li>
      </ul>
      <div className={styles.srOnly}>
        <table>
          <caption>{summary}</caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col">Income</th>
              <th scope="col">Spending</th>
              <th scope="col">Net</th>
            </tr>
          </thead>
          <tbody>
            {months.map((month) => (
              <tr key={month.key}>
                <td>{month.label}</td>
                <td>{month.income}</td>
                <td>{month.spending}</td>
                <td>{month.net}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
