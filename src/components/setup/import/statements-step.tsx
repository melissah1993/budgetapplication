"use client";

import { useRef, useState } from "react";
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
  PDF_MAX_BYTES,
  draftFromPdf,
  draftFromText,
  failedDraft,
  readinessProblems,
  type OnboardingAccount,
  type StatementDraft,
} from "@/features/onboarding";
import { readPdfInBrowser } from "@/lib/pdf/read-pdf-in-browser";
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

function isPdf(file: File): boolean {
  return (
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
  );
}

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
  const [reading, setReading] = useState(false);
  const ready =
    drafts.length > 0 && drafts.every((d) => readinessProblems(d).length === 0);

  async function addFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const chosen = Array.from(files);
    if (input.current) input.current.value = "";
    setReading(true);
    const added: StatementDraft[] = [];
    try {
      for (const file of chosen) {
        fileCounter += 1;
        const id = `statement-${fileCounter}`;
        const pdf = isPdf(file);
        // Refused before reading: a large file never enters memory.
        if (file.size > (pdf ? PDF_MAX_BYTES : MAX_FILE_BYTES)) {
          added.push(
            pdf
              ? failedDraft(id, file.name, "pdf_too_large", "pdf")
              : failedDraft(id, file.name, "too_large"),
          );
          continue;
        }
        added.push(
          pdf
            ? draftFromPdf(id, file.name, await readPdfInBrowser(file))
            : draftFromText(id, file.name, await file.text()),
        );
      }
    } finally {
      setReading(false);
    }
    onChange([...drafts, ...added]);
  }

  return (
    <div className={setupStyles.stepEnter}>
      <div className={setupStyles.stepHead}>
        <Eyebrow>Import statements</Eyebrow>
        <Heading as="h1" className={setupStyles.stepTitle}>
          Add statements
        </Heading>
        <Text as="p" className={setupStyles.stepLede}>
          Choose each account&apos;s recent statements as CSV or PDF — three
          months or more gives the best suggestions. CSV reads most reliably.
          Files are read on this device and not uploaded.
        </Text>
      </div>

      <input
        ref={input}
        type="file"
        accept=".csv,text/csv,.pdf,application/pdf"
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
          description="Choose one CSV or PDF statement per account."
          action={
            <Button
              leadingVisual={UploadIcon}
              onClick={() => input.current?.click()}
              loading={reading}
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
            loading={reading}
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
          disabled={!ready || reading}
        >
          Check transactions
        </Button>
      </div>
    </div>
  );
}
