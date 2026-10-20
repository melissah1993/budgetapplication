import {
  formatCents,
  formatSignedCents,
  type MoneyDirection,
} from "@/lib/money/format";
import styles from "./money.module.css";

interface MoneyProps {
  /** Integer cents. With a direction, the magnitude. */
  cents: bigint;
  /** Signs the amount: "+$1,234.56" in, "−$1,234.56" out. */
  direction?: MoneyDirection | null;
  /** "$1,234" instead of "$1,234.00" when there are no cents. */
  trimWholeDollars?: boolean;
  className?: string;
}

/**
 * An amount as every screen shows it: grouped by thousands, tabular
 * numerals, and never wrapped. A signed amount reads to a screen reader as
 * "Money in $1,234.56" rather than a bare "plus".
 */
export function Money({
  cents,
  direction = null,
  trimWholeDollars,
  className,
}: MoneyProps) {
  const options = { trimWholeDollars };
  const classes = [styles.money, className].filter(Boolean).join(" ");
  if (!direction) {
    return <span className={classes}>{formatCents(cents, options)}</span>;
  }
  return (
    <span className={classes}>
      <span className={styles.visuallyHidden}>
        {direction === "in" ? "Money in " : "Money out "}
        {formatCents(cents, options)}
      </span>
      <span aria-hidden="true">
        {formatSignedCents(cents, direction, options)}
      </span>
    </span>
  );
}
