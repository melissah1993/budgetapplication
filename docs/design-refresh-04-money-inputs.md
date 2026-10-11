# Ticket 4 — CurrencyInput / PercentageInput

Read `docs/design-refresh-00-overview.md` first. **Depends on Ticket 1** (tokens). Independent of Tickets 2–3.

## Context

Today, money entry is a raw Primer `TextInput type="number"` with `leadingVisual="$"`, e.g. in `src/components/setup/goal-card.tsx`:

```tsx
<TextInput
  block
  type="number"
  min={0}
  step={100}
  leadingVisual="$"
  value={goal.currentAmount}
  onChange={(e) =>
    onChange({ currentAmount: Math.max(0, Number(e.target.value)) })
  }
/>
```

This has no locale-aware formatting, no cents handling, and silently uses JS `Number` for money — fine for the setup wizard's current whole-dollar prototype values (see `src/components/setup/setup-types.ts`, which explicitly documents "Money is kept in whole-dollar numbers here for the prototype only"), but not a pattern that should spread as more real money-entry screens get built.

This ticket builds the input components only. **Do not swap them into `goal-card.tsx`, `bucket-row.tsx`, or anywhere else in this ticket** — that's separate follow-up work once a ticket exists to migrate a specific screen.

## Scope

### `CurrencyInput`

- Displays and edits a dollar amount with proper locale formatting (reuse `Intl.NumberFormat` the same way `formatUSD` does in `src/components/setup/setup-types.ts`, but don't duplicate that function — put the shared formatting helper in `src/lib/money/format.ts`, which is the designated home for presentation formatting per `CLAUDE.md`'s architecture conventions, and have both `setup-types.ts` and the new component use it if practical, or leave `setup-types.ts` alone if the refactor risk isn't worth it for this ticket — your call, but don't create a third copy of dollar-formatting logic).
- Internally, support both an integer-cents mode (`bigint`, matching `docs/rules.md`'s "all money values are stored as integer cents") and a whole-dollars mode (matching the setup wizard's current prototype numbers), selected via a prop — this component needs to serve both today's prototype code and future real persistence without forcing a migration of existing callers.
- Formats on blur, allows free typing while focused, validates non-negative (or allows negative via a prop, for cases like showing a shortfall).
- Wires into Primer's `FormControl` / `FormControl.Validation` pattern the same way `GoalCard`'s existing fields do.

### `PercentageInput`

- Displays and edits a percentage, internally representable in basis points (`docs/rules.md`: "APRs are stored in basis points") or as a plain percentage via a prop, same dual-mode reasoning as above.
- Formats with a trailing `%`, validates range if a `min`/`max` is supplied.

## Files

New:

- `src/components/ui/currency-input.tsx`
- `src/components/ui/percentage-input.tsx`
- Add a shared formatter to `src/lib/money/format.ts` if you choose to consolidate (see above).
- New unit tests: `src/components/ui/__tests__/currency-input.test.ts(x)`, `percentage-input.test.ts(x)` — cover the cents/dollars round-trip and the basis-points/percentage round-trip explicitly, since silent precision loss here is exactly the kind of bug `docs/rules.md` exists to prevent.

## Acceptance criteria

- Round-trips correctly: typing "1,234.56" and blurring produces the correct integer-cents value when in cents mode; a stored cents value of `123456n` displays as "$1,234.56".
- Round-trips correctly for percentages: basis points `450` displays as "4.50%" and vice versa.
- Never uses floating-point arithmetic on the authoritative value in cents/basis-points mode — `docs/rules.md` and `docs/architecture.md` are explicit that money must never use floating point for authoritative calculations. Floating point is fine only for the transient parse of what the user typed before converting to the integer representation.
- No existing component (`goal-card.tsx`, `bucket-row.tsx`, any setup step) is modified in this ticket.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm format:check` pass.

## Must NOT change

- Any existing money-entry call site — this ticket only adds new, unused-so-far components and their tests.
- Any `src/domain/` money logic (`MoneyCents` type, etc.) — these components format and parse at the UI boundary only, per `docs/architecture.md`'s "serialize to string/number only at UI/API boundaries" rule.
