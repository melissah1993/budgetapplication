import type { ReactNode } from "react";
import {
  AlertIcon,
  CheckCircleIcon,
  ClockIcon,
  InfoIcon,
  XCircleIcon,
  type Icon,
} from "@primer/octicons-react";
import styles from "./status-badge.module.css";

export type Status = "success" | "warning" | "danger" | "info" | "neutral";

const DEFAULT_ICON: Record<Status, Icon> = {
  success: CheckCircleIcon,
  warning: AlertIcon,
  danger: XCircleIcon,
  info: InfoIcon,
  neutral: ClockIcon,
};

interface StatusBadgeProps {
  status: Status;
  /** Visible label. Required: status is never conveyed by color alone. */
  children: ReactNode;
  /** Override the default icon for a more specific meaning. */
  icon?: Icon;
}

export function StatusBadge({ status, children, icon }: StatusBadgeProps) {
  const IconComponent = icon ?? DEFAULT_ICON[status];
  return (
    <span className={`${styles.badge} ${styles[status]}`}>
      <IconComponent size={12} />
      <span>{children}</span>
    </span>
  );
}
