import type { ReactNode } from "react";
import type { Icon } from "@primer/octicons-react";
import styles from "./empty-state.module.css";

interface EmptyStateProps {
  icon: Icon;
  title?: string;
  description: ReactNode;
  /** Optional single action. Only pass one that goes somewhere real. */
  action?: ReactNode;
  /** `outlined` draws a dashed frame for use directly on the canvas. */
  variant?: "plain" | "outlined";
}

export function EmptyState({
  icon: IconComponent,
  title,
  description,
  action,
  variant = "plain",
}: EmptyStateProps) {
  return (
    <div className={`${styles.empty} ${styles[variant]}`}>
      <span className={styles.icon}>
        <IconComponent size={20} />
      </span>
      {title ? <p className={styles.title}>{title}</p> : null}
      <p className={styles.description}>{description}</p>
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
