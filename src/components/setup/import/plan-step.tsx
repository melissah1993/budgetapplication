"use client";

import { useState } from "react";
import {
  Button,
  Flash,
  FormControl,
  Heading,
  Select,
  Text,
  TextInput,
} from "@primer/react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  PlusIcon,
} from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { FinancialMetric } from "@/components/ui/financial-metric";
import type { CategoryKey } from "@/domain/categorization/categories";
import type { CategorizedTransaction } from "@/domain/categorization/categorize";
import {
  mergeSuggestions,
  removeSuggestion,
  restoreSuggestion,
  splitSuggestion,
  categorySuggestionKey,
  type PlanBucketType,
  type PlanOverrides,
  type PlanSuggestions,
  type SuggestionKey,
} from "@/domain/plan-suggestions/suggest";
import type { BillSuggestion } from "@/domain/plan-suggestions/suggest-bills";
import {
  PLAN_BUCKET_TYPE_LABELS,
  PLAN_PROBLEM_MESSAGES,
  acknowledgmentKey,
  completeMonthsLabel,
  formatMoney,
  formatMonthRange,
  payScheduleOptIn,
  planProblems,
  warningMessage,
  type BillChoice,
  type IncomeDraft,
} from "@/features/onboarding";
import { BillsPanel } from "./bills-panel";
import { IncomePanel } from "./income-panel";
import { SuggestionCard } from "./suggestion-card";
import styles from "./import.module.css";
import setupStyles from "../setup.module.css";

interface PlanStepProps {
  plan: PlanSuggestions;
  overrides: PlanOverrides;
  onOverridesChange: (overrides: PlanOverrides) => void;
  rows: readonly CategorizedTransaction[];
  remember: Record<string, CategoryKey>;
  onMoveMerchant: (
    merchantKey: string,
    from: CategoryKey,
    to: CategoryKey,
    remember: boolean,
  ) => void;
  income: IncomeDraft;
  onIncomeChange: (income: IncomeDraft) => void;
  acknowledged: string | null;
  onAcknowledge: (key: string | null) => void;
  accountName: (accountId: string) => string;
  bills?: readonly BillSuggestion[];
  billChoices?: Readonly<Record<string, BillChoice>>;
  onBillChoicesChange?: (choices: Record<string, BillChoice>) => void;
  onBack: () => void;
  onContinue: () => void;
}

function nextAddedKey(overrides: PlanOverrides): SuggestionKey {
  const used = new Set([
    ...(overrides.added ?? []),
    ...Object.values(overrides.categoryToBucket ?? {}),
  ]);
  let n = 1;
  while (used.has(`added-${n}`)) n += 1;
  return `added-${n}`;
}

/**
 * §5 step 7: suggested buckets the user edits and approves. Every change is
 * an override on the derived result (§6.8), so recategorizing recomputes
 * the figures without losing the user's amounts.
 */
export function PlanStep({
  plan,
  overrides,
  onOverridesChange,
  rows,
  remember,
  onMoveMerchant,
  income,
  onIncomeChange,
  acknowledged,
  onAcknowledge,
  accountName,
  bills = [],
  billChoices = {},
  onBillChoicesChange = () => {},
  onBack,
  onContinue,
}: PlanStepProps) {
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<PlanBucketType>("discretionary");
  const n = plan.completeMonths.length;
  const problems = planProblems(
    plan,
    acknowledged,
    payScheduleOptIn(income).status === "incomplete",
  );
  const ackKey = acknowledgmentKey(plan.validation);
  const set = (next: PlanOverrides) => onOverridesChange(next);
  const categoryByKey = new Map(plan.categories.map((c) => [c.categoryKey, c]));
  const categorizedPct = Math.max(
    0,
    100 - Math.round(plan.uncategorizedShareBp / 100),
  );

  function setRecord<T>(
    field: "names" | "types" | "amounts",
    key: SuggestionKey,
    value: T | undefined,
  ) {
    const record = { ...(overrides[field] as Record<string, T> | undefined) };
    if (value === undefined) delete record[key];
    else record[key] = value;
    set({ ...overrides, [field]: record });
  }

  function addBucket() {
    const key = nextAddedKey(overrides);
    set({
      ...overrides,
      added: [...(overrides.added ?? []), key],
      names: { ...overrides.names, [key]: newName.trim() || "New bucket" },
      types: { ...overrides.types, [key]: newType },
    });
    setNewName("");
  }

  return (
    <div className={setupStyles.stepEnter}>
      <div className={setupStyles.stepHead}>
        <Eyebrow>Import statements</Eyebrow>
        <Heading as="h1" className={setupStyles.stepTitle}>
          Suggested plan
        </Heading>
        <Text as="p" className={setupStyles.stepLede}>
          {n > 0
            ? `Based on ${completeMonthsLabel(n)} (${formatMonthRange(plan.completeMonths)}); ${categorizedPct}% of spending categorized. Suggestions come from what you spent. Change any amount; nothing is saved until you approve the plan.`
            : "There is no complete month to suggest amounts from. The categories found are listed; enter an amount for each bucket you keep."}
        </Text>
      </div>

      {plan.warnings.length > 0 ? (
        <Flash variant="warning" className={styles.flash}>
          <ul className={styles.flashList}>
            {plan.warnings.map((warning, index) => (
              <li key={`${warning.code}-${index}`}>
                {warningMessage(warning, accountName)}
              </li>
            ))}
          </ul>
        </Flash>
      ) : null}

      <div className={styles.planLayout}>
        <div className={styles.planMain}>
          <ul
            className={styles.suggestionList}
            aria-label="Buckets in your plan"
          >
            {plan.buckets.map((bucket) => (
              <SuggestionCard
                key={bucket.key}
                bucket={bucket}
                categories={bucket.categoryKeys.flatMap((key) => {
                  const category = categoryByKey.get(key);
                  return category ? [category] : [];
                })}
                oneTimeItems={plan.oneTimeItems.filter((item) =>
                  bucket.categoryKeys.includes(item.categoryKey),
                )}
                completeMonths={plan.completeMonths}
                others={plan.buckets
                  .filter((other) => other.key !== bucket.key)
                  .map((other) => ({ key: other.key, name: other.name }))}
                rows={rows}
                remember={remember}
                onRename={(name) => setRecord("names", bucket.key, name)}
                onType={(type) => setRecord("types", bucket.key, type)}
                onAmount={(cents) =>
                  setRecord("amounts", bucket.key, cents ?? undefined)
                }
                onUseSuggested={() =>
                  setRecord("amounts", bucket.key, undefined)
                }
                onMergeInto={(target) =>
                  set(mergeSuggestions(plan, overrides, target, bucket.key))
                }
                onSeparate={(category) =>
                  set(
                    splitSuggestion(
                      overrides,
                      [category],
                      categorySuggestionKey(category),
                    ),
                  )
                }
                onRemove={() => set(removeSuggestion(overrides, bucket.key))}
                onIncludeOneTime={(key, include) => {
                  const keys = new Set(overrides.includeOneTime ?? []);
                  if (include) keys.add(key);
                  else keys.delete(key);
                  set({ ...overrides, includeOneTime: [...keys].sort() });
                }}
                onMoveMerchant={onMoveMerchant}
              />
            ))}
          </ul>

          {plan.uncategorizedAverageCents !== null &&
          plan.uncategorizedAverageCents > 0n ? (
            <Card variant="subtle" className={styles.reconcile}>
              <span className={styles.groupLabel}>No category yet</span>
              <p className={styles.summary}>
                You spent an average of{" "}
                {formatMoney(plan.uncategorizedAverageCents)} a month with no
                category. It isn&apos;t suggested: categorize it on Your
                spending, or add it to Miscellaneous there.
              </p>
            </Card>
          ) : null}

          <Card className={styles.addBucket}>
            <span className={styles.groupLabel}>Add a bucket</span>
            <div className={styles.fieldGrid}>
              <FormControl>
                <FormControl.Label>Name</FormControl.Label>
                <TextInput
                  block
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </FormControl>
              <FormControl>
                <FormControl.Label>Type</FormControl.Label>
                <Select
                  block
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as PlanBucketType)}
                >
                  {(
                    Object.keys(PLAN_BUCKET_TYPE_LABELS) as PlanBucketType[]
                  ).map((type) => (
                    <Select.Option key={type} value={type}>
                      {PLAN_BUCKET_TYPE_LABELS[type]}
                    </Select.Option>
                  ))}
                </Select>
              </FormControl>
            </div>
            <div>
              <Button leadingVisual={PlusIcon} onClick={addBucket}>
                Add bucket
              </Button>
            </div>
          </Card>

          {plan.notInPlan.length > 0 ? (
            <section className={styles.section} aria-labelledby="not-in-plan">
              <Heading as="h2" id="not-in-plan" className={styles.sectionTitle}>
                Not in your plan
              </Heading>
              <Card padding="none">
                <ul className={styles.accountList}>
                  {plan.notInPlan.map((bucket) => (
                    <li key={bucket.key} className={styles.accountRow}>
                      <div className={styles.merchantWhat}>
                        <span className={styles.accountName}>
                          {bucket.name || "Untitled bucket"}
                        </span>
                        <span className={styles.accountMeta}>
                          {bucket.observedAverageCents === null
                            ? "No spending in complete months"
                            : `You spent ${formatMoney(bucket.observedAverageCents)} a month on average`}
                        </span>
                      </div>
                      <Button
                        size="small"
                        onClick={() =>
                          set(restoreSuggestion(overrides, bucket.key))
                        }
                      >
                        Add back
                      </Button>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          ) : null}

          <BillsPanel
            bills={bills}
            choices={billChoices}
            onChoicesChange={onBillChoicesChange}
          />
        </div>

        <div className={styles.planSide}>
          <IncomePanel
            income={income}
            validation={plan.validation}
            acknowledged={ackKey !== null && acknowledged === ackKey}
            onIncomeChange={onIncomeChange}
            onAcknowledge={(yes) => onAcknowledge(yes ? ackKey : null)}
          />
          <Card variant="subtle" className={styles.planTotal}>
            <span className={styles.metricLabel}>Planned a month</span>
            <FinancialMetric size="medium">
              {formatMoney(
                plan.buckets.reduce(
                  (sum, b) => sum + (b.amountCents ?? 0n),
                  0n,
                ),
              )}
            </FinancialMetric>
            <span className={styles.accountMeta}>
              Amounts are in US dollars.
            </span>
          </Card>
        </div>
      </div>

      {problems.length > 0 ? (
        <ul className={styles.problems} aria-label="Still to do">
          {problems.map((problem) => (
            <li key={problem}>{PLAN_PROBLEM_MESSAGES[problem]}</li>
          ))}
        </ul>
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
          disabled={problems.length > 0}
        >
          Continue to goals
        </Button>
      </div>
    </div>
  );
}
