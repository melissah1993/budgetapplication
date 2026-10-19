"use client";

import { useMemo, useRef, useState } from "react";
import { suggestPlan } from "@/domain/plan-suggestions/suggest";
import {
  analyzeStatements,
  categorizeUncategorized,
  classifierAccounts,
  commitBatch,
  decide,
  importedBuckets,
  importSummary,
  incomeInput,
  prepareStatements,
  recategorizeMerchant,
  spendingSummary,
  type ExistingHashesLookup,
  type ImportedBucket,
  type ImportSession,
  type ImportSummary,
  type OnboardingAccount,
} from "@/features/onboarding";
import {
  IMPORT_MAX_ROWS,
  type ImportBatchInput,
} from "@/lib/validation/import";
import { existingImportHashesAction } from "@/server/actions/imports";
import { CheckStep } from "./check-step";
import { ConsentStep } from "./consent-step";
import { ImportAccountsStep } from "./import-accounts-step";
import { PlanStep } from "./plan-step";
import { SpendingStep } from "./spending-step";
import { StatementsStep } from "./statements-step";

/** What the import path hands to setup when the user approves the plan. */
export interface ImportApproval {
  buckets: ImportedBucket[];
  batch: ImportBatchInput;
  summary: ImportSummary;
}

interface ImportFlowProps {
  accounts: OnboardingAccount[];
  /** Held by the wizard, in memory only, so Goals and Review can come back here. */
  session: ImportSession;
  onSessionChange: (update: (session: ImportSession) => ImportSession) => void;
  /** Back to choosing a starting point. */
  onExit: () => void;
  onApprove: (approval: ImportApproval) => void;
}

/**
 * Asks the server which hashes it already has, in chunks it accepts. Only
 * hashes and an account id leave the device (§2). A failure is reported,
 * not fatal: the save skips rows the ledger already has anyway.
 */
const lookUpExisting: ExistingHashesLookup = async (accountId, hashes) => {
  const found: string[] = [];
  try {
    for (let i = 0; i < hashes.length; i += IMPORT_MAX_ROWS) {
      const result = await existingImportHashesAction({
        accountId,
        hashes: hashes.slice(i, i + IMPORT_MAX_ROWS),
      });
      if (!result.ok) return null;
      found.push(...result.existing);
    }
    return found;
  } catch {
    return null;
  }
};

/**
 * The import path of setup (statement-onboarding.md §5, steps 1–7).
 * Statement data lives in the session the wizard holds in React state —
 * never in its session draft or any browser storage — so it is gone when
 * the tab closes ("Leaving and resuming").
 */
export function ImportFlow({
  accounts,
  session,
  onSessionChange: update,
  onExit,
  onApprove,
}: ImportFlowProps) {
  const run = useRef(0);
  const [readFailed, setReadFailed] = useState(false);
  const classifier = useMemo(() => classifierAccounts(accounts), [accounts]);
  const { stage, prepared, choices, overrides, income } = session;

  const analysis = useMemo(
    () => (prepared ? analyzeStatements(prepared, classifier, choices) : null),
    [prepared, classifier, choices],
  );
  const plan = useMemo(
    () =>
      prepared && analysis
        ? suggestPlan({
            rows: analysis.rows,
            accounts: classifier,
            coverage: prepared.coverage,
            overrides,
            income: incomeInput(income),
          })
        : null,
    [prepared, analysis, classifier, overrides, income],
  );

  const names = new Map(accounts.map((a) => [a.id.toLowerCase(), a.name]));
  const accountName = (id: string) =>
    names.get(id.toLowerCase()) ?? "An account";
  const go = (next: ImportSession["stage"]) => {
    setReadFailed(false);
    update((s) => ({ ...s, stage: next }));
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  };

  async function readStatements() {
    const id = ++run.current;
    setReadFailed(false);
    update((s) => ({ ...s, stage: "check", prepared: null }));
    try {
      const result = await prepareStatements(session.drafts, lookUpExisting);
      if (run.current === id) update((s) => ({ ...s, prepared: result }));
    } catch {
      if (run.current === id) setReadFailed(true);
    }
  }

  const moveMerchant = (
    merchantKey: string,
    from: Parameters<typeof recategorizeMerchant>[3],
    to: Parameters<typeof recategorizeMerchant>[4],
    remember: boolean,
  ) => {
    if (!analysis) return;
    update((s) => ({
      ...s,
      choices: recategorizeMerchant(
        s.choices,
        analysis.rows,
        merchantKey,
        from,
        to,
        remember,
      ),
    }));
  };

  if (stage === "consent") {
    return <ConsentStep onBack={onExit} onAgree={() => go("accounts")} />;
  }
  if (stage === "accounts") {
    return (
      <ImportAccountsStep
        accounts={accounts}
        onBack={() => go("consent")}
        onContinue={() => go("statements")}
      />
    );
  }
  if (stage === "statements" || readFailed) {
    return (
      <StatementsStep
        accounts={accounts}
        drafts={session.drafts}
        onChange={(drafts) => update((s) => ({ ...s, drafts, prepared: null }))}
        onBack={() => go("accounts")}
        onContinue={() => void readStatements()}
        error={
          readFailed
            ? "These statements couldn't be read. Nothing was saved. Check each one and try again."
            : null
        }
      />
    );
  }

  if (stage === "check" || !prepared || !analysis || !plan) {
    return (
      <CheckStep
        accounts={accounts}
        prepared={prepared}
        analysis={analysis}
        statementCount={session.drafts.length}
        onDecide={(item, decision, options) =>
          analysis &&
          update((s) => ({
            ...s,
            choices: decide(s.choices, analysis.queue, item, decision, options),
          }))
        }
        onBack={() => {
          run.current += 1;
          go("statements");
        }}
        onContinue={() => go("spending")}
      />
    );
  }

  if (stage === "spending") {
    return (
      <SpendingStep
        summary={spendingSummary(plan, analysis.rows)}
        rows={analysis.rows}
        remember={choices.remember}
        onMoveMerchant={moveMerchant}
        onFileUncategorized={() =>
          update((s) => ({
            ...s,
            choices: categorizeUncategorized(
              s.choices,
              analysis.rows,
              "miscellaneous",
            ),
          }))
        }
        onBack={() => go("check")}
        onContinue={() => go("plan")}
      />
    );
  }

  return (
    <PlanStep
      plan={plan}
      overrides={overrides}
      onOverridesChange={(next) => update((s) => ({ ...s, overrides: next }))}
      rows={analysis.rows}
      remember={choices.remember}
      onMoveMerchant={moveMerchant}
      income={income}
      onIncomeChange={(next) => update((s) => ({ ...s, income: next }))}
      acknowledged={session.acknowledged}
      onAcknowledge={(key) => update((s) => ({ ...s, acknowledged: key }))}
      accountName={accountName}
      onBack={() => go("spending")}
      onContinue={() =>
        onApprove({
          buckets: importedBuckets(plan),
          batch: commitBatch(prepared, analysis, choices),
          summary: importSummary(analysis),
        })
      }
    />
  );
}
