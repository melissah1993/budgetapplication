"use client";

import { useState, useTransition } from "react";
import { Button } from "@primer/react";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Card } from "@/components/ui/card";
import { setRequiredCashBufferAction } from "@/server/actions/settings";
import styles from "./cash-buffer-form.module.css";

/**
 * The checking cushion Safe to Spend reserves. `initialCents` is a decimal
 * string because a server component cannot pass a bigint to the client.
 */
export function CashBufferForm({ initialCents }: { initialCents: string }) {
  const [cents, setCents] = useState<bigint | null>(BigInt(initialCents));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  function save() {
    setError(null);
    setSaved(false);
    if (cents === null) {
      setError("Enter an amount, such as 250 or 250.00.");
      return;
    }
    startTransition(async () => {
      const result = await setRequiredCashBufferAction(cents.toString());
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSaved(true);
    });
  }

  return (
    <Card as="section" padding="large" aria-labelledby="cash-buffer-heading">
      <h2 id="cash-buffer-heading" className={styles.heading}>
        Cash buffer
      </h2>
      <p className={styles.description}>
        Money to keep in checking before Safe to Spend. It is reserved from the
        amount, and it can be zero.
      </p>
      <CurrencyInput
        label="Amount to keep"
        mode="cents"
        value={cents}
        onChange={setCents}
        validationMessage={error}
      />
      <div className={styles.actions}>
        <Button variant="primary" disabled={pending} onClick={save}>
          {pending ? "Saving…" : "Save cash buffer"}
        </Button>
      </div>
      <p className={styles.status} aria-live="polite">
        {saved ? "Saved." : ""}
      </p>
    </Card>
  );
}
