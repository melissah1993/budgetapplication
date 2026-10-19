"use client";

import { FormControl, Heading, Radio, RadioGroup, Text } from "@primer/react";
import { FileIcon } from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { plural, type ImportSummary } from "@/features/onboarding";
import styles from "./import.module.css";

interface ImportedTransactionsProps {
  summary: ImportSummary;
  keep: boolean;
  onKeepChange: (keep: boolean) => void;
  disabled?: boolean;
}

/**
 * On Review: what the import saves, and D1's choice. Either way the files
 * themselves are never kept.
 */
export function ImportedTransactions({
  summary,
  keep,
  onKeepChange,
  disabled,
}: ImportedTransactionsProps) {
  const transactions = plural(
    summary.transactionCount,
    "transaction",
    "transactions",
  );
  const accounts = plural(summary.accountCount, "account", "accounts");

  return (
    <Card
      as="section"
      aria-labelledby="imported-heading"
      className={styles.imported}
    >
      <div className={styles.inlineHead}>
        <FileIcon size={16} />
        <Heading as="h2" variant="small" id="imported-heading">
          Imported transactions
        </Heading>
      </div>
      <Text as="p" className={styles.summary}>
        {keep
          ? `${transactions} from ${accounts} will be saved with your plan; the files are not kept.`
          : `Only the plan will be saved. The ${transactions} are used for setup only; the files are not kept.`}
        {keep && summary.needsReviewCount > 0
          ? ` ${summary.needsReviewCount.toLocaleString("en-US")} you didn't review ${summary.needsReviewCount === 1 ? "is" : "are"} saved as needing review.`
          : ""}
      </Text>
      <RadioGroup name="keep-transactions" disabled={disabled}>
        <RadioGroup.Label visuallyHidden>
          What to save from the statements
        </RadioGroup.Label>
        <FormControl>
          <Radio
            value="keep"
            checked={keep}
            onChange={() => onKeepChange(true)}
          />
          <FormControl.Label>
            Save the transactions with my plan
          </FormControl.Label>
          <FormControl.Caption>
            Your spending history starts with them. You can delete the import
            later.
          </FormControl.Caption>
        </FormControl>
        <FormControl>
          <Radio
            value="setup-only"
            checked={!keep}
            onChange={() => onKeepChange(false)}
          />
          <FormControl.Label>Use them for setup only</FormControl.Label>
          <FormControl.Caption>
            Save the plan without the transactions.
          </FormControl.Caption>
        </FormControl>
      </RadioGroup>
    </Card>
  );
}
