"use client";

import { Button, Heading, Text } from "@primer/react";
import { ArrowLeftIcon, FileIcon, PencilIcon } from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import styles from "./import.module.css";
import setupStyles from "../setup.module.css";

interface PathChoiceStepProps {
  onImport: () => void;
  onManual: () => void;
  onBack: () => void;
}

/** Statement-first onboarding §5 step 1: two equal choices. */
export function PathChoiceStep({
  onImport,
  onManual,
  onBack,
}: PathChoiceStepProps) {
  return (
    <div className={setupStyles.stepEnter}>
      <div className={setupStyles.stepHead}>
        <Eyebrow>Getting started</Eyebrow>
        <Heading as="h1" className={setupStyles.stepTitle}>
          Choose a starting point
        </Heading>
        <Text as="p" className={setupStyles.stepLede}>
          Either way you end with the same plan: buckets, monthly amounts, and
          goals you can change at any time.
        </Text>
      </div>

      <div className={styles.choiceGrid}>
        <Card className={styles.choiceCard}>
          <span className={styles.choiceIcon} aria-hidden="true">
            <FileIcon size={20} />
          </span>
          <Heading as="h2" className={styles.choiceTitle}>
            Import statements
          </Heading>
          <Text as="p" className={styles.choiceBody}>
            We&apos;ll suggest a plan from your recent spending. You review
            every suggestion before anything is saved.
          </Text>
          <span className={styles.choiceMeta}>
            About 10 minutes · Recommended
          </span>
          <Button variant="primary" onClick={onImport} block>
            Import statements
          </Button>
        </Card>

        <Card className={styles.choiceCard}>
          <span className={styles.choiceIcon} aria-hidden="true">
            <PencilIcon size={20} />
          </span>
          <Heading as="h2" className={styles.choiceTitle}>
            Set it up myself
          </Heading>
          <Text as="p" className={styles.choiceBody}>
            Start from common buckets and enter your own amounts.
          </Text>
          <span className={styles.choiceMeta}>About 3 minutes</span>
          <Button onClick={onManual} block>
            Set it up myself
          </Button>
        </Card>
      </div>

      <div className={setupStyles.navButtons}>
        <Button
          variant="invisible"
          leadingVisual={ArrowLeftIcon}
          onClick={onBack}
        >
          Back
        </Button>
      </div>
    </div>
  );
}
