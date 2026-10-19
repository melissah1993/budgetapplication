"use client";

import { useId } from "react";
import { Button, FormControl, Select, TextInput } from "@primer/react";
import { TrashIcon } from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { FinancialMetric } from "@/components/ui/financial-metric";
import { StatusBadge } from "@/components/ui/status-badge";
import type { CategoryKey } from "@/domain/categorization/categories";
import type { CategorizedTransaction } from "@/domain/categorization/categorize";
import type { OneTimeItem } from "@/domain/plan-suggestions/observed";
import { categorySuggestionKey } from "@/domain/plan-suggestions/suggest";
import type {
  CategorySuggestion,
  PlanBucketType,
  SuggestedBucket,
  SuggestionKey,
} from "@/domain/plan-suggestions/suggest";
import {
  CONFIDENCE_LABELS,
  CONFIDENCE_STATUS,
  PLAN_BUCKET_TYPE_LABELS,
  formatMoney,
  formatMonthRange,
  merchantsIn,
  monthsLine,
  ruleExplanation,
} from "@/features/onboarding";
import { formatIsoDate } from "@/lib/dates/format";
import { AmountField } from "./amount-field";
import { MerchantCategories } from "./merchant-categories";
import styles from "./import.module.css";

const TYPES: PlanBucketType[] = [
  "essential",
  "discretionary",
  "savings",
  "debt",
];

interface SuggestionCardProps {
  bucket: SuggestedBucket;
  categories: CategorySuggestion[];
  oneTimeItems: OneTimeItem[];
  completeMonths: string[];
  /** Other buckets in the plan, to combine with. */
  others: Array<{ key: SuggestionKey; name: string }>;
  rows: readonly CategorizedTransaction[];
  remember: Record<string, CategoryKey>;
  onRename: (name: string) => void;
  onType: (type: PlanBucketType) => void;
  onAmount: (cents: bigint | null) => void;
  onUseSuggested: () => void;
  onMergeInto: (target: SuggestionKey) => void;
  onSeparate: (category: CategoryKey) => void;
  onRemove: () => void;
  onIncludeOneTime: (key: string, include: boolean) => void;
  onMoveMerchant: (
    merchantKey: string,
    from: CategoryKey,
    to: CategoryKey,
    remember: boolean,
  ) => void;
}

/**
 * One suggested bucket (§5 step 7): observed and suggested side by side,
 * the amount the plan holds, its confidence, and why.
 */
export function SuggestionCard({
  bucket,
  categories,
  oneTimeItems,
  completeMonths,
  others,
  rows,
  remember,
  onRename,
  onType,
  onAmount,
  onUseSuggested,
  onMergeInto,
  onSeparate,
  onRemove,
  onIncludeOneTime,
  onMoveMerchant,
}: SuggestionCardProps) {
  const id = useId();
  const n = completeMonths.length;
  const custom = bucket.categoryKeys.length === 0;

  return (
    <Card
      as="li"
      aria-label={bucket.name || "Untitled bucket"}
      className={styles.suggestion}
    >
      <div className={styles.suggestionHead}>
        <FormControl className={styles.suggestionName}>
          <FormControl.Label visuallyHidden>Bucket name</FormControl.Label>
          <TextInput
            block
            value={bucket.name}
            onChange={(e) => onRename(e.target.value)}
          />
        </FormControl>
        {bucket.confidence ? (
          <StatusBadge status={CONFIDENCE_STATUS[bucket.confidence]}>
            {CONFIDENCE_LABELS[bucket.confidence]}
          </StatusBadge>
        ) : null}
      </div>

      <div className={styles.suggestionFigures}>
        <div className={styles.figure}>
          <span className={styles.metricLabel}>
            {n > 0
              ? `You spent, average of ${n} ${n === 1 ? "month" : "months"}`
              : "You spent"}
          </span>
          <FinancialMetric as="span" size="small">
            {bucket.observedAverageCents === null
              ? "—"
              : formatMoney(bucket.observedAverageCents)}
          </FinancialMetric>
        </div>
        <div className={styles.figure}>
          <span className={styles.metricLabel}>Suggested</span>
          <FinancialMetric as="span" size="small">
            {bucket.suggestedCents === null
              ? "—"
              : formatMoney(bucket.suggestedCents)}
          </FinancialMetric>
        </div>
        <div className={styles.figureInput}>
          <AmountField
            label="In your plan, a month"
            cents={bucket.amountCents}
            onChange={onAmount}
            caption={
              bucket.amountCents === null
                ? "Enter an amount."
                : bucket.amountSetByUser
                  ? "Your amount."
                  : "The suggested amount. Change it if you like."
            }
          />
          {bucket.amountSetByUser && bucket.suggestedCents !== null ? (
            <Button size="small" variant="invisible" onClick={onUseSuggested}>
              Use suggested
            </Button>
          ) : null}
        </div>
      </div>

      <div className={styles.fieldGrid}>
        <FormControl>
          <FormControl.Label htmlFor={`${id}-type`}>Type</FormControl.Label>
          <Select
            block
            id={`${id}-type`}
            value={bucket.bucketType}
            onChange={(e) => onType(e.target.value as PlanBucketType)}
          >
            {TYPES.map((type) => (
              <Select.Option key={type} value={type}>
                {PLAN_BUCKET_TYPE_LABELS[type]}
              </Select.Option>
            ))}
          </Select>
        </FormControl>
        {others.length > 0 ? (
          <FormControl>
            <FormControl.Label htmlFor={`${id}-merge`}>
              Combine into another bucket
            </FormControl.Label>
            <Select
              block
              id={`${id}-merge`}
              value=""
              onChange={(e) => e.target.value && onMergeInto(e.target.value)}
            >
              <Select.Option value="">Keep separate</Select.Option>
              {others.map((other) => (
                <Select.Option key={other.key} value={other.key}>
                  {other.name || "Untitled bucket"}
                </Select.Option>
              ))}
            </Select>
          </FormControl>
        ) : null}
      </div>

      <details className={styles.disclosure}>
        <summary>Why this amount</summary>
        <div className={styles.why}>
          {custom ? (
            <p className={styles.summary}>
              A bucket you added. No spending is assigned to it, so its amount
              is yours to set.
            </p>
          ) : n === 0 ? (
            <p className={styles.summary}>
              No complete month, so nothing is suggested. Enter your own amount.
            </p>
          ) : (
            <p className={styles.summary}>
              Based on {formatMonthRange(completeMonths)}.
            </p>
          )}
          {categories.map((category) => {
            const rule = ruleExplanation(category);
            return (
              <div key={category.categoryKey} className={styles.whyCategory}>
                <div className={styles.sectionHead}>
                  <span className={styles.accountName}>{category.label}</span>
                  {bucket.categoryKeys.length > 1 &&
                  categorySuggestionKey(category.categoryKey) !== bucket.key ? (
                    <Button
                      size="small"
                      variant="invisible"
                      onClick={() => onSeparate(category.categoryKey)}
                    >
                      Make it its own bucket
                    </Button>
                  ) : null}
                </div>
                {category.observed ? (
                  <span className={styles.accountMeta}>
                    {monthsLine(category.observed.months)}
                    {category.suggestedCents !== null
                      ? ` → suggested ${formatMoney(category.suggestedCents)}`
                      : ""}
                  </span>
                ) : null}
                {rule ? <p className={styles.summary}>{rule}</p> : null}
                {category.observed &&
                category.observed.creditMonths.length > 0 ? (
                  <p className={styles.summary}>
                    Refunds were more than spending in{" "}
                    {category.observed.creditMonths.length === 1
                      ? "one month"
                      : `${category.observed.creditMonths.length} months`}
                    , counted as $0.
                  </p>
                ) : null}
                {category.categoryKey !== "savings" ? (
                  <MerchantCategories
                    merchants={merchantsIn(
                      rows,
                      category.categoryKey,
                      completeMonths,
                      remember,
                    )}
                    categoryKey={category.categoryKey}
                    onMove={(merchant, to, keep) =>
                      onMoveMerchant(merchant, category.categoryKey, to, keep)
                    }
                  />
                ) : null}
              </div>
            );
          })}
          {oneTimeItems.length > 0 ? (
            <div className={styles.whyCategory}>
              <span className={styles.accountName}>One-time purchases</span>
              <ul className={styles.oneTimeList}>
                {oneTimeItems.map((item) => (
                  <li key={item.key} className={styles.oneTimeRow}>
                    <span>
                      {item.merchantDisplay}, {formatIsoDate(item.occurredOn)},{" "}
                      {formatMoney(item.amountCents)} —{" "}
                      {item.included ? "counted" : "set aside, not counted"}
                    </span>
                    <Button
                      size="small"
                      variant="invisible"
                      onClick={() => onIncludeOneTime(item.key, !item.included)}
                    >
                      {item.included ? "Set it aside" : "Count it"}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </details>

      <div className={styles.suggestionActions}>
        <Button
          size="small"
          variant="invisible"
          leadingVisual={TrashIcon}
          onClick={onRemove}
        >
          Remove from plan
        </Button>
      </div>
    </Card>
  );
}
