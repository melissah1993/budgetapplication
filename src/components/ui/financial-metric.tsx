import type { ReactNode } from "react";
import styles from "./financial-metric.module.css";

interface FinancialMetricProps {
  /** An already-formatted value. This component never formats or computes. */
  children: ReactNode;
  size?: "large" | "medium" | "small";
  as?: "p" | "span" | "div";
  className?: string;
}

/** The "Financial Metric" type role: tabular numerals, always. */
export function FinancialMetric({
  children,
  size = "large",
  as: Component = "p",
  className,
}: FinancialMetricProps) {
  return (
    <Component
      className={[styles.metric, styles[size], className]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </Component>
  );
}
