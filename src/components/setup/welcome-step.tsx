"use client";

import { Button, Heading, Text, Label } from "@primer/react";
import {
  RocketIcon,
  MeterIcon,
  GoalIcon,
  ChecklistIcon,
  ArrowRightIcon,
  NorthStarIcon,
} from "@primer/octicons-react";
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
    <div className={`${styles.panel} ${styles.stepEnter}`}>
      <div className={styles.welcome}>
        <span className={styles.welcomeBadge}>
          <RocketIcon size={34} />
        </span>

        <Label variant="accent" size="large">
          <NorthStarIcon size={14} /> Start your mission
        </Label>

        <Heading as="h1" style={{ fontSize: "clamp(1.75rem, 4vw, 2.5rem)" }}>
          Build your financial flight plan
        </Heading>

        <Text
          as="p"
          size="large"
          style={{ color: "var(--fgColor-muted)", maxWidth: "52ch" }}
        >
          Mission Control needs to understand how you want your money allocated
          and what you&apos;re working toward. We&apos;ll set up your spending
          buckets, monthly targets, and financial goals &mdash; then you&apos;re
          cleared for launch.
        </Text>

        <div className={styles.welcomeCards}>
          {previewItems.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className={styles.miniCard}>
                <span className={styles.miniIcon}>
                  <Icon size={18} />
                </span>
                <Text weight="semibold">{item.title}</Text>
                <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
                  {item.body}
                </Text>
              </div>
            );
          })}
        </div>

        <div
          style={{
            display: "flex",
            gap: "0.75rem",
            flexWrap: "wrap",
            justifyContent: "center",
            marginTop: "0.5rem",
          }}
        >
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

        <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
          Takes about 3 minutes. You can change everything later.
        </Text>
      </div>
    </div>
  );
}
