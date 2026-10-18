"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Heading, Text } from "@primer/react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  OrganizationIcon,
  PlusIcon,
} from "@primer/octicons-react";
import { AccountFormDialog } from "@/components/accounts/account-form-dialog";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Eyebrow } from "@/components/ui/eyebrow";
import { emptyAccountForm } from "@/features/accounts";
import type { OnboardingAccount } from "@/features/onboarding";
import styles from "./import.module.css";
import setupStyles from "../setup.module.css";

interface ImportAccountsStepProps {
  accounts: OnboardingAccount[];
  onBack: () => void;
  onContinue: () => void;
}

/**
 * §5 step 3: the accounts the statements belong to. Accounts are added with
 * the same dialog as the Accounts screen; a balance is still required, and
 * nothing is inferred from a statement.
 */
export function ImportAccountsStep({
  accounts,
  onBack,
  onContinue,
}: ImportAccountsStepProps) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);

  return (
    <div className={setupStyles.stepEnter}>
      <div className={setupStyles.stepHead}>
        <Eyebrow>Import statements</Eyebrow>
        <Heading as="h1" className={setupStyles.stepTitle}>
          Your accounts
        </Heading>
        <Text as="p" className={setupStyles.stepLede}>
          Each statement belongs to one account. Add every account you have a
          statement for — checking, savings, and cards.
        </Text>
      </div>

      {accounts.length === 0 ? (
        <EmptyState
          variant="outlined"
          icon={OrganizationIcon}
          title="No accounts yet"
          description="Add the accounts your statements come from."
          action={
            <Button leadingVisual={PlusIcon} onClick={() => setAdding(true)}>
              Add account
            </Button>
          }
        />
      ) : (
        <Card padding="none">
          <ul className={styles.accountList}>
            {accounts.map((account) => (
              <li key={account.id} className={styles.accountRow}>
                <span className={styles.accountName}>{account.name}</span>
                <span className={styles.accountMeta}>
                  {account.typeLabel}
                  {account.masked ? ` · ${account.masked}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {accounts.length > 0 ? (
        <Button
          variant="invisible"
          leadingVisual={PlusIcon}
          onClick={() => setAdding(true)}
          className={styles.addButton}
        >
          Add another account
        </Button>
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
          disabled={accounts.length === 0}
        >
          Continue to statements
        </Button>
      </div>

      {adding ? (
        <AccountFormDialog
          initial={emptyAccountForm()}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
