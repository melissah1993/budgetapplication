# Agent Handoff

What a coding agent needs to pick up Mission Control where the last session left off: where things stand, what to build next, and the conventions and traps that aren't obvious from the code.

**As of 2026-10-22, Phase 5 is implemented** on stacked pull requests that are not merged. `main` before this change was `a7fc49d` (PR #59). Status per item lives in [mission-control-mvp-sprint-tracker.md](mission-control-mvp-sprint-tracker.md); this file explains it and says how to work.

## Read first

1. `CLAUDE.md`: mandatory rules, commands, and pre-flight checks.
2. This file.
3. [rules.md](rules.md) and [financial-domain.md](financial-domain.md). These are authoritative for every calculation. Don't change a rule silently: propose it, and update the doc in the same PR.
4. [mission-control-mvp-sprint-tracker.md](mission-control-mvp-sprint-tracker.md) (status) and [beta-release-criteria.md](beta-release-criteria.md) (acceptance).
5. [data-model.md](data-model.md) and [privacy-architecture.md](privacy-architecture.md), before touching the schema, imports, accounts, transactions, logging, or third parties.
6. [statement-onboarding.md](statement-onboarding.md) §11. ONB-15 to ONB-18 are implemented.

---

## Where things stand

| Phase                     | State                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 Design system           | Built: tokens, theme, primitives, shell, money inputs (`CurrencyInput`, `PercentageInput`), the shared `Money` display, grouped amounts. **Open:** the accessibility and responsive pass.                                                                                                                                                                                        |
| 1 Financial plan          | Built and tested end to end (setup, Budgets, Goals, dashboard). **Not signed off:** each criterion still has to be checked off.                                                                                                                                                                                                                                                  |
| 2 Accounts + transactions | Built and tested end to end: accounts, statement-first onboarding (ONB-0 to ONB-14, behind `NEXT_PUBLIC_STATEMENT_ONBOARDING`, **off in production**), `/imports`, the `/transactions` ledger, audited corrections. Not signed off.                                                                                                                                              |
| 3 Paychecks + bills       | Built and tested end to end: pay schedules, paydays marked received or skipped, recurring bills, bills assigned to paychecks, the obligations timeline, and the onboarding hand-offs (ONB-15 to ONB-17).                                                                                                                                                                         |
| 4 Safe to Spend           | Horizon, stale balances, card-paid bills, the cash buffer, and pending authorizations are in. **The amount is still withheld**: `SAFE_TO_SPEND_AMOUNT_RELEASED = false` in `src/server/services/safe-to-spend-service.ts`. The dashboard says "Inputs on file" until the calculation review.                                                                                     |
| 5 Debts                   | `/debts` records a balance, minimum, and APR history, shows an interest-aware payoff projection, and flags deferred-interest balances at 90, 60, 30, 14, and 7 days. A linked debt-payoff goal reads that debt and its funding bucket. Original promo amount, start date, retroactive interest, and allocation rules are not stored. The Safe to Spend amount is still withheld. |
| 6 Beta readiness          | Not started.                                                                                                                                                                                                                                                                                                                                                                     |

---

## What to build next, in order

Phase 5 is implemented on stacked pull requests that are not merged yet. The next work is the Phase 6 calculation review. Do not start it until asked. The Safe to Spend amount stays withheld until that review.

### 1. Phase 4: make Safe to Spend trustworthy, then release it

ONB-15 to ONB-18 are done. Take-home pay becomes a pay schedule only when the user ticks "Save as my pay schedule". Recurring statement charges are offered as bills, all off until ticked, and saved through `BillsService` after the plan commits. Completion links to Paychecks or Bills for anything setup did not save. `complete_statement_onboarding` is unchanged. Safe to Spend reserves a bill only when it is paid from checking or cash.

The horizon uses today in the user's timezone. A spendable balance older than 7 days, or never confirmed, is still used and flagged (`rules.md` Safe to spend #11). Settings saves the cash buffer. Pending authorizations are unsettled cash leaving a spendable account (`rules.md` Safe to spend #13). Confirmed income is already defined (`rules.md` Safe to spend #9).

Status and notes are in the tracker under Phase 4.

- **Release the amount.** Review the calculation (and Phase 6's "Financial calculation test review"), then flip `SAFE_TO_SPEND_AMOUNT_RELEASED`. The tests already pass `releaseAmount: true` where they need the amount. Statement files still leave pending rows out of the ledger; a hold the ledger does not have is reserved with the cash buffer.

### 2. Phase 5: basic debt tracking

`/debts` records a balance, a minimum, and an APR with history, and can link a credit card, loan, or mortgage. An active minimum is reserved from Safe to Spend. Linking the account stops that account's bills from being reserved as well, because the minimum covers them (`rules.md` Bills #3). The same screen projects a payoff from that minimum: interest is charged first, and a payment that does not cover the month's interest has no payoff date (`rules.md` Debt #15).

A debt-payoff goal can link one debt. The card shows that debt's balance, and the payoff projection uses the funding bucket's monthly amount as the payment (`rules.md` Savings and goals #14). `goals.linked_debt_id` is a composite key.

`/debts` also records a promotional balance: remaining amount, expiration, and whether it is deferred interest. Deferred interest is flagged at 90, 60, 30, 14, and 7 days, and the flag stays up between those marks (`rules.md` Promotional financing #3). `debt_promotions.debt_id` is a composite key. Original amount, start date, estimated retroactive interest, and payment allocation rules are not stored (`rules.md` Promotional financing #1, #4, and #5).

`src/domain/debt/` has tested logic for the optimizer. The optimizer UI is post-beta. Phase 5 criteria 5.1–5.8 are implemented. Do not start Phase 6 until asked.

### 3. Loose ends

- **SEC-2:** a CI check, with an allowlist that may only shrink, of the single-column foreign keys to user-owned rows that remain (`privacy-architecture.md` G17).
- **Sign-offs:** check off the criteria for Phases 1–3 in `beta-release-criteria.md` and mark them Complete.
- **The Phase 0 accessibility and responsive pass.**
- **CSV formula-injection** limits are domain logic only. Wire them in when exports land (Phase 6).

### 4. Phase 6: beta readiness

The tracker lists it all:

- Stripe for the $2/month plan, with access controls;
- data export and account deletion, with a deletion record that outlives the account;
- a privacy policy that states the backup limits;
- error monitoring that scrubs financial data;
- security headers and rate limits (G18);
- security testing against the threat model;
- a mobile pass;
- **last**, turning on `NEXT_PUBLIC_STATEMENT_ONBOARDING` in production. That's a Vercel setting, so the user does it.

---

## How the code fits together

- **Domain (`src/domain/`) is pure.** No clock, no I/O, no framework imports. Dates come in as ISO strings (`YYYY-MM-DD`). Money is `bigint` cents. Key modules:
  - `paychecks/schedule.ts`: paydays projected from a schedule. `paychecks/received.ts`: received or skipped paydays and confirmed income.
  - `cash-flow/bills.ts`: due dates. `cash-flow/bill-funding.ts`: which paycheck covers each bill.
  - `cash-flow/safe-to-spend*.ts`, `cash-flow/ledger.ts`, `cash-flow/corrections.ts`.
  - `ingestion/`, `categorization/`, `plan-suggestions/`: the statement pipeline.
- **Derived, not stored.** Paydays, bill due dates, bill funding, suggestions, and projections are all computed on read. Rows exist only for what the user decides or records: schedules, bills and their funding rule, a payday marked received or skipped.
- **Features (`src/features/<feature>/`)** build view models: plain strings and labels. Components render them and compute nothing.
- **Server:** a server action (`src/server/actions/`) authenticates, validates with Zod (`src/lib/validation/`), calls a service (`src/server/services/`), which calls a repository (`src/server/repositories/`), then `revalidatePath`s **every screen that shows that data**. Pay schedules and bills each refresh both `/paychecks` and `/bills`, plus `/dashboard`.
- **Client views** call `router.refresh()` after a dialog save. That's redundant now (see the next section) but harmless.
- **Server components may pass `bigint` props to client components;** React 19 serializes them.

## Traps and conventions

- **No `loading.tsx` and no `<Suspense>` around pages.** Next.js 15.4.2–16.1 can drop a server action's update for a page inside a Suspense boundary (vercel/next.js#87529). That was the "page keeps old data after a save" bug. `src/app/__tests__/no-suspense-boundaries.test.ts` enforces this. Upgrading to Next 16.2+ would allow them again, but re-check first.
- **Money:**
  - `parseFloat` is a lint error.
  - Parse with `src/lib/money/parse.ts` and format with `src/lib/money/format.ts`. `formatCents` groups thousands.
  - Use `CurrencyInput` or `PercentageInput` for entry. Unreadable text reports `null`, so a form never saves a stale value.
- **Dates:** `resolveUserToday` gives "today" in the user's timezone, in pages and actions. Display helpers live in `src/lib/dates/format.ts`: `formatIsoDateWithWeekday` gives "Fri, Oct 30, 2026" and `formatIsoMonthDay` gives "Oct 30". Projections never use certainty language: say expected, planned, projected.
- **Labels in forms must not share a prefix.** Playwright finds fields by label regex, so two labels starting "Paid from" broke the bills test in PR #52.

## Database and migrations

- **Never run migrations, seeds, or `db:reset` against `.env.local`.** It points at the **hosted production** project. Migrations are applied by CI, and by Supabase's preview branch per PR.
- **New user-owned table:** enable RLS, add four policies, and `GRANT` to `authenticated` and `service_role`. A from-scratch database grants nothing by default.
- **Tenant-scoped foreign keys (G17):** reference `(user_id, id)`, adding a `UNIQUE (user_id, id)` on the target if it's missing.
  - Use `ON DELETE SET NULL (column)` so only that column is cleared.
  - Do this in the migration that first lets the app write the table.
  - Still single-column: `paycheck_allocations` (not written; funding is derived), `recurring_bills.bucket_id`, `budget_periods.paycheck_id`, `goals.linked_account_id`, `debt_payments`, `goal_contributions`, `reimbursements`, and `merchant_aliases`.
- **New CHECKs on old tables** go in as `NOT VALID` when hosted rows might predate them.
- **Write paths:**
  - Single-table features (pay schedules, bills, paychecks) write directly under RLS.
  - Multi-table atomic writes use `SECURITY INVOKER` RPCs.
  - Invariants that must hold on every path use triggers: `guard_transaction_correction`, `categorization_rules_guard`.
- **`src/types/database.ts` is edited by hand** unless local Supabase runs `pnpm db:types`.
  - Keep keys alphabetical, and relationships alphabetical by `foreignKeyName`.
  - CI's "Check generated types match migrations" compares it exactly.
- **Each feature has `scripts/<feature>.integration.sql`.** It runs as `authenticated`, with cross-tenant cases. Register it in `.github/workflows/ci.yml` and in `src/server/__tests__/schema-hardening.integration.ts`.

## Testing and verification

- **Pre-flight before calling anything done:** `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm format:check`, and `pnpm build` for anything touching routes, config, or dependencies.
- **Unit tests run in Vitest's node environment** (no jsdom). Render with `renderToStaticMarkup`.
  - Primer `Dialog` needs `document`, so test dialogs through Playwright.
  - `IconButton` names render as tooltip text, so match `>Edit Name</span>`.
  - Mock `@/server/actions/*` and `next/navigation` in render tests.
- **The SQL and Playwright tests run in CI only.** Docker wasn't available on the main development machine as of 2026-10-21; check `docker info` before assuming either way.
  - CI runs a production build with the statement flag on.
  - Specs use synthetic data and dates relative to today in UTC.
  - Never claim a signed-in browser check that didn't happen.
- **Visual checks without signing in:**
  1. `git worktree add --detach <scratch>/bc HEAD`.
  2. Add `src/app/ui-check/<name>/page.tsx`, which renders the real view inside `AppShell` with a synthetic view model.
  3. Add placeholder `NEXT_PUBLIC_SUPABASE_*` values in that copy's `.env.production.local`.
  4. Run `pnpm build`, then `next start -p 3111`.

  Never commit `ui-check`. The same setup reproduced the stale-save bug.

- **When the browser pane is hidden,** streamed pages may not hydrate. A screenshot wakes the page.

## Git, PRs, CI

- **Pull requests.** Group related work in one PR. Split when a change can affect other modules (cash flow, bill funding, Safe to Spend, the schema), and say so before starting so it can be reviewed on its own. Update the tracker in the same PR. Branch from `main`, or stack on an open PR the work depends on and say the merge order.
- **The user merges; agents don't.** After a merge, confirm `gh pr view <n> --json state` says `MERGED` before deleting the branch: deleting an open PR's branch closes it.
- **Commit with the repository's configured `git config user.email`.** Commits from the user's other address are blocked by Vercel.
- **Attribution:** commit messages end with the `Co-Authored-By` line, and PR descriptions end with the "Generated with Claude Code" line.
- **Stacked PRs.** When several open PRs edit the tracker, stack them on each other's branches and say the merge order.
- **Supabase preview branches have a concurrency limit.** Several open PRs with migrations can make the Vercel preview fail for reasons unrelated to the code.
- **Vercel and Supabase bot comments need no reply.**
- **Flaky end-to-end retries** in the accounts, bucket, or goal tests were the stale-save bug, fixed in PR #51. If they return, check for a Suspense boundary first.

## Windows shell traps

The machine runs Windows with Git Bash and PowerShell.

- Heredocs, `node -e`, and template strings mangle backslashes and backticks in regexes and shell line continuations. For non-trivial edits, write the script to a scratch file with an editor tool, and check the result.
- Prettier reflows tables and comments, so a later edit that matches on exact text can miss. Re-read the text before matching on it.
- To remove a scratch `node_modules`, mirror an empty folder over it with `robocopy /MIR`, then delete it.

## Privacy and safety

`CLAUDE.md` and `privacy-architecture.md` are binding:

- no real financial data in code, tests, logs, fixtures, or screenshots;
- statements are parsed in the browser and never stored;
- nothing goes to AI or analytics services;
- last four digits at most;
- RLS and server-side authorization everywhere.

## Waiting on the user

- **Rotate production secrets (G12).** Keep them only in Vercel and GitHub, and off the development machine.
- **Turn on `NEXT_PUBLIC_STATEMENT_ONBOARDING` in Vercel and redeploy,** last, just before the private alpha.
- **Decisions still to make:**
  - how to handle pending authorizations (Phase 4);
  - when to upgrade to Next 16;
  - sign-off of Phases 1–3.
