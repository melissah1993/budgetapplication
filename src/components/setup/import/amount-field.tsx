"use client";

import { useState } from "react";
import { FormControl, TextInput } from "@primer/react";
import { centsToDollarInput, parseDollarsToCents } from "@/lib/money/parse";

interface AmountFieldProps {
  label: string;
  /** What the plan holds now; null when no amount is set. */
  cents: bigint | null;
  onChange: (cents: bigint | null) => void;
  caption?: string;
}

/**
 * A dollar amount typed by the user, parsed exactly into cents. The text
 * follows the plan when it changes elsewhere (a merge, "Use suggested"),
 * but never while it holds something the user is still typing.
 */
export function AmountField({
  label,
  cents,
  onChange,
  caption,
}: AmountFieldProps) {
  const [text, setText] = useState(
    cents === null ? "" : centsToDollarInput(cents),
  );
  const [seen, setSeen] = useState(cents);

  // An outside change to `cents` rewrites the text, unless the text already
  // says the same amount (the change came from typing here).
  if (seen !== cents) {
    setSeen(cents);
    const typed = text.trim() === "" ? null : parseDollarsToCents(text);
    if (typed !== cents)
      setText(cents === null ? "" : centsToDollarInput(cents));
  }

  const invalid = text.trim() !== "" && parseDollarsToCents(text) === null;
  return (
    <FormControl>
      <FormControl.Label>{label}</FormControl.Label>
      <TextInput
        block
        inputMode="decimal"
        leadingVisual="$"
        value={text}
        validationStatus={invalid ? "error" : undefined}
        onChange={(e) => {
          setText(e.target.value);
          const value = e.target.value.trim();
          if (value === "") onChange(null);
          else {
            const parsed = parseDollarsToCents(value);
            if (parsed !== null) onChange(parsed);
          }
        }}
      />
      {invalid ? (
        <FormControl.Validation variant="error">
          Enter an amount like 250 or 250.50.
        </FormControl.Validation>
      ) : caption ? (
        <FormControl.Caption>{caption}</FormControl.Caption>
      ) : null}
    </FormControl>
  );
}
