"use client";

import { useState } from "react";
import { Button, Heading, Text } from "@primer/react";
import { ArrowLeftIcon, ChecklistIcon } from "@primer/octicons-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Eyebrow } from "@/components/ui/eyebrow";
import {
  previewStatement,
  type OnboardingAccount,
  type StatementDraft,
} from "@/features/onboarding";
import { ConsentStep } from "./consent-step";
import { ImportAccountsStep } from "./import-accounts-step";
import { StatementsStep } from "./statements-step";
import setupStyles from "../setup.module.css";

type Stage = "consent" | "accounts" | "statements" | "check";

interface ImportFlowProps {
  accounts: OnboardingAccount[];
  /** Back to choosing a starting point. */
  onExit: () => void;
}

/**
 * The import path of setup (ONB-10 so far). Statement data lives in this
 * component's state only — not in the wizard's session draft — so it is
 * gone when the tab closes (statement-onboarding.md §5, "Leaving and resuming").
 */
export function ImportFlow({ accounts, onExit }: ImportFlowProps) {
  const [stage, setStage] = useState<Stage>("consent");
  const [drafts, setDrafts] = useState<StatementDraft[]>([]);

  if (stage === "consent") {
    return <ConsentStep onBack={onExit} onAgree={() => setStage("accounts")} />;
  }
  if (stage === "accounts") {
    return (
      <ImportAccountsStep
        accounts={accounts}
        onBack={() => setStage("consent")}
        onContinue={() => setStage("statements")}
      />
    );
  }
  if (stage === "statements") {
    return (
      <StatementsStep
        accounts={accounts}
        drafts={drafts}
        onChange={setDrafts}
        onBack={() => setStage("accounts")}
        onContinue={() => setStage("check")}
      />
    );
  }

  // Checking transactions is ONB-11; until then this says what was read.
  const rows = drafts.reduce(
    (sum, draft) =>
      sum + (previewStatement(draft).result?.transactions.length ?? 0),
    0,
  );
  return (
    <div className={setupStyles.stepEnter}>
      <div className={setupStyles.stepHead}>
        <Eyebrow>Import statements</Eyebrow>
        <Heading as="h1" className={setupStyles.stepTitle}>
          Check transactions
        </Heading>
        <Text as="p" className={setupStyles.stepLede}>
          {rows} transactions read from {drafts.length}{" "}
          {drafts.length === 1 ? "statement" : "statements"}.
        </Text>
      </div>
      <EmptyState
        variant="outlined"
        icon={ChecklistIcon}
        title="The next step isn't built yet"
        description="Reviewing transactions and suggested buckets comes next. Nothing has been saved."
      />
      <div className={setupStyles.navButtons}>
        <Button
          variant="invisible"
          leadingVisual={ArrowLeftIcon}
          onClick={() => setStage("statements")}
        >
          Back
        </Button>
      </div>
    </div>
  );
}
