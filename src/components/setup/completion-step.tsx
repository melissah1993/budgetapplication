"use client";

import { Button, Flash, Heading, Text } from "@primer/react";
import {
  ArrowRightIcon,
  CalendarIcon,
  CheckIcon,
  MeterIcon,
  GoalIcon,
} from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { FinancialMetric } from "@/components/ui/financial-metric";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatUSD } from "./setup-types";
import styles from "./setup.module.css";

interface CompletionStepProps {
  bucketCount: number;
  goalCount: number;
  monthlyTotal: number;
  /** The plan saved; the pay schedule the user asked for did not (ONB-15). */
  payScheduleFailed?: boolean;
  /** The plan saved; a ticked bill did not (ONB-16). */
  billsFailed?: boolean;
  /** ONB-17: no pay schedule was saved during setup. */
  showPaychecksLink?: boolean;
  /** ONB-17: no bill was saved during setup. */
  showBillsLink?: boolean;
  onEnter: () => void;
}

export function CompletionStep({
  bucketCount,
  goalCount,
  monthlyTotal,
  payScheduleFailed = false,
  billsFailed = false,
  showPaychecksLink = false,
  showBillsLink = false,
  onEnter,
}: CompletionStepProps) {
  const stats = [
    { icon: MeterIcon, label: "Budget buckets", value: String(bucketCount) },
    { icon: GoalIcon, label: "Financial goals", value: String(goalCount) },
    {
      icon: CalendarIcon,
      label: "Monthly plan",
      value: formatUSD(monthlyTotal),
    },
  ];

  return (
    <div className={`${styles.completion} ${styles.stepEnter}`}>
      <span className={styles.completeBadge}>
        <CheckIcon size={32} />
      </span>

      <StatusBadge status="success">Setup complete</StatusBadge>

      <Heading as="h1" className={styles.heroTitle}>
        Your financial plan is ready
      </Heading>

      <Text as="p" className={styles.heroLede}>
        Mission Control will track your spending against these targets and help
        you stay on top of your goals.
      </Text>

      {payScheduleFailed ? (
        <Flash variant="warning">
          Your plan is saved. Add your pay schedule on{" "}
          <a href="/paychecks">Paychecks</a>.
        </Flash>
      ) : null}

      {billsFailed ? (
        <Flash variant="warning">
          Your plan is saved. Add any missing bills on{" "}
          <a href="/bills">Bills</a>.
        </Flash>
      ) : null}

      {showPaychecksLink || showBillsLink ? (
        <div className={styles.nextSteps}>
          {showPaychecksLink ? (
            <a href="/paychecks">Add your pay schedule on Paychecks</a>
          ) : null}
          {showBillsLink ? (
            <a href="/bills">Add your recurring bills on Bills</a>
          ) : null}
        </div>
      ) : null}

      <div className={styles.completionStats}>
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <Card key={s.label} padding="none" className={styles.miniCard}>
              <span className={styles.miniIcon}>
                <Icon size={18} />
              </span>
              <FinancialMetric size="small">{s.value}</FinancialMetric>
              <span className={styles.miniBody}>{s.label}</span>
            </Card>
          );
        })}
      </div>

      <div className={styles.heroActions}>
        <Button
          variant="primary"
          size="large"
          trailingVisual={ArrowRightIcon}
          onClick={onEnter}
        >
          Go to dashboard
        </Button>
      </div>
    </div>
  );
}
