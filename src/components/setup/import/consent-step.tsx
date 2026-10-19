"use client";

import { Button, Heading, Text } from "@primer/react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ShieldCheckIcon,
} from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { CONSENT_POINTS } from "@/features/onboarding";
import styles from "./import.module.css";
import setupStyles from "../setup.module.css";

interface ConsentStepProps {
  onAgree: () => void;
  onBack: () => void;
}

/** §5 step 2: what is kept, in plain language, before any file is chosen. */
export function ConsentStep({ onAgree, onBack }: ConsentStepProps) {
  return (
    <div className={setupStyles.stepEnter}>
      <div className={setupStyles.stepHead}>
        <Eyebrow>Import statements</Eyebrow>
        <Heading as="h1" className={setupStyles.stepTitle}>
          What we keep
        </Heading>
        <Text as="p" className={setupStyles.stepLede}>
          Read this before you choose any files.
        </Text>
      </div>

      <Card className={styles.consentCard}>
        <span className={styles.choiceIcon} aria-hidden="true">
          <ShieldCheckIcon size={20} />
        </span>
        <ul className={styles.consentList}>
          {CONSENT_POINTS.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </Card>

      <div className={setupStyles.navButtons}>
        <Button
          variant="invisible"
          leadingVisual={ArrowLeftIcon}
          onClick={onBack}
        >
          Back
        </Button>
        <Button
          variant="primary"
          trailingVisual={ArrowRightIcon}
          onClick={onAgree}
        >
          I understand
        </Button>
      </div>
    </div>
  );
}
