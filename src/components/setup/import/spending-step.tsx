"use client";

import { Button, Flash, Heading, Text } from "@primer/react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  GraphIcon,
} from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Eyebrow } from "@/components/ui/eyebrow";
import { FinancialMetric } from "@/components/ui/financial-metric";
import type { CategoryKey } from "@/domain/categorization/categories";
import type { CategorizedTransaction } from "@/domain/categorization/categorize";
import {
  completeMonthsLabel,
  excludedLines,
  formatMoney,
  formatMonth,
  formatMonthRange,
  merchantsIn,
  monthsLine,
  type SpendingSummary,
} from "@/features/onboarding";
import { MerchantCategories } from "./merchant-categories";
import styles from "./import.module.css";
import setupStyles from "../setup.module.css";

interface SpendingStepProps {
  summary: SpendingSummary;
  rows: readonly CategorizedTransaction[];
  remember: Record<string, CategoryKey>;
  onMoveMerchant: (
    merchantKey: string,
    from: CategoryKey | null,
    to: CategoryKey,
    remember: boolean,
  ) => void;
  onFileUncategorized: () => void;
  onBack: () => void;
  onContinue: () => void;
}

/**
 * §5 step 6: what the statements show was spent. History only — no amount
 * here is a budget, and nothing is suggested yet.
 */
export function SpendingStep({
  summary,
  rows,
  remember,
  onMoveMerchant,
  onFileUncategorized,
  onBack,
  onContinue,
}: SpendingStepProps) {
  const months = summary.completeMonths;
  const n = months.length;
  const excluded = excludedLines(summary.excluded);
  const uncategorized = merchantsIn(rows, null, months, remember);

  return (
    <div className={setupStyles.stepEnter}>
      <div className={setupStyles.stepHead}>
        <Eyebrow>Import statements</Eyebrow>
        <Heading as="h1" className={setupStyles.stepTitle}>
          Your spending
        </Heading>
        <Text as="p" className={setupStyles.stepLede}>
          {n > 0
            ? `What you spent in ${completeMonthsLabel(n)}, ${formatMonthRange(months)}. This is history, not a budget. Move a merchant if it's in the wrong category.`
            : "What your statements show was spent. This is history, not a budget."}
        </Text>
      </div>

      {n === 0 ? (
        <EmptyState
          variant="outlined"
          icon={GraphIcon}
          title="No complete month"
          description="No month is covered from start to end by every statement, so there are no monthly figures to show. You can still continue and enter your own amounts, or go back and add statements that cover whole months."
        />
      ) : (
        <>
          {summary.groups.map((group) => (
            <section
              key={group.id}
              className={styles.section}
              aria-labelledby={`group-${group.id}`}
            >
              <div className={styles.sectionHead}>
                <Heading
                  as="h2"
                  id={`group-${group.id}`}
                  className={styles.sectionTitle}
                >
                  {group.label}
                </Heading>
                <span className={styles.accountMeta}>
                  Average {formatMoney(group.averageCents)} a month
                </span>
              </div>
              <Card padding="none">
                <ul className={styles.accountList}>
                  {group.rows.map((row) => (
                    <li key={row.categoryKey} className={styles.spendRow}>
                      <div className={styles.spendMain}>
                        <span className={styles.accountName}>{row.label}</span>
                        <span className={styles.accountMeta}>
                          {monthsLine(row.months)}
                        </span>
                        <details className={styles.disclosure}>
                          <summary>Merchants</summary>
                          <MerchantCategories
                            merchants={merchantsIn(
                              rows,
                              row.categoryKey,
                              months,
                              remember,
                            )}
                            categoryKey={row.categoryKey}
                            onMove={(merchant, to, keep) =>
                              onMoveMerchant(
                                merchant,
                                row.categoryKey,
                                to,
                                keep,
                              )
                            }
                          />
                        </details>
                      </div>
                      <div className={styles.spendAmount}>
                        <span className={styles.metricLabel}>
                          Average of {n} {n === 1 ? "month" : "months"}
                        </span>
                        <FinancialMetric as="span" size="small">
                          {formatMoney(row.averageCents)}
                        </FinancialMetric>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          ))}

          {summary.uncategorizedAverageCents !== null &&
          summary.uncategorizedAverageCents > 0n ? (
            <section className={styles.section} aria-labelledby="group-none">
              <div className={styles.sectionHead}>
                <Heading
                  as="h2"
                  id="group-none"
                  className={styles.sectionTitle}
                >
                  No category yet
                </Heading>
                <span className={styles.accountMeta}>
                  Average {formatMoney(summary.uncategorizedAverageCents)} a
                  month
                </span>
              </div>
              <Card>
                <p className={styles.summary}>
                  Not suggested until it has a category. Choose one per
                  merchant, or file it all under Miscellaneous.
                </p>
                <MerchantCategories
                  merchants={uncategorized}
                  categoryKey={null}
                  onMove={(merchant, to, keep) =>
                    onMoveMerchant(merchant, null, to, keep)
                  }
                />
                <Button size="small" onClick={onFileUncategorized}>
                  Add all to Miscellaneous
                </Button>
              </Card>
            </section>
          ) : null}

          {summary.savingsAverageCents !== null ? (
            <section className={styles.section} aria-labelledby="group-savings">
              <Heading
                as="h2"
                id="group-savings"
                className={styles.sectionTitle}
              >
                Savings
              </Heading>
              <Card className={styles.spendRow}>
                <span>
                  {summary.savingsAverageCents >= 0n
                    ? "Moved into savings, net"
                    : "Taken out of savings, net"}
                </span>
                <FinancialMetric as="span" size="small">
                  {formatMoney(
                    summary.savingsAverageCents >= 0n
                      ? summary.savingsAverageCents
                      : -summary.savingsAverageCents,
                  )}{" "}
                  a month
                </FinancialMetric>
              </Card>
            </section>
          ) : null}
        </>
      )}

      {excluded.length > 0 ? (
        <Card variant="subtle" className={styles.reconcile}>
          <span className={styles.groupLabel}>
            Not counted as spending{n > 0 ? ", in the complete months" : ""}
          </span>
          <ul className={styles.consentList}>
            {excluded.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Card>
      ) : null}
      {summary.partialMonths.length > 0 ? (
        <Flash className={styles.flash}>
          Partial months aren&apos;t averaged:{" "}
          {summary.partialMonths.map(formatMonth).join(", ")}.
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
        >
          See suggested plan
        </Button>
      </div>
    </div>
  );
}
