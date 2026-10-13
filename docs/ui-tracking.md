# Mission Control — UI Tracking

## Purpose

This document is the source of truth for Mission Control's UI as the product evolves alongside the domain and backend.

Mission Control ships UI incrementally with each vertical slice rather than waiting for the entire backend to be complete.

Track here:

- product surfaces
- sprint ownership
- UI status
- interaction requirements
- design-system decisions
- reusable components
- prototype links
- implementation links
- unresolved UX questions
- UI debt
- approved branding and tone decisions

---

## Delivery Model

Each feature should move through these states:

1. **Product Defined** — requirements and acceptance criteria are approved.
2. **Prototype** — information hierarchy and interaction are explored, primarily in v0.
3. **UX Approved** — the intended experience is approved.
4. **Architecture Approved** — Claude reviews the data/domain implications.
5. **Implemented** — Cursor implements the production version against real application interfaces.
6. **Verified** — responsive behavior, accessibility, edge states, and acceptance criteria are checked.
7. **Polished** — optional visual refinement after the workflow proves useful.

Prototype code must not silently define financial behavior.

---

## Tool Roles

### ChatGPT — Product / PM

Owns product requirements, user problems, feature scope, business rules, acceptance criteria, prioritization, terminology, UX intent, and product decision logs.

### v0 — UI / UX Prototyping

Primary tool for working UI prototypes, Next.js-compatible layouts, interaction experiments, responsive states, design exploration, synthetic-data screens, and early Vercel preview deployments.

v0 output is considered a product prototype until approved and productionized.

### Figma — Selective Design Exploration

Use when comparing multiple information architectures, mapping a complicated user flow, exploring a larger visual system, or reviewing several high-fidelity directions side by side.

Figma is not a mandatory step for every feature.

### Claude — Staff Architecture Review

Owns architecture review, domain boundary review, schema critique, security and privacy review, expensive-to-reverse design decisions, and identifying UI concepts that imply missing domain rules.

Claude should not redefine product requirements.

### Cursor — Production Implementation

Owns production frontend implementation, domain integration, Supabase integration, migrations, tests, refactors, bug fixing, and implementation-level UX details.

Cursor must implement approved behavior rather than inventing product requirements.

---

# Brand Direction

## Core Metaphor

Mission Control uses a space / flight-deck metaphor.

> Your money has a mission. Mission Control helps you understand the trajectory, protect the plan, and make informed decisions before spending.

The product can feel lightly game-like, but financial truth always wins over theme.

## Brand Personality

Mission Control should feel calm, premium, analytical, futuristic, trustworthy, technically competent, slightly playful, motivating without being childish, and information-dense without feeling overwhelming.

## Space Language Rule

Revised by the design refresh (see UX-009). The space identity is carried **visually** — the deep-space palette, the orbit logomark, and the starfield backdrop on brand moments — not by themed copy. Interface copy is plain language everywhere.

### Brand moments

The landing page, login, the setup wizard's welcome and completion steps, and future celebration / achievement screens may render the space backdrop (`SpaceBackdrop`). Working screens (dashboard, lists, forms, settings) render on a plain canvas.

Stronger Mission Control language remains appropriate for genuine achievement moments (see "Gamification Principle" below), e.g. "Mission complete" when a card is paid off. It is not used for routine chrome: no "Flight Deck", "Initiate launch", "All systems go", "Flight plan", or "Commander".

### Product name

"Mission Control" is the product name and stays everywhere.

### Plain financial language

Use for actual financial decisions and numbers.

Prefer:

- Safe to Spend
- Budget Available
- Goal Progress
- Next Paycheck
- Upcoming Bills
- Debt Balance
- Emergency Fund
- Amount Remaining
- Over Budget
- Projected Payoff Date

Do **not** replace important financial concepts with themed language such as fuel units, thrusters, orbital credits, or financial oxygen.

Clarity always wins over theme.

---

# Gamification Principle

Mission Control may use game-like feedback to make **real financial progress** visible and satisfying.

The product should not manufacture engagement through meaningless points, badges, streaks, XP, or arbitrary levels.

Real financial outcomes are the score.

Examples of meaningful progress moments:

- credit card paid off
- emergency-fund milestone reached
- zero new revolving purchases for a month
- debt utilization threshold crossed
- savings goal fully funded
- promotional balance paid before expiration

Example:

```text
MISSION COMPLETE

CHASE SAPPHIRE
PAID OFF

$15,500 → $0

Monthly payment freed: $___
Interest avoided: $___

Next mission:
AMEX BLUE CASH
```

---

# Core Financial UI Concepts

These concepts must remain visually and semantically distinct.

## Safe to Spend

Cash that can be spent before the relevant horizon without missing committed bills, missing required debt payments, touching protected emergency savings, violating required cash buffers, or relying on uncertain reimbursements or income.

## Budget Available

Amount remaining inside a specific spending plan or bucket.

Safe to Spend and Budget Available are not the same number.

```text
Safe to Spend
$1,500

Discretionary Budget Available
$400
```

## Goal-Safe Spend

Future concept: amount the user can spend without materially delaying active financial goals. This must not be conflated with Safe to Spend.

## Account Balance

The amount reported in an account. It does not necessarily equal spendable cash.

## Committed Money

Money that may still be visible in checking but is already reserved for bills, debt payments, savings, goals, or required buffer.

## Projected vs Actual

Projected, pending, reserved, confirmed, paid, and reconciled states must always be distinguishable.

---

# Initial Information Architecture

Navigation is provisional and should evolve with product learning.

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

Do not expose unfinished navigation purely to make the product appear complete.

### Implemented navigation

The authenticated shell (`src/components/shell/app-shell.tsx`) is a left sidebar, collapsible to an icon rail on desktop and an off-canvas drawer below 768px. It links only routes that exist today:

```text
Dashboard
Plan    — Paychecks, Budgets
Track   — Transactions, Imports
Grow    — Goals, Debts
Settings (pinned to the bottom, above the account / sign-out area)
```

Add Bills, Reconciliation, Accounts, and Simulator to their groups when those routes exist.

---

# Sprint UI Tracker

| Sprint | Product capability                  | Primary surfaces                | Status  |
| ------ | ----------------------------------- | ------------------------------- | ------- |
| 1      | Buckets + Goals                     | Bucket Manager, Goals Overview  | Planned |
| 2      | Accounts + Balances                 | Account Setup, Account Overview | Planned |
| 3      | Transaction Import + Categorization | Import Flow, Transaction Review | Planned |
| 4      | Paychecks + Bills                   | Paycheck Planner, Bills Manager | Planned |
| 5      | Safe to Spend                       | Mission Control Dashboard       | Planned |
| 6      | Reconciliation                      | Monthly Close, Variance Review  | Planned |
| 7      | Debt Engine                         | Debt Command Center             | Future  |
| 8      | Scenario Engine                     | Can I Afford This?              | Future  |

---

# Surface Specifications

## Landing Page

Status: Implemented (`src/app/page.tsx`, `src/components/landing/landing-page.tsx`).

Signed-out visitors to `/` see the public landing page; signed-in users are redirected to `/dashboard` as before.

Structure, top to bottom:

1. Sticky nav — brand, section anchors, Sign in, Get started
2. Hero — one serif headline, one sentence, one primary action
3. Product preview — a framed Safe to Spend card with its breakdown, using the synthetic figures from `docs/financial-domain.md` and captioned as illustrative
4. Feature set — one card per product capability, each badged Available / In progress / Planned
5. Principles — three numbered product principles
6. Closing call to action and footer

Rules:

- The feature badges must match `docs/mission-control-mvp-sprint-tracker.md`. Do not present an unbuilt feature as working — update the `features` list when a sprint ships.
- No invented social proof: no user counts, press logos, testimonials, or performance claims unless they are real and sourced.
- Every claim in the Principles section must stay true of the product (explained calculations, conservative treatment of uncertain money, no bank logins, row-level security).
- Preview figures are synthetic and labeled as such. Never real account data.

Serif display headlines (IBM Plex Serif) are used on this page only.

## Authentication / Login

Status: Implemented (`src/components/auth/login-console.tsx`).

Visual direction:

- deep-space canvas with a sparse, static star field and one orbit arc (`SpaceBackdrop`)
- brand lockup, one plain value statement, and three plain highlights beside a single form card
- no animation

Copy is plain: Email, Password, Sign in, Create account, Sign up. No themed labels.

## Bucket Manager

### Questions

- What did I plan to spend?
- What have I already spent?
- What remains?
- Which buckets are over plan?
- Is this bucket essential, discretionary, debt, or savings?
- How much remains this paycheck?
- How much remains this month?

### Required states

- populated
- empty
- under budget
- near budget
- over budget
- inactive
- loading
- error

### Core interactions

- create bucket
- edit bucket
- deactivate bucket
- set monthly target
- optionally set paycheck target
- select bucket type
- set hard / soft cap
- configure rollover
- inspect bucket transactions

Example:

```text
Dining & Coffee                         On Track

$175 available
of $600 monthly budget

Spent                 $425
Pending                $42
Remaining             $133

This paycheck          $80 remaining
Month                 $133 remaining

12 transactions →
```

Do not treat internal transfers as spending, debt payments as lifestyle spending, or hard-code bucket names into components.

## Goals Overview

### Questions

- What am I working toward?
- How much is funded?
- What needs attention?
- Which goal should receive money next?
- Am I on track for the target date?

### Required states

- not started
- on track
- behind
- funded
- completed
- paused
- no target date

### Core interactions

- create goal
- edit goal
- contribute
- pause
- complete
- link account or debt where supported

Goal completion is an appropriate place for stronger Mission Control language.

## Accounts

Answer: Where is my money? Which cash is spendable? Which is protected? Which balances are liabilities? When was this balance last confirmed?

Distinguish spendable cash, emergency savings, other savings, liabilities, and investments / retirement.

Never visually imply available credit is cash.

## Transaction Import

The experience should be review-oriented, not automation-first.

```text
Upload
→ Parse
→ Detect duplicates
→ Suggest type
→ Suggest merchant
→ Suggest bucket
→ Review
→ Correct
→ Commit
→ Reconcile
```

Review fields:

- date
- raw description
- normalized merchant
- amount
- source account
- transaction type
- suggested bucket
- confidence / rule source where available
- duplicate warning
- transfer warning
- reimbursement warning

The user must approve ambiguous classifications. Bulk actions should be supported when safe.

## Paycheck Planner

### Questions

- What does this paycheck need to cover?
- What is already allocated?
- What remains after allocations?
- What is due before the next paycheck?
- Is this a three-paycheck month?

Example:

```text
Paycheck                    $9,500
Mortgage                  - $5,086
Car                       - $1,336
Debt minimums             -   $900
Savings                   -   $650
Fun                       -   $850
-----------------------------------
Unallocated                  $678
```

Unallocated money must not automatically be labeled Safe to Spend.

## Mission Control Dashboard

Do not finalize until underlying concepts are implemented.

### Primary

- Safe to Spend
- next paycheck / horizon
- explanation

### Secondary

- Budget Available
- goal status
- debt progress
- cash position

### Attention

- upcoming obligations
- budget overages
- promotional deadlines
- unusual transactions
- reconciliation issues

The dashboard should answer questions rather than become a collection of charts.

## Monthly Close / Reconciliation

Questions:

- What did I expect?
- What actually happened?
- Why are they different?
- Did debt decrease?
- Did savings increase?
- Where did I overspend?
- Is anything unexplained?

Unexplained variance is a data-quality issue and should be prominent.

## Debt Command Center

Future surface. Eventually supports current balances, APR, minimums, promotional balances, expiration dates, recommended target, payoff projection, net revolving debt change, and new revolving purchases.

Primary behavioral success:

> Revolving balances decrease without new revolving purchases.

## Can I Afford This?

Future scenario surface.

```text
Purchase: $700 laptop

Safe to Spend now        $1,250
After purchase             $550
Fun budget remaining       $400
Debt target impact       +5 days
Emergency fund impact      None

Recommendation:
Safe with adjustment
```

The UI shows consequences, not simply approval or rejection.

---

# Design System Tracker

| Item                   | Status      | Decision                                                                                                                                                                                     |
| ---------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Component foundation   | **Decided** | Primer React + Primer Primitives is the production foundation, formally resolving the "Primer Decision" below                                                                                |
| Typography             | **Defined** | IBM Plex Sans (UI) and IBM Plex Mono (eyebrow labels), loaded with `next/font` and wired into Primer's `--fontStack-*` tokens. Role scale below.                                             |
| Spacing scale          | **Defined** | `--mc-space-1`…`--mc-space-8` (4/8/12/16/24/32/48/64px), aliasing Primer's `--base-size-*` — `src/app/globals.css`                                                                           |
| Radius                 | **Defined** | `--mc-radius-control` (6px, Primer `--borderRadius-medium`) and `--mc-radius-surface` (12px, Primer `--borderRadius-large`) — `src/app/globals.css`                                          |
| Accent color           | **Decided** | Periwinkle blue on deep space (`#8eb0ff` text / `#3d63dd` emphasis, dark); deep navy (`#1e4a6e`, light). Primary buttons use the accent, not Primer's green.                                 |
| Background hierarchy   | **Decided** | Dark: deep navy canvas (`#0a0e1a`), raised cards (`--mc-surface-card`), darker sidebar (`--mc-surface-sidebar`). Light: warm off-white canvas, white cards. Tokens in `src/app/globals.css`. |
| Surface treatment      | **Decided** | Solid bordered cards (`Card`). No glass / backdrop blur. One `emphasis` card per screen, reserved for the primary metric.                                                                    |
| Dark mode              | **Default** | "Deep space" is the brand default (`DEFAULT_COLOR_MODE` in `src/lib/theme/color-mode.ts`), superseding the light default from `docs/design-refresh-02-theme-toggle.md`.                      |
| Light mode             | Selectable  | Settings → Appearance (Light / Dark / Match system), persisted in the `mc-color-mode` cookie.                                                                                                |
| Responsive breakpoints | **Defined** | 768px: sidebar becomes a drawer. 900px: dashboard and review grids collapse to one column.                                                                                                   |
| Icon system            | Decided     | `@primer/octicons-react` (already in use throughout)                                                                                                                                         |

### Typography Scale (Design Refresh Ticket 1)

Roles map onto Primer Primitives' existing functional typography tokens (`@primer/primitives/dist/css/functional/typography/typography.css`) rather than inventing new sizes. Two roles have no Primer equivalent and get a Mission Control-specific token instead, defined in `src/app/globals.css`.

| Role             | Source                                                        | Notes                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Display          | `--text-display-shorthand`                                    | Rare — setup wizard hero only                                                                                                                                                                     |
| H1               | `--text-title-shorthand-large`                                | Page title                                                                                                                                                                                        |
| H2               | `--text-title-shorthand-medium`                               | Section title                                                                                                                                                                                     |
| H3               | `--text-title-shorthand-small`                                | Card / subsection title                                                                                                                                                                           |
| Body             | `--text-body-shorthand-medium`                                | Default body text                                                                                                                                                                                 |
| Small            | `--text-body-shorthand-small`                                 | Captions, metadata                                                                                                                                                                                |
| Label            | `--text-caption-shorthand`                                    | Eyebrow / uppercase tag — apply `text-transform: uppercase` and letter-spacing at the component level; Primer's caption token doesn't include those                                               |
| Financial Metric | `--mc-financial-metric-size` / `--mc-financial-metric-weight` | New token (Primer has no equivalent at this size); always paired with `font-variant-numeric: tabular-nums`. Formalizes the existing `.statBig` pattern in `src/components/ui/surface.module.css`. |
| Table Numeric    | `--text-body-shorthand-small` + `tabular-nums`                | Inline figures in rows/tables; no new token needed                                                                                                                                                |

## Primer Decision — Resolved

**Decided: Option A. Primer React + Primer Primitives is the production foundation.**

Production code already uses Primer throughout (not shadcn/ui as `docs/architecture.md`'s original stack list suggested), and `docs/design-refresh-01-tokens.md` builds the new design-token layer on top of Primer Primitives rather than replacing it. `docs/architecture.md`'s "Initial stack" section has been updated in the same change to list Primer React + Primer Primitives in place of shadcn/ui, so it no longer contradicts the actual implementation.

Tailwind remains in the codebase (`src/app/globals.css`, `src/components/ui/page-heading.tsx`) but should not expand — `page-heading.tsx` is a one-off holdout to be migrated onto Primer tokens when a ticket touches it. `styled-components` (`src/components/styled-components-registry.tsx`) stays scoped to the auth module's existing CSS-module setup.

Do not allow a fourth UI system to accumulate. New components go through Primer + the Mission Control token layer in `src/app/globals.css`.

<details>
<summary>Original options considered (resolved above)</summary>

v0 currently uses Primer. This is acceptable during prototyping.

### Option A — Primer becomes production foundation

Update architecture documentation and standardize on Primer.

### Option B — Primer remains prototype-only

Cursor translates approved interactions into the production component system.

</details>

---

# Semantic States

Define visual tokens for success, warning, danger, informational, projected, pending, confirmed, protected, over-budget, under-budget, and goal-complete.

Color must never be the only state indicator.

---

# Shared Component Tracker

| Component                | Purpose                       | Status                                                              |
| ------------------------ | ----------------------------- | ------------------------------------------------------------------- |
| `Money`                  | Consistent currency rendering | Planned                                                             |
| `Card`                   | Bordered surface              | Built                                                               |
| `FinancialMetric`        | Tabular-numeral figure        | Built                                                               |
| `PageHeader`             | Page title block              | Built                                                               |
| `PlannedFeature`         | "Not built yet" route state   | Built                                                               |
| `MetricCard`             | Primary financial metric      | Composed from `Card` + `FinancialMetric`; no separate component yet |
| `StatusBadge`            | Semantic state (icon + label) | Built                                                               |
| `BudgetProgress`         | Planned vs actual             | Planned                                                             |
| `GoalProgress`           | Goal funding status           | Planned                                                             |
| `MoneyBreakdown`         | Explain calculated totals     | Planned                                                             |
| `FinancialTable`         | Dense financial records       | Planned                                                             |
| `EmptyState`             | First-use guidance            | Built                                                               |
| `ConfirmFinancialAction` | Sensitive action confirmation | Planned                                                             |
| `DateHorizon`            | Calculation period            | Planned                                                             |
| `ProjectionBadge`        | Projected vs actual           | Planned                                                             |

Build shared components from repeated needs rather than speculatively.

---

# Money Display Rules

1. Use locale-aware currency formatting.
2. Preserve cents when materially relevant.
3. Large dashboard values may omit cents where appropriate.
4. Negative amounts must be unambiguous.
5. Never rely solely on red / green.
6. Account Balance, Safe to Spend, and Budget Available require distinct labels.
7. Projected values must be labeled.
8. Never represent available credit as cash.

---

# Responsive Strategy

Mission Control is desktop-first but responsive.

Priority:

1. desktop
2. tablet
3. mobile web

Dense financial tables may become cards or detail drawers on smaller screens.

Critical decision surfaces such as Safe to Spend and transaction review must remain usable on mobile.

---

# Accessibility

Feature completion includes keyboard navigation, visible focus states, semantic headings, proper form labels, accessible tables, adequate contrast, screen-reader icon labels, non-color status indicators, reduced-motion support, and accessible error messaging.

Accessibility is not deferred to final polish.

---

# Prototype Tracking Template

```md
### [Feature / Surface]

Status:
Sprint:
Owner:

Product requirement:
[path/link]

v0 prototype:
[link]

Vercel preview:
[link]

Figma:
[link if applicable]

Production route:
[path]

Implementation PR:
[link]

Approved interaction decisions:

- ...

Rejected alternatives:

- ...

Open UX questions:

- ...

Known UI debt:

- ...
```

---

# UX Decision Log

## UX-001 — UI ships with vertical slices

UI is developed alongside each product/domain sprint because interaction design exposes missing requirements and prevents backend-first architecture from dictating an awkward product.

## UX-002 — v0 is the default prototyping environment

Use v0 for most working UI prototypes because it aligns closely with the Next.js / Vercel frontend workflow and allows live interaction early.

## UX-003 — Vercel preview is the design review environment

Deploy prototypes to Vercel previews when useful so UX can be evaluated as a real interactive product.

## UX-004 — Figma is selective

Use Figma when canvas-based exploration adds value rather than as a mandatory gate.

## UX-005 — Dashboard comes after underlying concepts

Do not finalize the primary dashboard before buckets, goals, transactions, accounts, paychecks, and Safe to Spend are understood.

## UX-006 — Explainability over decoration

Important financial metrics should expose their calculation or underlying line items.

## UX-007 — Space metaphor has boundaries

Branding and microcopy may be strongly themed. Financial values, decisions, warnings, and obligations use plain language.

## UX-008 — Real financial progress is the game

Gamification reflects real outcomes rather than manufactured engagement metrics.

## UX-009 — Space identity is visual, copy is plain

The design refresh keeps the space color scheme and brand but drops themed chrome copy. The identity lives in the palette, logomark, and the backdrop on brand moments; every label, button, and status reads as plain financial software. Supersedes the "heavy theme" copy allowance for login and onboarding. Deep space (dark) is the default theme; light remains selectable.

---

# Agent Rules for UI Work

Before UI work, agents must read:

- `docs/vision.md`
- `docs/product.md`
- `docs/rules.md`
- `docs/financial-domain.md`
- `docs/architecture.md`
- `docs/ui-tracking.md`

Agents must not invent financial calculations inside components, treat synthetic prototype behavior as authoritative, hide projected / actual distinctions, hard-code user-specific financial values, introduce undocumented product concepts, add charts simply to fill space, silently change approved interactions, or over-theme critical financial language.

Agents should reuse approved components, implement required states, include loading / error / empty states, test responsiveness, preserve accessibility, flag product ambiguity, and update this document when surface status changes.

---

# Current Next Step

## Sprint 1 — Buckets + Goals

### Product

- finalize bucket behavior
- finalize goal behavior
- define acceptance criteria

### UI

- prototype Bucket Manager in v0
- prototype Goals Overview in v0
- continue the approved Mission Control visual direction
- test the balance between space branding and plain financial language
- establish initial design-system direction

### Architecture

- Claude reviews bucket / goal persistence and domain boundaries

### Implementation

- Cursor builds the approved vertical slice against real persisted data

The sprint is complete only when the feature works end to end and all required UI states have been verified.
