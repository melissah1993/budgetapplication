# Ticket 9 — Dashboard: copy migration + primitive swap

Read `docs/design-refresh-00-overview.md` first. **Depends on Tickets 1, 3, and 7.**

## Context

`src/components/dashboard/dashboard-view.tsx` is the other fully real, data-driven screen in the app. Its financial copy is already correct and must not be touched ("Safe to spend," "Budget remaining," "Discretionary budget remaining — a different number than safe to spend," "Active goals," the warnings/assumptions disclosure pattern). Only the decorative chrome around that copy carries space-theme language, and only the markup/CSS needs to move onto Ticket 3's primitives.

## Scope

### Copy changes (chrome only — financial copy is correct, leave it alone)

| Current                                            | New                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Mission Status` (eyebrow above "Safe to spend")   | Remove, or replace with nothing. If an eyebrow is wanted for visual rhythm, something neutral like "Overview" is fine — but it's not required.                                                                                                                                                                                                                                                 |
| `Label variant="success"` reading `All systems go` | Replace with a real status, computed from the data already available (e.g. "On track" when there are no warnings, driven by `safeToSpend.warnings.length === 0`) via the new `StatusBadge` — this makes the badge mean something instead of being decorative. If no good "real" status is available without new logic, it's acceptable to just remove the badge rather than invent a fake one. |
| `Flight assumptions` (disclosure summary text)     | `Assumptions`                                                                                                                                                                                                                                                                                                                                                                                  |

Do **not** touch: "Safe to spend," "Safe to spend until your next paycheck on {date}," "Budget remaining," "Discretionary budget remaining — a different number than safe to spend," "Active goals," "No monthly budget period configured for today," "No active goals yet. Committed goal contributions still reduce safe-to-spend when allocated," or any line-item/warning/assumption text sourced from `DashboardViewProps` — none of this is theme language, all of it is correct per `docs/ui-tracking.md`'s "Core Financial UI Concepts."

### Primitive swap

Replace `surface.module.css`'s classes with Ticket 3's components:

- The "Safe to spend" hero panel (`surface.panel surface.hero`) → `MetricCard` (or `Card` + `FinancialMetric`, whichever composition reads cleaner) — this is the canonical use case `MetricCard` was built for.
- The "Budget remaining" panel → `MetricCard`.
- The "Active goals" panel's per-goal rows (`surface.goal`) → keep custom layout if `MetricCard` doesn't fit a list-of-goals shape well; at minimum use `FinancialMetric` for the `{goal.current} / {goal.target}` figure.
- The empty "No active goals yet" block → `EmptyState`.
- Any remaining inline `style={{color: "var(--fgColor-muted)", ...}}` that duplicates what a primitive's built-in styling already handles should be removed in favor of the primitive's own styling — don't carry forward one-off inline overrides that fight the new component.

**Preserve exactly, with no visual regression:**

- The visual and semantic distinction between the "Safe to spend" card and the "Budget remaining" card — they must not end up looking identical. `docs/ui-tracking.md` treats this as a hard requirement, not a style preference.
- The warnings `Flash` (non-color-only — it already pairs an icon with text, and that pattern should remain even after moving to new components, whether via `Flash` directly or a `StatusBadge`/alert equivalent built on the same principle).
- The assumptions `<details>` disclosure behavior.
- The `setupIncomplete` banner at the top (`Flash variant="warning"` linking to `/setup`) — copy here ("Your financial setup isn't finished...") is already fine, leave it.

## Files

- `src/components/dashboard/dashboard-view.tsx`
- `src/components/ui/surface.module.css` (remove classes that are no longer used once the swap is complete; don't leave dead CSS behind)

## Acceptance criteria

- `DashboardViewProps` (the component's prop contract) is completely unchanged — this ticket only changes what's rendered, not what data it needs.
- Visually confirm in both light and dark mode that "Safe to spend" and "Budget remaining" remain clearly distinguishable from each other (not just by the number, but by card treatment/hierarchy).
- No remaining "mission/flight/launch/orbit" copy anywhere in this component.
- Warnings and assumptions still render exactly when the underlying data has them (test with a `safeToSpend.warnings` array that has entries, and one that's empty).
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm format:check` pass.

## Must NOT change

- `DashboardViewProps` interface or any prop shape.
- Any calculation feeding into `safeToSpend`, `budget`, or `goals` — this component receives fully-computed data; nothing here should start computing or reformatting financial values beyond presentation (currency/percentage display formatting only, per `CLAUDE.md`'s "Use... src/lib/money/format.ts — presentation formatting... not calculations" rule).
- The `setupIncomplete` banner's logic or copy.
