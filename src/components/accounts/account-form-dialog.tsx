"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { usePendingSave } from "@/components/ui/use-pending-save";
import { Dialog, Flash, FormControl, Select, TextInput } from "@primer/react";
import {
  accountRoleFitsType,
  isLiabilityType,
  roleAfterTypeChange,
} from "@/domain/accounts/account-roles";
import {
  accountRoleOptions,
  accountTypeOptions,
  groupLabelFor,
  type AccountFormValues,
} from "@/features/accounts";
import type { AccountFormField } from "@/lib/validation/account";
import { saveAccountAction } from "@/server/actions/accounts";
import type { AccountRole, AccountType } from "@/types/finance";
import styles from "./accounts.module.css";

interface AccountFormDialogProps {
  /** Starting values; `initial.id` is null when creating an account. */
  initial: AccountFormValues;
  onClose: () => void;
  /** Called instead of `onClose` once the save succeeded. */
  onSaved: () => void;
}

/**
 * Create or edit an account. On an edit the balance is sent only when it was
 * changed, so renaming an account does not re-date its last confirmed balance.
 */
export function AccountFormDialog({
  initial,
  onClose,
  onSaved,
}: AccountFormDialogProps) {
  const formId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const editing = initial.id !== null;

  const [name, setName] = useState(initial.name);
  const [accountType, setAccountType] = useState<AccountType>(
    initial.accountType,
  );
  const [role, setRole] = useState<AccountRole>(initial.role);
  // An existing account's role was chosen; a new account's is a default.
  const [roleChosen, setRoleChosen] = useState(editing);
  const [institutionName, setInstitutionName] = useState(
    initial.institutionName,
  );
  const [lastFour, setLastFour] = useState(initial.lastFour);
  const [balance, setBalance] = useState(initial.balance);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<AccountFormField, string>>
  >({});
  const [pending, startSave] = usePendingSave();

  const owed = isLiabilityType(accountType);

  function changeType(next: AccountType) {
    setAccountType(next);
    setRole(roleAfterTypeChange(role, roleChosen, next));
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (pending) return;
    setError(null);
    setFieldErrors({});

    startSave(async () => {
      const result = await saveAccountAction({
        id: initial.id,
        name,
        accountType,
        role,
        institutionName,
        lastFour,
        // Unchanged on an edit means "keep the confirmed balance as it is".
        balance: editing && balance.trim() === initial.balance ? "" : balance,
      });
      if (result.ok) {
        onSaved();
        return;
      }
      setError(result.error);
      setFieldErrors(result.fieldErrors ?? {});
    });
  }

  return (
    <Dialog
      title={editing ? "Edit account" : "Add account"}
      onClose={onClose}
      width="large"
      initialFocusRef={nameRef}
      footerButtons={[
        { content: "Cancel", onClick: onClose, disabled: pending },
        {
          content: editing ? "Save changes" : "Add account",
          buttonType: "primary",
          onClick: () => submit(),
          loading: pending,
        },
      ]}
    >
      <form id={formId} className={styles.form} onSubmit={submit} noValidate>
        {error ? <Flash variant="danger">{error}</Flash> : null}

        <FormControl required>
          <FormControl.Label>Name</FormControl.Label>
          <TextInput
            ref={nameRef}
            block
            value={name}
            maxLength={80}
            autoComplete="off"
            placeholder="e.g. Everyday checking"
            validationStatus={fieldErrors.name ? "error" : undefined}
            onChange={(e) => setName(e.target.value)}
          />
          {fieldErrors.name ? (
            <FormControl.Validation variant="error">
              {fieldErrors.name}
            </FormControl.Validation>
          ) : null}
        </FormControl>

        <div className={styles.formRow}>
          <FormControl>
            <FormControl.Label>Type</FormControl.Label>
            <Select
              block
              value={accountType}
              validationStatus={fieldErrors.accountType ? "error" : undefined}
              onChange={(e) => changeType(e.target.value as AccountType)}
            >
              {accountTypeOptions().map((option) => (
                <Select.Option key={option.value} value={option.value}>
                  {option.label}
                </Select.Option>
              ))}
            </Select>
          </FormControl>

          <FormControl>
            <FormControl.Label>Used for</FormControl.Label>
            <Select
              block
              value={role}
              validationStatus={fieldErrors.role ? "error" : undefined}
              onChange={(e) => {
                setRole(e.target.value as AccountRole);
                setRoleChosen(true);
              }}
            >
              {accountRoleOptions(accountType).map((option) => (
                <Select.Option key={option.value} value={option.value}>
                  {option.label}
                </Select.Option>
              ))}
            </Select>
            {fieldErrors.role ? (
              <FormControl.Validation variant="error">
                {fieldErrors.role}
              </FormControl.Validation>
            ) : accountRoleFitsType(role, accountType) ? (
              <FormControl.Caption>
                Shows under {groupLabelFor(accountType, role)}.
              </FormControl.Caption>
            ) : null}
          </FormControl>
        </div>

        <div className={styles.formRow}>
          <FormControl>
            <FormControl.Label>
              Bank or institution (optional)
            </FormControl.Label>
            <TextInput
              block
              value={institutionName}
              maxLength={120}
              autoComplete="off"
              validationStatus={
                fieldErrors.institutionName ? "error" : undefined
              }
              onChange={(e) => setInstitutionName(e.target.value)}
            />
            {fieldErrors.institutionName ? (
              <FormControl.Validation variant="error">
                {fieldErrors.institutionName}
              </FormControl.Validation>
            ) : null}
          </FormControl>

          <FormControl>
            <FormControl.Label>Last four digits (optional)</FormControl.Label>
            <TextInput
              block
              value={lastFour}
              inputMode="numeric"
              maxLength={4}
              autoComplete="off"
              placeholder="1234"
              validationStatus={fieldErrors.lastFour ? "error" : undefined}
              onChange={(e) => setLastFour(e.target.value)}
            />
            {fieldErrors.lastFour ? (
              <FormControl.Validation variant="error">
                {fieldErrors.lastFour}
              </FormControl.Validation>
            ) : (
              <FormControl.Caption>
                Only the last four are kept, never the full number.
              </FormControl.Caption>
            )}
          </FormControl>
        </div>

        <FormControl required={!editing}>
          <FormControl.Label>
            {owed ? "Amount owed" : "Current balance"}
          </FormControl.Label>
          <TextInput
            block
            value={balance}
            inputMode="decimal"
            autoComplete="off"
            leadingVisual="$"
            validationStatus={fieldErrors.balance ? "error" : undefined}
            onChange={(e) => setBalance(e.target.value)}
          />
          {fieldErrors.balance ? (
            <FormControl.Validation variant="error">
              {fieldErrors.balance}
            </FormControl.Validation>
          ) : (
            <FormControl.Caption>
              {editing
                ? "Change it to record a new balance as of today. Leave it as is to keep the last confirmed balance."
                : owed
                  ? "What you owe today. Never include available credit."
                  : "What the account holds today. Use a minus sign if it is overdrawn."}
            </FormControl.Caption>
          )}
        </FormControl>

        {/* The dialog's buttons sit outside the form; this lets Enter save. */}
        <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
      </form>
    </Dialog>
  );
}
