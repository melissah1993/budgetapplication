"use client";

import { Button, Heading, Text } from "@primer/react";
import {
  MeterIcon,
  GoalIcon,
  ChecklistIcon,
  ArrowRightIcon,
} from "@primer/octicons-react";
import { BrandMark } from "@/components/brand/brand-mark";
import { Card } from "@/components/ui/card";
import styles from "./setup.module.css";

interface WelcomeStepProps {
  onBegin: () => void;
  onSkip: () => void;
}

const previewItems = [
  {
    icon: MeterIcon,
    title: "Spending buckets",
    body: "Organize where your money goes each month.",
  },
  {
    icon: ChecklistIcon,
    title: "Monthly targets",
    body: "Set a target amount for each bucket.",
  },
  {
    icon: GoalIcon,
    title: "Financial goals",
    body: "Define what you're working toward.",
  },
];

export function WelcomeStep({ onBegin, onSkip }: WelcomeStepProps) {
  return (
    <div className={`${styles.welcome} ${styles.stepEnter}`}>
      <span className={styles.welcomeBadge}>
        <BrandMark size={36} />
      </span>

      <Heading as="h1" className={styles.heroTitle}>
        Build your financial plan
      </Heading>

      <Text as="p" className={styles.heroLede}>
        We&apos;ll set up your spending buckets, monthly targets, and financial
        goals so Mission Control can start tracking your plan.
      </Text>

      <div className={styles.welcomeCards}>
        {previewItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.title} padding="none" className={styles.miniCard}>
              <span className={styles.miniIcon}>
                <Icon size={18} />
              </span>
              <Text weight="semibold">{item.title}</Text>
              <span className={styles.miniBody}>{item.body}</span>
            </Card>
          );
        })}
      </div>

      <div className={styles.heroActions}>
        <Button
          variant="primary"
          size="large"
          trailingVisual={ArrowRightIcon}
          onClick={onBegin}
        >
          Begin setup
        </Button>
        <Button variant="invisible" size="large" onClick={onSkip}>
          Maybe later
        </Button>
      </div>

      <span className={styles.finePrint}>
        Takes about 3 minutes. You can change everything later.
      </span>
    </div>
  );
}
