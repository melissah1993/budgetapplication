# Ticket 10 — Retire MissionPanel; real empty states for placeholder routes

Read `docs/design-refresh-00-overview.md` first. **Depends on Ticket 3** (needs `EmptyState`).

## Context

`src/components/ui/mission-panel.tsx` is a themed "coming soon" placeholder currently rendering on four routes that have no real feature behind them yet:

- `src/app/(protected)/budgets/page.tsx`
- `src/app/(protected)/goals/page.tsx`
- `src/app/(protected)/settings/page.tsx` (after Ticket 2, this page also has a _real_ Appearance control alongside the placeholder — don't remove that)
- Check `src/app/(protected)/debts/page.tsx`, `src/app/(protected)/paychecks/page.tsx`, `src/app/(protected)/transactions/page.tsx`, `src/app/(protected)/imports/page.tsx` for the same pattern — the review that produced this ticket only directly inspected Budgets and Goals, but `MissionPanel` is a generic component keyed by an `icon` prop with a matching entry per feature, so it's likely used by some or all of these too. Audit all `(protected)` routes and replace every `MissionPanel` usage found, not just the two confirmed ones.

`MissionPanel` renders "Flight Plan" eyebrows, "Preparing for launch" labels, "On the mission checklist" headers, and "Queued" badges per objective — exactly the themed placeholder pattern this whole refactor moves away from. It should not be carried forward as the template for how unfinished features look.

## Scope

1. For every route currently rendering `<MissionPanel ... />`, replace it with Ticket 3's `EmptyState` component plus plain copy:
   - Heading: the feature name alone (e.g. "Budgets," "Goals") or a short plain statement of what's coming, no "mission"/"flight" framing.
   - Body: one or two plain sentences describing what the feature will do, adapted from `MissionPanel`'s existing `description` prop text with the theme language removed (e.g. Budgets' current description "Budgets keep your spending on trajectory. Divide each horizon into buckets so you always know how much room remains in every category." → something like "Budgets help you divide your spending into categories so you always know how much room remains in each one.").
   - The objectives list ("Create monthly budget periods and buckets," etc.) can stay as a simple bullet list under the body text — that content is already plain and useful; drop the "Queued" badge per item (status implies tracked progress that doesn't exist) in favor of a plain `<ul>`.
   - Keep the "Signed in as {email}" line if useful, or drop it — it's not meaningfully important content for an empty state.
2. Delete `src/components/ui/mission-panel.tsx` once every call site is migrated — don't leave it as unused dead code.
3. Delete `src/components/ui/surface.module.css` classes that were only used by `MissionPanel` (likely `.grid`, `.hero`, `.iconChip` if nothing else references them after Ticket 9's dashboard swap — check before deleting, since `dashboard-view.tsx` currently shares this file).

## Files

- `src/components/ui/mission-panel.tsx` — delete after migration.
- `src/components/ui/empty-state.tsx` — reuse from Ticket 3 (no changes expected unless this ticket surfaces a prop gap, e.g. needing to support an objectives-list slot — adding that is fine if needed).
- Every `(protected)/*/page.tsx` file found to use `MissionPanel` during the audit — at minimum `budgets/page.tsx`, `goals/page.tsx`, `settings/page.tsx` (adjust only the placeholder portion in settings, not the Appearance control from Ticket 2).
- `src/components/ui/surface.module.css` — remove now-dead classes.

## Acceptance criteria

- No file in the codebase imports `mission-panel.tsx` (it's deleted).
- Every route that previously showed a `MissionPanel` now shows a calm, plainly-worded "not built yet" state via `EmptyState`.
- No copy anywhere in these pages implies the feature is functional — this ticket is a placeholder-visual update only, not a feature build. Don't add forms, buttons that do nothing, or any interactive element beyond what `EmptyState`'s own API already supports (e.g. an optional single action button, only if there's somewhere real to send it).
- Settings page still has its Ticket 2 Appearance control working correctly after this change.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm format:check` pass.
- `pnpm build` passes (confirms no remaining references to the deleted component).

## Must NOT change

- Any route's actual functional behavior — every one of these pages must remain exactly as "not yet built" as it is today; this ticket only changes what that unbuilt state looks like.
- The Settings page's Ticket 2 Appearance control.
- `getUser()` calls or any data-fetching already present on these pages.
