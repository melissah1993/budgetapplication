"use client";

import { Button, Heading, Text } from "@primer/react";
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
  onEnter: () => void;
}

export function CompletionStep({
  bucketCount,
  goalCount,
  monthlyTotal,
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
