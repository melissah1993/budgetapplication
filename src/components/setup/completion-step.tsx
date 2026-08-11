"use client";

import { Button, Heading, Text, Label } from "@primer/react";
import {
  RocketIcon,
  ArrowRightIcon,
  CheckCircleFillIcon,
  MeterIcon,
  GoalIcon,
} from "@primer/octicons-react";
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
      icon: RocketIcon,
      label: "Monthly plan",
      value: formatUSD(monthlyTotal),
    },
  ];

  return (
    <div className={`${styles.panel} ${styles.stepEnter}`}>
      <div className={styles.completion}>
        <span className={styles.launchBadge}>
          <span className={styles.ring} aria-hidden="true" />
          <RocketIcon size={44} />
        </span>

        <Label variant="success" size="large">
          <CheckCircleFillIcon size={14} /> Flight plan locked
        </Label>

        <Heading as="h1" style={{ fontSize: "clamp(1.75rem, 4vw, 2.5rem)" }}>
          Mission parameters confirmed
        </Heading>

        <Text
          as="p"
          size="large"
          style={{ color: "var(--fgColor-muted)", maxWidth: "46ch" }}
        >
          Your financial plan is ready. Mission Control will track your spending
          against these targets and keep your goals on course.
        </Text>

        <div className={styles.completionStats}>
          {stats.map((s) => {
            const Icon = s.icon;
            return (
              <div
                key={s.label}
                className={styles.miniCard}
                style={{ alignItems: "flex-start" }}
              >
                <span className={styles.miniIcon}>
                  <Icon size={18} />
                </span>
                <Text
                  weight="semibold"
                  style={{
                    fontSize: "1.25rem",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {s.value}
                </Text>
                <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
                  {s.label}
                </Text>
              </div>
            );
          })}
        </div>

        <Button
          variant="primary"
          size="large"
          trailingVisual={ArrowRightIcon}
          onClick={onEnter}
          style={{ marginTop: "0.5rem" }}
        >
          Enter Mission Control
        </Button>
      </div>
    </div>
  );
}
