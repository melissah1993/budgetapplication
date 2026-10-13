import { Card } from "./card";
import { PageHeader } from "./page-header";
import { StatusBadge } from "./status-badge";
import styles from "./planned-feature.module.css";

interface PlannedFeatureProps {
  title: string;
  description: string;
  /** What this section will do once it is built. */
  items: string[];
  /** Skip the page header when the page already rendered its own. */
  hideHeader?: boolean;
}

/**
 * Plain "not built yet" state for routes without a feature behind them.
 * Deliberately non-interactive: nothing here should imply the feature works.
 */
export function PlannedFeature({
  title,
  description,
  items,
  hideHeader = false,
}: PlannedFeatureProps) {
  return (
    <>
      {hideHeader ? null : (
        <PageHeader title={title} description={description} />
      )}
      <Card as="section" padding="large" aria-labelledby="planned-heading">
        <div className={styles.head}>
          <h2 id="planned-heading" className={styles.heading}>
            Planned for {title}
          </h2>
          <StatusBadge status="neutral">Not available yet</StatusBadge>
        </div>
        <ul className={styles.list}>
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Card>
    </>
  );
}
