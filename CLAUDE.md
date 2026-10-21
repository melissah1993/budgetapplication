# CLAUDE.md — Mission Control

Before planning or modifying code, read all files in `docs/`. Start with `docs/agent-handoff.md`: current state, the next tasks in order, and the traps that aren't obvious from the code.

Treat `docs/rules.md` and `docs/financial-domain.md` as authoritative for financial calculations and product behavior.

The beta roadmap and the verified status of every feature are in `docs/mission-control-mvp-sprint-tracker.md`; acceptance criteria are in `docs/beta-release-criteria.md`. Update the tracker in the same pull request that changes a feature's status.

Do not silently change a documented rule. When implementation requires a rule change, propose the change first and update the relevant documentation in the same pull request.

## Product purpose

Mission Control is a personal finance decision-support app. It helps users project:

1. Safe-to-spend before the next paycheck
2. Next debt payment priorities
3. Purchase impact on debt, savings, and cash flow
4. Monthly spending breakdown
5. Whether credit-card balances are declining without new charges

Users are paid biweekly (typically twice per month, occasionally three times).

## Financial rules (mandatory)

- Money: integer cents as `bigint` in domain code (per docs/architecture.md); serialize to string/number only at UI/API boundaries
- APR: basis points
- Transfers between own accounts ≠ income/spending
- Credit-card purchases and payments are separate types
- Reimbursements ≠ available cash until received
- Emergency savings excluded from safe-to-spend
- Committed bills excluded from safe-to-spend
- Promotional balances require expiration dates
- Deferred-interest promos must be flagged before expiration
- Recurring bills assignable to paychecks
- Support three-paycheck months
- Debt optimizer separate from UI (`src/domain/debt/debt-optimizer.ts`)
- Calculations are pure functions with unit tests
- Use projections and labeled assumptions — never certainty language
- UTC storage, user timezone at boundaries
- **Never use real personal financial data** in prompts, logs, fixtures, screenshots, or source control

## Architecture conventions

- Next.js App Router under `src/app/`
- Feature modules (UI-facing types and orchestration) under `src/features/`
- Pure, framework-independent domain/financial logic under `src/domain/`, organized by subdomain (`accounts/`, `cash-flow/`, `ingestion/`, `paychecks/`, `debt/`, `reimbursements/`, `budgets/`, `goals/`, `categorization/`, `plan-suggestions/`, `reconciliation/`, `scenarios/`). Domain functions must not import from `src/app`, `src/features`, `src/server`, or `src/lib/supabase`, and must not read the wall clock — take dates/times as explicit inputs.
- Authoritative entity catalog: `docs/data-model.md` (Sprint 1 buckets/periods/merchants/goals). Keep docs in sync with migrations.
- Generic, non-financial infrastructure helpers under `src/lib/`: `src/lib/csv/` (CSV tokenizer and limits), `src/lib/dates/` (UTC/date primitives, statement date parsing), `src/lib/supabase/` (DB clients), `src/lib/validation/` (Zod schemas), `src/lib/money/format.ts` (display formatting and account masking — presentation only, not calculations)
- Components must not query Supabase directly; route through `src/server/repositories/` (persistence + DB-type-to-domain-type mapping) and `src/server/services/` (composes repositories with `src/domain/` pure functions)
- SQL migrations in `supabase/migrations/` (source of truth)
- Generated DB types in `src/types/database.ts`

## Commands

```bash
pnpm dev
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm build
pnpm supabase:start
pnpm supabase:stop
pnpm db:reset
pnpm db:types
pnpm seed:demo   # requires DEMO_USER_ID
```

## Pre-flight checks (mandatory before treating any task as done)

Run all of these before reporting a task complete, not just the one that seems relevant:

```bash
pnpm install     # only if package.json changed since last install — see below
pnpm typecheck
pnpm lint
pnpm test
pnpm format:check
```

Run `pnpm build` too for anything touching routing, config, or dependencies — `dev` mode hides some failures `build` catches.

- **Dependency drift**: if `package.json` has changed (yours or a pulled commit) and `node_modules` wasn't reinstalled, the dev server fails at runtime with confusing resolution errors (e.g. missing CSS imports from a package) rather than a clear "module not found." Diff `package.json` against what's actually in `node_modules/<pkg>/package.json` when a dependency-shaped error shows up, and run `pnpm install` before debugging further.
- **Formatting false positives**: line endings are pinned to LF via `.gitattributes` (`* text=auto eol=lf`). If `pnpm format:check` suddenly flags a large fraction of the repo at once, that's almost certainly a line-ending mismatch, not real drift — confirm with `git diff --ignore-space-at-eol -- <file>` before running `pnpm format` broadly. A `--write` across many files with no reviewable diff is a sign something's wrong, not a fix.
- **Testing authenticated UI**: pages under `src/app/(protected)/` require a logged-in session, which requires local Supabase (`pnpm supabase:start`, needs Docker). If Docker isn't available, say so explicitly and fall back to source-level review — do not claim a page was "verified" or "checked in the browser" without an actual authenticated render.

## Security constraints

- Never expose Supabase service-role key to the browser
- No secrets in source control
- Validate inputs with Zod
- Enforce authorization server-side and via RLS
- Do not log transaction descriptions, account numbers, balances, or CSV contents in production
- Mask account identifiers in UI; never store more than the last four digits
- Never collect bank credentials; Plaid tokens are encrypted outside the database's reach and stay server-side
- Never retain original statement files; parse in the browser where feasible
- Never send financial data to third-party AI services, analytics, or error reports
- Follow `docs/privacy-architecture.md` for any change to imports, accounts, transactions, logging, or third-party services

## Definition of done (infrastructure)

- Migrations apply via `supabase db reset`
- Auth protects placeholder routes
- Domain calculations tested
- CSV import interfaces + generic parser tested
- CI passes lint/typecheck/test/build
- Documentation complete

## Out of scope

- Polished dashboard UI
- Live Plaid/bank connectivity (a Sandbox proof of concept is planned post-foundation; see `docs/privacy-architecture.md`)
- AI API integration
- Production deployment
