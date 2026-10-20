# Design Refresh — Overview & Sequencing

> **Status:** Tickets 1–3 and 5–10 shipped together in a single change rather than one PR each. Ticket 4 (`CurrencyInput` / `PercentageInput`) shipped later on its own; no screen uses the inputs yet. Two decisions differ from the tickets as written: deep space (dark) is the default theme instead of light, and `MetricCard` is composed from `Card` + `FinancialMetric` rather than built as its own component. `docs/ui-tracking.md` records the current state; the ticket files below are kept as the original plan.

## Why

Mission Control's current UI is a dark, space/flight-deck themed interface (starfield backdrop, floating rocket badge, "Commander email," "Initiate launch," "Flight Plan," "Mission checklist"). The product has grown into a serious financial decision platform (Safe to Spend, debt payoff, cash-flow reconciliation) and the interface needs to read as calm, trustworthy, precise financial software — not a sci-fi dashboard.

This is a **visual-system refactor only**. It must not touch:

- the financial domain model, calculations, or `src/domain/`
- the Bucket → Goal architecture or persistence semantics
- the database schema, RLS, or auth behavior
- any forecast/projection algorithm

The full design review this plan comes from lives in the PR/conversation history that produced these tickets; it is not duplicated here. Each ticket below is self-contained — it does not assume you've read that review — but if something here seems under-justified, the full rationale is in that review.

## Sequence

Work the tickets **in this order**. Each depends on the ones before it. Do not skip ahead — a later ticket assumes the primitives/tokens from earlier ones exist.

1. [design-refresh-01-tokens.md](design-refresh-01-tokens.md) — Light-theme design tokens (no visible change to dark mode)
2. [design-refresh-02-theme-toggle.md](design-refresh-02-theme-toggle.md) — Theme toggle + persistence
3. [design-refresh-03-core-primitives.md](design-refresh-03-core-primitives.md) — `Card`, `MetricCard`, `FinancialMetric`, `StatusBadge`, `EmptyState`
4. [design-refresh-04-money-inputs.md](design-refresh-04-money-inputs.md) — `CurrencyInput`, `PercentageInput`
5. [design-refresh-05-sidebar-nav.md](design-refresh-05-sidebar-nav.md) — Replace horizontal nav with a left sidebar
6. [design-refresh-06-login-copy.md](design-refresh-06-login-copy.md) — Login screen plain-language copy pass
7. [design-refresh-07-backdrop-scope.md](design-refresh-07-backdrop-scope.md) — Scope the space backdrop to brand moments only
8. [design-refresh-08-setup-wizard.md](design-refresh-08-setup-wizard.md) — Setup wizard copy + primitive swap
9. [design-refresh-09-dashboard.md](design-refresh-09-dashboard.md) — Dashboard copy + primitive swap
10. [design-refresh-10-retire-mission-panel.md](design-refresh-10-retire-mission-panel.md) — Replace `MissionPanel` placeholder with `EmptyState`

Each ticket is meant to be its own PR, reviewed independently.

## Non-negotiable constraints (apply to every ticket)

- **Terminology.** "Safe to spend," "Budget Available," "Account Balance," "Goal Progress," and every other term in `docs/ui-tracking.md`'s "Core Financial UI Concepts" and "Money Display Rules" sections stay exactly as-is. Only the decorative/space-themed chrome around them changes.
- **Status is never color-only.** Every status indicator (badge, alert, row state) pairs an icon and a text label with its color.
- **Projected vs. actual stays distinguishable.** Don't let a restyle quietly merge "projected," "pending," and "confirmed" into one visual treatment.
- **Reduced motion.** Any new animation or transition gets a `prefers-reduced-motion` guard, matching the existing pattern in `space-backdrop.module.css`, `app-shell.module.css`, and `setup.module.css`.
- **Tokens, not hex.** Use the CSS custom properties from Ticket 1 (or the existing Primer tokens) — never hardcode a color value in a component.
- **Before marking any ticket done**, run the project's pre-flight checks from `CLAUDE.md`:
  ```bash
  pnpm typecheck
  pnpm lint
  pnpm test
  pnpm format:check
  ```
  Run `pnpm build` too for any ticket touching routing, layout, or the theme attribute (Tickets 2, 5, 7, 10).
- **Docs stay in sync.** Several of these tickets resolve decisions `docs/ui-tracking.md` currently tracks as open ("Primer Decision," Design System Tracker rows for Typography/Spacing/Radius/Accent color/Background hierarchy/Light mode). Update that file's tables in the same PR when a ticket resolves one of those rows — don't leave the doc stale.

## Stack facts Cursor should know going in

- UI is built on **Primer React** (`@primer/react`) + **Primer Primitives** (`@primer/primitives`) for design tokens — not shadcn/ui, despite `docs/architecture.md` listing shadcn/ui as the original intended stack. `docs/ui-tracking.md`'s "Primer Decision" section flags this as an open, tracked choice. These tickets formally resolve it: **Primer is the production foundation.** Don't introduce shadcn/ui or a new component library.
- Tailwind exists (`src/app/globals.css`, `src/components/ui/page-heading.tsx`) but is barely used — one component. Don't expand Tailwind usage; migrate that one holdout to the Primer-token approach where a ticket touches it (Ticket 3).
- `styled-components` is registered (`src/components/styled-components-registry.tsx`) and used only by the auth module's CSS module setup — leave it alone unless a ticket says otherwise.
- Theming today: `src/app/layout.tsx` hardcodes `data-color-mode="dark"` on `<html>`. Primer Primitives already ships `light.css`, `dark.css`, and `dark-dimmed.css` (all imported in `globals.css`), and `data-light-theme="light"` / `data-dark-theme="dark"` attributes are already present — the light theme mostly exists, it's just never selected.
