# Ticket 3 — Core primitives: Card, MetricCard, FinancialMetric, StatusBadge, EmptyState

Read `docs/design-refresh-00-overview.md` first. **Depends on Ticket 1** (tokens).

## Context

Every "card" in the app today is a hand-rolled `<div>` styled by `src/components/ui/surface.module.css` (`.panel`, `.hero`, `.iconChip`, `.rows`, `.goal`, etc.) or `src/components/setup/setup.module.css`'s nearly-identical parallel set, usually with inline `style={{...}}` objects layered on top for one-off text coloring. `docs/ui-tracking.md`'s "Shared Component Tracker" lists `MetricCard`, `StatusBadge`, and `EmptyState` as "Planned" — they don't exist as components yet.

This ticket builds the primitives **in isolation**. Do not wire them into `dashboard-view.tsx`, `mission-panel.tsx`, or the setup wizard in this ticket — that happens in Tickets 8–10, as separate reviewable diffs.

## Scope

Build these under `src/components/ui/`, each with its own CSS module, styled from the tokens introduced in Ticket 1 (and existing Primer tokens) — no hardcoded colors, no inline `style={{color: "..."}}` for anything semantic.

### `Card`

A generic bordered surface: border, radius (`--mc-radius-surface`), background, optional padding size prop. This replaces the repeated `.panel` pattern. Support a `variant` or similar for the "hero"/emphasized treatment currently done via `surface.hero` (gradient wash).

### `MetricCard`

A `Card` specialization for one labeled metric: an eyebrow/label, a big number, optional supporting text, optional trailing content (e.g. a badge or line-item list). This is the shape `dashboard-view.tsx`'s "Safe to spend" and "Budget remaining" panels already use by hand.

### `FinancialMetric`

A text primitive, not a card — just the number treatment: `tabular-nums`, weight 600, using the "Financial Metric" type role from Ticket 1. Formalizes `surface.module.css`'s `.statBig`. Accept a `size` prop (at least `"large"` matching today's `.statBig`, and `"medium"` matching the `2rem` override already used for "Budget remaining" in `dashboard-view.tsx`).

### `StatusBadge`

Wraps Primer's `Label` with a **fixed** mapping from a semantic status (`"success" | "warning" | "danger" | "info" | "neutral"`) to an icon + color — the component's API should make it structurally impossible to render a status with color alone. Require both a `status` prop and a `children`/label text prop; pick a sensible default icon per status (e.g. a check for success, a triangle for warning, an X or alert icon for danger) using `@primer/octicons-react`, allow overriding the icon if a caller needs a more specific one (e.g. a clock for "overdue").

### `EmptyState`

A generic empty/placeholder block: icon, heading, body text, optional action button. Replaces the one-off empty-state `<div>`s currently hand-rolled in `dashboard-view.tsx` (the "No active goals yet" block) and `setup.module.css`'s `.empty` class.

## Files

New:

- `src/components/ui/card.tsx` + `card.module.css`
- `src/components/ui/metric-card.tsx` + `metric-card.module.css`
- `src/components/ui/financial-metric.tsx` + `financial-metric.module.css`
- `src/components/ui/status-badge.tsx` + `status-badge.module.css` (if needed beyond Primer `Label`'s own styling)
- `src/components/ui/empty-state.tsx` + `empty-state.module.css`

Do not modify `dashboard-view.tsx`, `mission-panel.tsx`, `surface.module.css`, or any `setup/*` file in this ticket.

## Acceptance criteria

- Each component renders correctly in both light and dark mode (toggle `data-color-mode` by hand to check, since Ticket 2's UI toggle may or may not be merged yet).
- `StatusBadge` cannot be rendered without a visible text label alongside its icon/color — verify by reading the component's prop types, not just by testing one call site.
- `FinancialMetric` always applies `tabular-nums`.
- None of these components import from `src/domain`, `src/features`, `src/server`, or fetch data themselves — they are pure presentation, driven entirely by props.
- Add a minimal usage example for each (a temporary dev-only route like `src/app/(protected)/_dev/components/page.tsx`, or a comment block showing example JSX in each file) so a reviewer can see them rendered without wiring them into a real page yet. If you add a dev route, gate it so it's not linked from navigation, and note in the PR description that it should be deleted once Tickets 8–10 land and the primitives are proven in real screens.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm format:check` pass.

## Must NOT change

- `dashboard-view.tsx`, `mission-panel.tsx`, `surface.module.css`, any `src/components/setup/*` file — these get swapped over in later tickets, not this one.
- Any domain or server code.
