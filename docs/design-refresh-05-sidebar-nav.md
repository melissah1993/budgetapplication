# Ticket 5 — Replace horizontal nav with a left sidebar

Read `docs/design-refresh-00-overview.md` first. **Depends on Ticket 1** (tokens). Recommended after Ticket 3 (so the sidebar can use `Card`/`StatusBadge` if useful), but not strictly required.

**This ticket changes the primary navigation structure of the whole app. Get explicit product/design sign-off on the grouping below before implementing — this is called out as a required decision, not an implementation detail left to your judgment.**

## Context

`src/components/shell/app-shell.tsx` currently renders a flat Primer `UnderlineNav` with 8 items (Dashboard, Transactions, Paychecks, Debts, Budgets, Goals, Imports, Settings). `docs/ui-tracking.md`'s own "Initial Information Architecture" section already specifies a _hierarchical_ structure:

```text
Mission Control
├── Dashboard
├── Transactions
├── Plan
│   ├── Buckets
│   ├── Paychecks
│   └── Bills
├── Goals
├── Debt
├── Simulator
├── Accounts
└── Settings
```

A flat horizontal nav can't express that grouping. It also already needs `overflow-x: auto` on narrow viewports (see `.navRow` in `app-shell.module.css`), and the product roadmap adds more top-level surfaces (Accounts, Bills, a Safe-to-Spend experience, Reconciliation, a Purchase Simulator) that would push it past what a single row can hold.

## Scope

Replace the `UnderlineNav` header bar with a collapsible left sidebar, grouped as:

- **Dashboard** (standalone, top)
- **Plan** — Paychecks, Budgets, Bills _(Bills doesn't exist as a route yet — leave it out until its route exists; don't add a dead link)_
- **Track** — Transactions, Imports _(Reconciliation doesn't exist yet — same rule)_
- **Grow** — Goals, Debts
- **Accounts** _(doesn't exist yet — leave out)_
- **Settings** — pinned to the bottom of the sidebar, visually separated from the grouped items above

Only wire up routes that exist today: Dashboard, Transactions, Paychecks, Debts (under Grow), Budgets (under Plan), Goals (under Grow), Imports (under Track), Settings (bottom). Every one of today's 8 routes must still be reachable — this ticket reorganizes navigation, it does not remove any destination.

Implementation notes:

- Keep the top bar for brand mark + sign-out, or fold sign-out into the sidebar's bottom area next to Settings — your call, but don't lose the sign-out action.
- Sidebar should be collapsible to icon-only (a toggle button), remembering its collapsed/expanded state (a simple `localStorage` read/write is fine here — this is a per-viewer UI convenience, not state that needs to sync anywhere).
- Preserve `aria-current="page"` behavior exactly as it works today (check via `pathname === item.href || pathname.startsWith(\`${item.href}/\`)` in the current code) for every nav item.
- Preserve full keyboard navigability: tab order through the sidebar, enter/space activation, and the existing semantics of `aria-label="Primary navigation"` on the containing nav region (rename the label if useful, e.g. `"Primary"`, but keep a single clear accessible name on the nav landmark).
- Responsive: on narrow viewports, decide between an off-canvas drawer or an auto-collapsed icon rail — don't just let it overflow.

## Files

- `src/components/shell/app-shell.tsx` — primary rewrite.
- `src/components/shell/app-shell.module.css` — restructure for the sidebar layout (likely renamed internally, e.g. new `sidebar`, `sidebarGroup`, `sidebarItem` classes replacing `headerRow`/`navBar`/`navRow`).
- Possibly a new `src/components/shell/sidebar-nav.tsx` if you want to split the nav itself out from the shell chrome — reasonable either way.

## Acceptance criteria

- All 8 existing routes remain reachable from the new sidebar.
- `aria-current="page"` fires correctly on the active route, verified for at least: `/dashboard`, `/budgets`, and a sub-path case if any route has one.
- Keyboard-only navigation (tab, enter) reaches and activates every nav item.
- Collapsing the sidebar doesn't hide any functionality — only labels, replaced by icons with `aria-label`s.
- Sign-out still works from wherever you relocate it.
- Visual grouping matches the Plan/Track/Grow structure above, using only routes that exist today.
- `pnpm build` passes (layout-level change).

## Must NOT change

- Route paths (`/dashboard`, `/transactions`, etc.) — only the nav chrome that links to them.
- The `logout` server action or its behavior.
- Any page content under `src/app/(protected)/*/page.tsx`.
- Don't add nav entries for routes that don't exist yet (Accounts, Bills, Reconciliation, Simulator) — that's scope creep into product work this refactor explicitly excludes.
