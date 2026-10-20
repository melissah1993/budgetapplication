"use client";

import { useState } from "react";
import { FormControl, TextInput } from "@primer/react";
import { formatCentsForInput } from "@/lib/money/format";
import { parseSignedDollarsToCents } from "@/lib/money/parse";

/**
 * Two ways to hold the amount (design-refresh ticket 4):
 * - "cents": integer cents as bigint, for anything persisted (rules.md
 *   General #1);
 * - "dollars": a number of dollars, for the setup wizard's prototype state.
 *   It converts to cents at this boundary, so the text the user typed
 *   never passes through floating point on its way to an amount.
 */
export type CurrencyMode = "cents" | "dollars";

type CurrencyValue<M extends CurrencyMode> = M extends "cents"
  ? bigint
  : number;

/** The text an input shows for a value: "1,234.56" (cents) or "1,234" (whole dollars). */
export function currencyText<M extends CurrencyMode>(
  value: CurrencyValue<M> | null,
  mode: M,
): string {
  if (value === null) return "";
  if (mode === "cents") return formatCentsForInput(value as bigint);
  const cents = BigInt(Math.round((value as number) * 100));
  return formatCentsForInput(cents, { trimWholeDollars: true });
}

/** Reads typed text: the value, null when empty, or "invalid". */
export function readCurrency<M extends CurrencyMode>(
  text: string,
  mode: M,
  allowNegative: boolean,
): CurrencyValue<M> | null | "invalid" {
  if (text.trim() === "") return null;
  const cents = parseSignedDollarsToCents(text, allowNegative);
  if (cents === null) return "invalid";
  // The one place a dollars-mode value becomes a number: exact to the cent.
  return (mode === "cents" ? cents : Number(cents) / 100) as CurrencyValue<M>;
}

interface CurrencyInputProps<M extends CurrencyMode> {
  label: string;
  mode: M;
  value: CurrencyValue<M> | null;
  onChange: (value: CurrencyValue<M> | null) => void;
  /** Allows a minus sign, for amounts like a shortfall. */
  allowNegative?: boolean;
  caption?: string;
  /** An error from outside (the server), shown in place of the caption. */
  validationMessage?: string | null;
  required?: boolean;
  disabled?: boolean;
  /** Text after the amount, such as "/mo". */
  trailingVisual?: string;
  name?: string;
}

/**
 * A dollar amount: free typing while focused, grouped on blur ("1,234.56"),
 * parsed exactly. Text that can't be read reports no value (null) and
 * says why, rather than guessing or keeping an amount the field no longer
 * shows.
 */
export function CurrencyInput<M extends CurrencyMode>({
  label,
  mode,
  value,
  onChange,
  allowNegative = false,
  caption,
  validationMessage,
  required,
  disabled,
  trailingVisual,
  name,
}: CurrencyInputProps<M>) {
  const [text, setText] = useState(() => currencyText(value, mode));
  const [focused, setFocused] = useState(false);
  const [seen, setSeen] = useState(value);

  // A new value from outside rewrites the text, unless the user is typing.
  if (seen !== value) {
    setSeen(value);
    if (!focused) setText(currencyText(value, mode));
  }

  const read = readCurrency(text, mode, allowNegative);
  const invalid = read === "invalid";
  const message = invalid
    ? allowNegative
      ? "Enter an amount like 1,234.56 or -50."
      : "Enter an amount like 1,234.56."
    : (validationMessage ?? null);

  return (
    <FormControl required={required} disabled={disabled}>
      <FormControl.Label>{label}</FormControl.Label>
      <TextInput
        block
        name={name}
        inputMode="decimal"
        autoComplete="off"
        leadingVisual="$"
        trailingVisual={trailingVisual}
        value={text}
        validationStatus={message ? "error" : undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          if (read !== "invalid") setText(currencyText(read, mode));
        }}
        onChange={(e) => {
          setText(e.target.value);
          const next = readCurrency(e.target.value, mode, allowNegative);
          onChange(next === "invalid" ? null : next);
        }}
      />
      {message ? (
        <FormControl.Validation variant="error">
          {message}
        </FormControl.Validation>
      ) : caption ? (
        <FormControl.Caption>{caption}</FormControl.Caption>
      ) : null}
    </FormControl>
  );
}
