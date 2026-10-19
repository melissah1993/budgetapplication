"use client";

import { useRef } from "react";
import { Button, Flash, Heading, Text } from "@primer/react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  FileIcon,
  UploadIcon,
} from "@primer/octicons-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Eyebrow } from "@/components/ui/eyebrow";
import {
  MAX_FILE_BYTES,
  draftFromText,
  failedDraft,
  readinessProblems,
  type OnboardingAccount,
  type StatementDraft,
} from "@/features/onboarding";
import { StatementCard } from "./statement-card";
import styles from "./import.module.css";
import setupStyles from "../setup.module.css";

interface StatementsStepProps {
  accounts: OnboardingAccount[];
  drafts: StatementDraft[];
  onChange: (drafts: StatementDraft[]) => void;
  onBack: () => void;
  onContinue: () => void;
  /** Reading the statements for the next step failed. */
  error?: string | null;
}

let fileCounter = 0;

/**
 * §5 step 4. Files are read here, in the browser, and kept in memory only —
 * never uploaded, never saved to browser storage (privacy-architecture.md §3).
 */
export function StatementsStep({
  accounts,
  drafts,
  onChange,
  onBack,
  onContinue,
  error,
}: StatementsStepProps) {
  const input = useRef<HTMLInputElement>(null);
  const ready =
    drafts.length > 0 && drafts.every((d) => readinessProblems(d).length === 0);

  async function addFiles(files: FileList | null) {
    if (!files) return;
    const added: StatementDraft[] = [];
    for (const file of Array.from(files)) {
      fileCounter += 1;
      const id = `statement-${fileCounter}`;
      // Refused before reading: a large file never enters memory.
      if (file.size > MAX_FILE_BYTES) {
        added.push(failedDraft(id, file.name, "too_large"));
        continue;
      }
      added.push(draftFromText(id, file.name, await file.text()));
    }
    onChange([...drafts, ...added]);
    if (input.current) input.current.value = "";
  }

  return (
    <div className={setupStyles.stepEnter}>
      <div className={setupStyles.stepHead}>
        <Eyebrow>Import statements</Eyebrow>
        <Heading as="h1" className={setupStyles.stepTitle}>
          Add statements
        </Heading>
        <Text as="p" className={setupStyles.stepLede}>
          Export each account&apos;s recent transactions as CSV — three months
          or more gives the best suggestions. Files are read on this device and
          not uploaded.
        </Text>
      </div>

      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        multiple
        hidden
        aria-label="Statement files"
        onChange={(e) => void addFiles(e.target.files)}
      />

      {drafts.length === 0 ? (
        <EmptyState
          variant="outlined"
          icon={FileIcon}
          title="No statements yet"
          description="Choose one CSV file per account."
          action={
            <Button
              leadingVisual={UploadIcon}
              onClick={() => input.current?.click()}
            >
              Choose files
            </Button>
          }
        />
      ) : (
        <div className={styles.statementList}>
          {drafts.map((draft) => (
            <StatementCard
              key={draft.id}
              draft={draft}
              accounts={accounts}
              onChange={(next) =>
                onChange(drafts.map((d) => (d.id === draft.id ? next : d)))
              }
              onRemove={() => onChange(drafts.filter((d) => d.id !== draft.id))}
            />
          ))}
          <Button
            variant="invisible"
            leadingVisual={UploadIcon}
            onClick={() => input.current?.click()}
            className={styles.addButton}
          >
            Add another file
          </Button>
        </div>
      )}

      {error ? (
        <Flash variant="danger" className={styles.flash}>
          {error}
        </Flash>
      ) : null}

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
          onClick={onContinue}
          disabled={!ready}
        >
          Check transactions
        </Button>
      </div>
    </div>
  );
}
