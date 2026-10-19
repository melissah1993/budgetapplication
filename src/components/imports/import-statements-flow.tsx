"use client";

import { useMemo, useRef, useState } from "react";
import { CheckStep } from "@/components/setup/import/check-step";
import { lookUpExisting } from "@/components/setup/import/look-up-existing";
import { StatementsStep } from "@/components/setup/import/statements-step";
import {
  NO_CHOICES,
  analyzeStatements,
  classifierAccounts,
  commitBatch,
  decide,
  plural,
  prepareStatements,
  type OnboardingAccount,
  type PreparedStatements,
  type ReviewChoices,
  type StatementDraft,
} from "@/features/onboarding";
import { commitImportAction } from "@/server/actions/imports";
import type { CategorizationRule } from "@/types/finance";

interface ImportStatementsFlowProps {
  accounts: OnboardingAccount[];
  /** The user's saved categorization rules; they file rows into buckets. */
  rules: CategorizationRule[];
  onCancel: () => void;
  onSaved: (inserted: number, skipped: number) => void;
}

/**
 * Importing statements after onboarding (ONB-14): the same pipeline as
 * setup — read and map in the browser, check, then save — without a plan.
 * Statement data lives in this component's state only.
 */
export function ImportStatementsFlow({
  accounts,
  rules,
  onCancel,
  onSaved,
}: ImportStatementsFlowProps) {
  const [stage, setStage] = useState<"statements" | "check">("statements");
  const [drafts, setDrafts] = useState<StatementDraft[]>([]);
  const [prepared, setPrepared] = useState<PreparedStatements | null>(null);
  const [choices, setChoices] = useState<ReviewChoices>(NO_CHOICES);
  const [readFailed, setReadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const run = useRef(0);
  const classifier = useMemo(() => classifierAccounts(accounts), [accounts]);

  const analysis = useMemo(
    () =>
      prepared ? analyzeStatements(prepared, classifier, choices, rules) : null,
    [prepared, classifier, choices, rules],
  );

  async function read() {
    const id = ++run.current;
    setReadFailed(false);
    setPrepared(null);
    setStage("check");
    try {
      const result = await prepareStatements(drafts, lookUpExisting);
      if (run.current === id) setPrepared(result);
    } catch {
      if (run.current === id) {
        setReadFailed(true);
        setStage("statements");
      }
    }
  }

  async function save() {
    if (!prepared || !analysis || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await commitImportAction(
        commitBatch(prepared, analysis, choices),
      );
      if (result.ok) {
        onSaved(result.inserted, result.skipped);
        return;
      }
      setSaveError(result.error);
    } catch {
      setSaveError(
        "Could not save the import. Nothing was changed — please try again.",
      );
    }
    setSaving(false);
  }

  if (stage === "statements") {
    return (
      <StatementsStep
        accounts={accounts}
        drafts={drafts}
        onChange={(next) => {
          setDrafts(next);
          setPrepared(null);
        }}
        onBack={onCancel}
        onContinue={() => void read()}
        error={
          readFailed
            ? "These statements couldn't be read. Nothing was saved. Check each one and try again."
            : null
        }
      />
    );
  }

  const count = analysis?.rows.length ?? 0;
  return (
    <CheckStep
      accounts={accounts}
      prepared={prepared}
      analysis={analysis}
      statementCount={drafts.length}
      onDecide={(item, decision, options) =>
        analysis &&
        setChoices((current) =>
          decide(current, analysis.queue, item, decision, options),
        )
      }
      onBack={() => {
        run.current += 1;
        setSaveError(null);
        setStage("statements");
      }}
      onContinue={() => void save()}
      continueLabel={`Save ${plural(count, "transaction", "transactions")}`}
      continuing={saving}
      error={saveError}
    />
  );
}
