"use client";

import { useState } from "react";
import { FormControl, TextInput } from "@primer/react";
import { formatBasisPointsForInput } from "@/lib/money/format";
import { parsePercentToBasisPoints } from "@/lib/money/parse";

/**
 * Two ways to hold the rate (design-refresh ticket 4):
 * - "basisPoints": an integer, as rates are stored (rules.md: APRs in basis
 *   points), so 4.50% is 450;
 * - "percent": a number of percent, 4.5, for prototype state.
 * The typed text is parsed straight to basis points; no floating point
 * touches a basis-points value.
 */
export type PercentageMode = "basisPoints" | "percent";

/** The text an input shows: "4.50" for 450 basis points or for 4.5 percent. */
export function percentageText(
  value: number | null,
  mode: PercentageMode,
): string {
  if (value === null) return "";
  const bp = mode === "basisPoints" ? value : Math.round(value * 100);
  return formatBasisPointsForInput(bp);
}

/** Reads typed text: the value in the mode's unit, null when empty, or "invalid". */
export function readPercentage(
  text: string,
  mode: PercentageMode,
): number | null | "invalid" {
  if (text.trim() === "") return null;
  const bp = parsePercentToBasisPoints(text);
  if (bp === null) return "invalid";
  return mode === "basisPoints" ? Number(bp) : Number(bp) / 100;
}

interface PercentageInputProps {
  label: string;
  mode: PercentageMode;
  value: number | null;
  onChange: (value: number | null) => void;
  /** Bounds, in the same unit as `value`. */
  min?: number;
  max?: number;
  caption?: string;
  validationMessage?: string | null;
  required?: boolean;
  disabled?: boolean;
  name?: string;
}

/**
 * A percentage, shown with two decimals and a trailing "%". Out-of-range
 * or unreadable text reports no value (null) and says why.
 */
export function PercentageInput({
  label,
  mode,
  value,
  onChange,
  min,
  max,
  caption,
  validationMessage,
  required,
  disabled,
  name,
}: PercentageInputProps) {
  const [text, setText] = useState(() => percentageText(value, mode));
  const [focused, setFocused] = useState(false);
  const [seen, setSeen] = useState(value);

  if (seen !== value) {
    setSeen(value);
    if (!focused) setText(percentageText(value, mode));
  }

  const read = readPercentage(text, mode);
  const outOfRange =
    typeof read === "number" &&
    ((min !== undefined && read < min) || (max !== undefined && read > max));
  const bound = (n: number) => `${percentageText(n, mode)}%`;
  const message =
    read === "invalid"
      ? "Enter a rate like 4.5 or 4.50%."
      : outOfRange
        ? min !== undefined && max !== undefined
          ? `Enter a rate from ${bound(min)} to ${bound(max)}.`
          : min !== undefined
            ? `Enter a rate of at least ${bound(min)}.`
            : `Enter a rate of at most ${bound(max!)}.`
        : (validationMessage ?? null);

  return (
    <FormControl required={required} disabled={disabled}>
      <FormControl.Label>{label}</FormControl.Label>
      <TextInput
        block
        name={name}
        inputMode="decimal"
        autoComplete="off"
        trailingVisual="%"
        value={text}
        validationStatus={message ? "error" : undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          if (read !== "invalid") setText(percentageText(read, mode));
        }}
        onChange={(e) => {
          setText(e.target.value);
          const next = readPercentage(e.target.value, mode);
          const fits =
            next === null ||
            (next !== "invalid" &&
              (min === undefined || next >= min) &&
              (max === undefined || next <= max));
          onChange(next !== "invalid" && fits ? next : null);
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
