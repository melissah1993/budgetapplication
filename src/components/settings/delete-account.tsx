"use client";

import { useState, useTransition } from "react";
import { Button, Dialog, Flash, FormControl, TextInput } from "@primer/react";
import { Card } from "@/components/ui/card";
import { deleteAccountAction } from "@/server/actions/account-deletion";
import styles from "./delete-account.module.css";

/** Password confirmation, then the account and every owned row are removed. */
export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    if (pending) return;
    setOpen(false);
    setError(null);
    setPassword("");
  }

  function confirm() {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteAccountAction(password);
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <Card as="section" padding="large" aria-labelledby="delete-account-heading">
      <h2 id="delete-account-heading" className={styles.heading}>
        Delete account
      </h2>
      <p className={styles.description}>
        Removes every row stored for this account. This cannot be undone. A
        deletion record is kept with a hash of the account id, the time, and the
        reason, and without balances or descriptions.
      </p>
      <div className={styles.actions}>
        <Button variant="danger" onClick={() => setOpen(true)}>
          Delete account
        </Button>
      </div>
      {open ? (
        <Dialog
          title="Delete your account?"
          onClose={close}
          width="large"
          footerButtons={[
            { content: "Cancel", onClick: close, disabled: pending },
            {
              content: pending ? "Deleting…" : "Delete my account",
              buttonType: "danger",
              onClick: confirm,
              disabled: pending,
            },
          ]}
        >
          {error ? <Flash variant="danger">{error}</Flash> : null}
          <p className={styles.dialogText}>
            Enter your password to confirm. You will be signed out.
          </p>
          <FormControl required>
            <FormControl.Label>Password</FormControl.Label>
            <TextInput
              type="password"
              value={password}
              autoComplete="current-password"
              onChange={(event) => setPassword(event.target.value)}
            />
          </FormControl>
        </Dialog>
      ) : null}
    </Card>
  );
}
