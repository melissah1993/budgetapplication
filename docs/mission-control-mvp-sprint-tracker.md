# Mission Control — Beta Roadmap and Sprint Tracker

> Working roadmap for the paid beta. Update this file in the same pull request
> that changes a feature's status. It is a checklist, not a rulebook: where it
> disagrees with `rules.md` or `financial-domain.md`, those win and this file
> gets corrected.

**Last verified against the repository:** 2026-10-21, `main` at `d08f099`
(after PR #52). CI results — unit, SQL integration, and Playwright — were
checked for every PR from #45 to #52. Handoff notes for coding agents:
[agent-handoff.md](agent-handoff.md).

Acceptance criteria for each phase live in [beta-release-criteria.md](beta-release-criteria.md).

## Product direction

Mission Control helps users understand where their money goes, what they need
to pay, what they can safely spend, and whether they are progressing toward
their financial goals. The primary differentiator is an explainable,
trustworthy Safe to Spend calculation.

The beta is a paid release: a $2/month founding-member plan.

## Status states

Use these states and no others. A feature is never "Complete" because a pure
function or a placeholder page exists.

| State               | Meaning                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Not started         | No user-facing path. A database table or a read-only repository on its own still counts as not started.             |
| Domain logic only   | Pure functions with unit tests exist; nothing a user can reach calls them.                                          |
| UI only             | A screen or component exists but is not backed by persisted data.                                                   |
| Persisted and wired | Works against the real database through the app. Unit and service tests pass; not yet proven by an end-to-end test. |
| Tested end-to-end   | Covered by a passing Playwright flow, or a database integration test where the behavior lives in SQL.               |
| Complete            | Tested end-to-end **and** meets the phase's acceptance criteria in `beta-release-criteria.md`.                      |
| Blocked             | Cannot proceed; the blocker is named next to the item.                                                              |

---

## Phase 0 — Design System v2

**Goal:** a professional financial-planning interface: light and dark themes,
restrained branding, clear typography, reusable components, responsive
layouts.

The current redesign is kept as is. Do not reintroduce the earlier themed
copy ("Flight Deck", "All systems go", and similar); see `ui-tracking.md`
UX-009.

| Item                                                                                                     | Status              | Notes                                                                                                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Design tokens (color, spacing, radius, type scale)                                                       | Persisted and wired | `src/app/globals.css`                                                                                                                                                                                                                                                              |
| Light / dark / match-system theme                                                                        | Persisted and wired | Stored in the `mc-color-mode` cookie; toggle in sidebar, login, landing                                                                                                                                                                                                            |
| Core primitives (`Card`, `FinancialMetric`, `PageHeader`, `StatusBadge`, `EmptyState`, `PlannedFeature`) | Persisted and wired | In use across the app                                                                                                                                                                                                                                                              |
| Sidebar shell, responsive drawer                                                                         | Persisted and wired |                                                                                                                                                                                                                                                                                    |
| Login, landing page, setup wizard restyle                                                                | Persisted and wired |                                                                                                                                                                                                                                                                                    |
| Dashboard on the new primitives                                                                          | Persisted and wired | Overview shows safe to spend, confirmed cash as of today, and actual income and spending when those records exist. An in-progress month is not compared with a finished month. Category and income charts use the ledger. Cash-flow forecast is omitted until a projection exists. |
| Money inputs (`CurrencyInput`, `PercentageInput`)                                                        | Persisted and wired | Design-refresh ticket 4. `CurrencyInput` takes take-home pay on `/paychecks`; `PercentageInput` is built and unit tested but not used yet. The setup wizard still uses plain number inputs.                                                                                        |
| Shared `Money` display component with locale grouping                                                    | Persisted and wired | `formatCents` groups thousands (`$2,000.00`) on every screen; `Money` renders the ledger's signed amounts.                                                                                                                                                                         |
| Accessibility and responsive verification pass                                                           | Not started         | Required before Phase 0 can be marked Complete.                                                                                                                                                                                                                                    |

---

## Phase 1 — Financial Plan (Sprint 1)

**Goal:** a user creates a monthly plan, connects goals to recurring
allocations, sees labeled savings forecasts, and can manage all of it after
setup.

**Core model:** `Income → Buckets → Goals → Forecasts`

### Sprint 1A — Foundation

| Item                                                | Status              |
| --------------------------------------------------- | ------------------- |
| Authentication, protected routes, application shell | Persisted and wired |
| First-run setup wizard (buckets, goals, review)     | Persisted and wired |
| Placeholder routes for unbuilt sections             | UI only             |

Sign-in can email a password reset link (`/login?mode=reset`). The link returns through `/auth/callback` to `/login/update-password` and works once: a second click does not sign anyone in. The new-password form appears only for the session that link started, within 15 minutes, and saving signs out every session. The notice does not say whether the email has an account.

### Sprint 1B — Buckets → Goals

Ticket numbers refer to [sprint-1b-implementation-plan.md](sprint-1b-implementation-plan.md).

| Ticket | Item                                                            | Status              | Notes                                                                                                                                                                                                                                                                                                                                                                  |
| ------ | --------------------------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1      | Scope and documentation reconciled                              | Complete            | Docs only.                                                                                                                                                                                                                                                                                                                                                             |
| 2      | Schema hardening (tenant composite keys, unique monthly period) | Tested end-to-end   | `scripts/schema-hardening.integration.sql` runs in CI.                                                                                                                                                                                                                                                                                                                 |
| 3      | Setup no longer pairs targets by row order                      | Persisted and wired | Superseded by ticket 5: the amount now lives on the bucket row.                                                                                                                                                                                                                                                                                                        |
| 4      | Recurring monthly targets carry into new months                 | Tested end-to-end   | `scripts/setup-plan.integration.sql` passes in CI: carry-forward, overrides (including an explicit $0), and unchanged history. Database level only — no browser test yet.                                                                                                                                                                                              |
| 5      | Atomic setup persistence and input validation                   | Tested end-to-end   | One `save_setup_plan` transaction; Zod at the boundary. The same script passes in CI for rollback, repeat submission, and tenant isolation. Database level only — no browser test yet.                                                                                                                                                                                 |
| 12     | Dashboard truthfulness                                          | Persisted and wired | Planned allocation instead of "remaining"; Safe to Spend unavailable until its inputs exist. Layout, dialogs, both themes, and a 375px width were checked in a browser with synthetic data; not yet checked against a signed-in session.                                                                                                                               |
| 6      | Goal amount semantics (savings accumulation vs debt balance)    | Persisted and wired | Amounts are a tagged type (`savings` or `debt`) above the repository; the stored convention, the funded-amount authority, and the debt expiry are documented in `data-model.md`. `is_emergency` is derived from `goal_type` by a trigger.                                                                                                                              |
| 7      | Budgets tab, read                                               | Persisted and wired | `/budgets` lists active buckets by purpose with planned amount, limit, and funded goal; empty, archived, loading, error, and setup-incomplete states. Planned amounts only. Layout, dialogs, both themes, and a 375px width were checked in a browser with synthetic data; not yet checked against a signed-in session.                                                |
| 8      | Budgets tab, create / edit / archive                            | Persisted and wired | Create, rename, retarget, retype, change limit, archive (with a warning naming the goal), restore. No delete. Atomic writes with an audit event; covered by `scripts/setup-plan.integration.sql`. In the browser, `e2e/financial-plan.spec.ts` creates, renames, retargets, retypes, archives, and restores a bucket (criterion 1.7; passes locally, CI pending).      |
| 9      | Goals tab, read                                                 | Persisted and wired | `/goals` lists every goal with type, priority, status, progress, its funding bucket and that bucket's monthly amount, a labeled projection, and its assumptions. Debt goals, unfunded goals, and paused goals each say why they have no projection.                                                                                                                    |
| 10     | Goals tab, create / edit / relink / pause / archive             | Persisted and wired | Create, edit, relink atomically, pause, resume, complete, archive, reactivate. No delete. Funding compatibility and one-bucket-one-goal enforced server-side. Covered by `scripts/setup-plan.integration.sql`. In the browser, `e2e/financial-plan.spec.ts` creates, edits, pauses, resumes, archives, and relinks a goal (criterion 1.8; passes locally, CI pending). |
| 11     | Required-allocation solver                                      | Persisted and wired | `src/domain/goals/required-monthly-allocation.ts`, the inverse of the trajectory, unit tested against it. Each savings goal with a target date shows the amount needed per month beside what its bucket gives now.                                                                                                                                                     |
| 13     | End-to-end test: Setup → Budgets → Goals → Dashboard            | Tested end-to-end   | `e2e/financial-plan.spec.ts` passes in CI's `e2e` job against local Supabase: setup, edit a bucket and watch the goal move and the dashboard follow, edit a goal and see the bucket stay, archive the bucket, and a second user who sees none of it. Bucket and goal lifecycle tests were added on 2026-10-18 and pass locally.                                        |

Already in place from earlier work:

| Item                                                           | Status                                                                 |
| -------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Bucket → goal funding link, compatibility, one funder per goal | Persisted and wired                                                    |
| Savings-goal trajectory (linear projection, labeled)           | Persisted and wired                                                    |
| Debt-goal forecast                                             | Not started — deferred to Phase 5 per `rules.md` Savings and goals #14 |

**Remaining Sprint 1B work:** none. Every ticket is built and the end-to-end flow passes in CI. Phase 1 becomes Complete once its criteria in `beta-release-criteria.md` are checked off one by one.

Not built, and not in any remaining ticket: creating a funding bucket from inside the goal form. A user adds the bucket on the Budgets tab first.

**Phase 1 browser evidence.** `e2e/financial-plan.spec.ts` now covers every
Phase 1 criterion whose evidence is Playwright. On 2026-10-18 the whole e2e
suite passed locally against local Supabase, on the dev server and on a
production build with one worker and no retries, three runs each (18/18), and
CI's `e2e` job passed it on PR #34 on the first attempt. The checks that
Budgets and Goals offer no delete control passed CI on PR #36.

| Criterion | Browser evidence in `e2e/financial-plan.spec.ts`                                                                                                                 | Status                   |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| 1.7       | "a bucket can be created, renamed, retyped, and restored": also archives it and finds no delete control; retarget is the main plan test's amount edit            | Passes locally and in CI |
| 1.8       | "a goal can be created, paused, archived, and relinked": also resumes it, finds no delete control, and relinks in one save; editing a goal is the main plan test | Passes locally and in CI |
| 1.16      | Main plan test: after a Budgets edit, the dashboard shows the bucket's new amount and the same projected date as Goals (Journey 2 step 3)                        | Passes locally and in CI |
| J2 step 4 | Main plan test: raising the goal's target raises the required monthly amount over the same months; the bucket is unchanged                                       | Passes locally and in CI |

**Exit criteria:** see Phase 1 in `beta-release-criteria.md`. In short: a user
can complete setup, edit those same buckets and goals afterward, and the
dashboard reads the same rows with no label asserting a value the system has
not computed.

---

## Phase 2 — Accounts + Transactions (Sprints 2 and 3)

**Goal:** Mission Control knows where money lives and what actually happened
to it, without double-counting money that only moved. A new user can start
from their own statements: import, review, and approve a suggested plan.

**Sequence:** privacy prerequisites and canonical schema → ingestion pipeline
→ plan suggestions → statement-first onboarding → Imports page, ledger, and
recategorization on the same pipeline. Design and tickets:
[statement-onboarding.md](statement-onboarding.md).

| Item                                                 | Status              | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manual account management (create, edit, close)      | Persisted and wired | `/accounts`: add, edit, close, reopen; no delete. Each confirmed balance is dated and kept as a snapshot. Atomic, audited writes; `scripts/accounts.integration.sql` and `e2e/accounts.spec.ts` run in CI.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Account roles and protected balances                 | Persisted and wired | Roles (spending, bills, reserve, emergency, external bill pay, debt, investment) constrained by type in the database. The emergency role is what makes savings protected; Safe to Spend's spendable-cash rule is unchanged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Transaction ledger with search and filtering         | Tested end-to-end   | `/transactions`: one month at a time (latest by default), filtered by account, bucket, and group (spending, income and refunds, transfers and payments, needs review). Filters are ids in the URL; the text search runs in the browser, so no description reaches a URL or log. Amounts are signed by direction on the row's account; totals use `summarize-month.ts`, transfers counted once. Unit and render tests; checked against hand-calculated figures in `e2e/statement-onboarding.spec.ts`. Read-only: recategorizing is the next row.                                                                                                                                                                                                                                                     |
| CSV import: upload, preview, column mapping, commit  | Tested end-to-end   | Behind `NEXT_PUBLIC_STATEMENT_ONBOARDING` (off by default). During setup (ONB-10 to ONB-12) and on `/imports` afterwards (ONB-14), files are read and mapped in the browser, checked, and committed atomically. `e2e/statement-onboarding.spec.ts` runs both in CI (ONB-13).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Duplicate detection                                  | Tested end-to-end   | Unique `(user_id, account_id, dedup_hash)` among rows that are not void (ONB-1); SHA-256 with per-statement ordinals, the same in browser and server (ONB-4); overlapping statements kept once, and rows already saved found by hash before saving (ONB-11). The e2e test imports the same statement after onboarding, and again after a later import, and nothing is added (criterion 2.5). Behind the onboarding flag.                                                                                                                                                                                                                                                                                                                                                                            |
| Categorization and remembered rules                  | Tested end-to-end   | `src/domain/categorization/` (ONB-6). Onboarding shows each category's merchants with a category picker and can remember a correction; remembered rules are saved with the plan (ONB-9, ONB-11, ONB-12). Behind the onboarding flag.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Manual recategorization with audit trail             | Tested end-to-end   | Edit from the ledger: bucket, type (one row; never changing which way money moved; a matched transfer keeps its type), mark reviewed, count toward spending; optionally the merchant's other rows that month and a remembered rule. A trigger audits every correction by any path, with no amounts or descriptions, and a guard keeps an imported row's bank facts (criterion 2.10). `scripts/transactions.integration.sql` and the statement-onboarding e2e test cover it. Unmatching a transfer is not offered yet.                                                                                                                                                                                                                                                                               |
| Internal transfer matching                           | Tested end-to-end   | `classify-movements.ts` pairs transfers between the user's own accounts and excludes them from spending and income (ONB-5). Onboarding shows the matches and asks about transfers to accounts not imported; pairs are saved in `transfer_pair_id` (ONB-9, ONB-11). Behind the onboarding flag.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Credit-card payment classification                   | Tested end-to-end   | Card payments are matched or recognized by wording, never counted as spending, and flagged when the card was not imported (ONB-5); onboarding asks the user to confirm a lone card payment (ONB-11). Behind the onboarding flag.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Savings contribution / withdrawal classification     | Tested end-to-end   | A matched transfer into or out of a reserve or emergency account is a savings contribution or withdrawal (ONB-5); onboarding reports net savings movement and suggests a Savings bucket from it (ONB-11, ONB-12). Behind the onboarding flag.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Delete an import (its transactions with it, audited) | Tested end-to-end   | `/imports` deletes an import after confirming; `delete_import_batch` removes its transactions and writes an audit row with ids and a count (ONB-9, ONB-14). `scripts/onboarding.integration.sql` covers the SQL; the e2e test deletes the setup import and checks the plan is unchanged. Undo or restore stays post-beta. Behind the onboarding flag.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Add a transaction by hand                            | Persisted and wired | `/transactions` "Add transaction": spending and money in on one open account; a transfer, card payment, or loan payment as two linked rows (`rules.md` Transactions #14). Dated no later than today; balances stay as confirmed. A manual entry is voided with its pair, audited, from the edit dialog. `scripts/manual-transactions.integration.sql` and `e2e/manual-transactions.spec.ts`. An import does not yet flag a statement row that matches a manual entry.                                                                                                                                                                                                                                                                                                                               |
| PDF statement import                                 | Persisted and wired | Behind `NEXT_PUBLIC_STATEMENT_ONBOARDING`, wherever a CSV is accepted (setup and `/imports`). pdf.js reads the text in the browser (`src/lib/pdf/`); lines that start with a date and end with amounts become rows (`src/features/imports/pdf-statement-table.ts`), then the CSV mapping, check, and commit. Years and the proposed statement period come from the printed period; balance and total lines are dropped; dated lines with no amount are counted and shown (`rules.md` Transactions #15). Password-protected, scanned, over 60 pages, or over 10 MB: refused with a message, no OCR. Rows are stored as `source = 'csv'`. Not read: a description wrapped onto a second line keeps its first line, and checks listed by number rather than date. `e2e/pdf-import.spec.ts` runs in CI. |

**Privacy requirements for Phase 2** ([privacy-architecture.md](privacy-architecture.md); gap numbers refer to its §0):

| Item                                                                           | Status              | Notes                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Canonical schema: `source`, `external_id`, `institution_name`, `balance_as_of` | Persisted and wired | Account half with accounts; transaction half (`source`, `import_id`, `external_id`) and composite tenant keys on `transactions` in ONB-1. `scripts/imports.integration.sql` runs in CI (G10, G15).                                                                                                           |
| Client-side CSV parsing; only normalized rows reach the server                 | Tested end-to-end   | Files are read, mapped, hashed, classified, and categorized in the browser; before saving only dedup hashes and an account id are sent. The e2e test records every request body and finds no file name and no value from an unmapped column (criterion 2.13, G2). Behind the onboarding flag.                |
| No server staging: the preview stays in the browser; `import_rows` purged      | Persisted and wired | ONB-1: `import_rows` purged and closed to new rows; file names cannot be stored; the old server import service is removed (G1–G4). Browser-side preview comes with ONB-3 onward.                                                                                                                             |
| Neutral import label instead of the file name                                  | Persisted and wired | ONB-1: `imported_files.label` is required and a CHECK keeps `filename` null; covered by `scripts/imports.integration.sql` (G3).                                                                                                                                                                              |
| Import consent notice                                                          | Tested end-to-end   | "What we keep", before any file is chosen (ONB-10, G9). Covered by `e2e/statement-onboarding.spec.ts`; behind the onboarding flag.                                                                                                                                                                           |
| Log redaction by default                                                       | Persisted and wired | ONB-0: `src/lib/logger.ts` redacts by default in every environment; `console` is a lint error elsewhere in `src/`; validation messages never repeat input values. Unit tested (G5).                                                                                                                          |
| CSV size, row, and formula-injection limits                                    | Persisted and wired | Threat model §8. Size, row, column, and cell limits in `src/lib/csv/parse-csv.ts` (ONB-2). Cell text is never evaluated. Export cells that start with `=`, `+`, `-`, `@`, a tab, or a carriage return are prefixed (`rules.md` Security #8).                                                                 |
| Merchant rules held to the user's own buckets (G16, SEC-1)                     | Tested end-to-end   | Migration `20261023120000_tenant_scoped_rules.sql`: composite keys on `categorization_rules` (bucket, merchant) and `merchant_aliases`, and a trigger that holds every rule to one of its owner's active buckets on any write path. Cross-tenant cases in `scripts/transactions.integration.sql` pass in CI. |
| CI check for single-column tenant keys (G17, SEC-2)                            | Persisted and wired | `scripts/tenant-fk-allowlist.integration.sql` fails CI unless the single-column foreign keys inside `public` (other than keys to `auth.users`) match that list. The list may only shrink.                                                                                                                    |

### Statement-first onboarding

Recommended setup path; manual setup stays. Approved suggestions are saved as
ordinary buckets through the existing setup path — no new planning model.
**Design approved 2026-10-15** ([statement-onboarding.md](statement-onboarding.md);
decisions D1–D7 accepted as recommended).

| Ticket | Item                                                                        | Status              |
| ------ | --------------------------------------------------------------------------- | ------------------- |
| ONB-0  | Privacy prerequisites: redacting logger, no values in validation errors     | Persisted and wired |
| ONB-1  | Canonical schema migration, ledger dedup, composite tenant keys             | Tested end-to-end   |
| ONB-2  | CSV tokenizer and limits                                                    | Tested end-to-end   |
| ONB-3  | CSV adapter: column mapping, signs, dates, money from strings               | Tested end-to-end   |
| ONB-4  | Normalize and dedup (isomorphic hash, occurrence ordinals)                  | Tested end-to-end   |
| ONB-5  | Movement classification: transfers, card payments, savings, refunds, review | Tested end-to-end   |
| ONB-6  | Categorization: merchant normalization, default dictionary, user rules      | Tested end-to-end   |
| ONB-7  | Coverage, observed spending, recurring detection                            | Tested end-to-end   |
| ONB-8  | Suggestion engine: amounts, confidence, overrides, income validation        | Tested end-to-end   |
| ONB-9  | Commit, delete, remember (atomic RPCs)                                      | Tested end-to-end   |
| ONB-10 | Onboarding UI: path choice, consent, accounts, add statements               | Tested end-to-end   |
| ONB-11 | Onboarding UI: check transactions, your spending                            | Tested end-to-end   |
| ONB-12 | Onboarding UI: suggested plan, hand-off to Goals and Review, save           | Tested end-to-end   |
| ONB-13 | End-to-end: statement path, network assertion, delete, manual regression    | Tested end-to-end   |
| ONB-14 | Imports page: list and delete imports; later imports on the same pipeline   | Tested end-to-end   |

ONB-9's RPCs are covered by `scripts/onboarding.integration.sql` in CI.
`e2e/statement-onboarding.spec.ts` (ONB-13) walks the import path signed in
against local Supabase in CI's `e2e` job, which builds with
`NEXT_PUBLIC_STATEMENT_ONBOARDING=true`; the manual path's tests run in the
same build. The flag is still off by default, so production setup is
unchanged until it is turned on.

---

## Phase 3 — Paychecks + Bills (Sprint 4)

**Goal:** Mission Control knows what money is coming in and what must be paid
before the next paycheck.

| Item                                                        | Status              | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recurring income and pay schedules                          | Tested end-to-end   | `/paychecks`: biweekly, semimonthly, and monthly schedules; add, edit, pause, delete. Paydays are projected on read (31st → a short month's last day; optional weekend move; holidays not modeled). Irregular and manual pay are not offered. `e2e/paychecks.spec.ts` covers criterion 3.1 and marking received, and passes in CI; `scripts/paychecks.integration.sql` covers the checks and RLS.                                                 |
| Three-paycheck months                                       | Persisted and wired | Shown on `/paychecks` from each biweekly schedule's actual dates; unit tested for several anchor dates (criterion 3.2).                                                                                                                                                                                                                                                                                                                           |
| Paychecks marked received or skipped                        | Tested end-to-end   | `/paychecks`: recent and upcoming paydays can be marked received (day and amount) or skipped, and undone. Expected pay never counts as cash; received pay counts only if it arrived after the balances were last confirmed (`rules.md` Safe to spend #9; criterion 3.3, unit tested). `paychecks` keyed to its schedule by a composite key.                                                                                                       |
| Paycheck allocation validation                              | Domain logic only   | `allocate-paycheck.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Bills assigned to paychecks (US-072, US-073)                | Tested end-to-end   | Each bill is funded by the last payday before it's due, or split across the last two, optionally from one pay schedule (`rules.md` Bills #10). Derived on read (`bill-funding.ts`); no per-payday rows. Bills show planned, funded, partly funded, or uncovered; each payday shows its bills and what's left, with a warning when they exceed it (Bills #11). `e2e/bills.spec.ts` checks a bill's funding and the payday that covers it, in CI.   |
| Recurring bills with due dates                              | Tested end-to-end   | `/bills`: monthly, quarterly, and annual bills; fixed or variable (planned at a conservative estimate); essential or optional; autopay; add, edit, pause, delete. Due dates are projected on read; the 31st falls on a short month's last day (criteria 3.4, 3.7, 3.8). `e2e/bills.spec.ts` and `scripts/bills.integration.sql` pass in CI.                                                                                                       |
| Funding account per bill                                    | Tested end-to-end   | Required, and only one of the user's open accounts; a composite key keeps it the user's own. Autopay and funding are shown as separate facts (criterion 3.5); funding now names the paycheck that covers each bill.                                                                                                                                                                                                                               |
| Upcoming obligations timeline                               | Tested end-to-end   | `/paychecks` lists upcoming paydays in date order with the bills each covers and what's left; `/bills` lists every bill due before the next payday with its date, amount, and funding (criterion 3.6).                                                                                                                                                                                                                                            |
| Onboarding income saved as a pay schedule (ONB-15)          | Tested end-to-end   | Take-home pay on the suggested plan becomes a pay schedule only when the user ticks "Save as my pay schedule" (off by default). Payday fields match Paychecks and use `payScheduleFormSchema`. Saved through `PaySchedulesService` after the plan commits; if that save fails, the plan stands and Completion says to add it on Paychecks. `e2e/statement-onboarding.spec.ts` saves one and checks its paydays on `/paychecks`.                   |
| Recurring charges from statements offered as bills (ONB-16) | Tested end-to-end   | Monthly, quarterly, and annual series are offered on the plan step, all off until ticked. A variable series uses ±40% of the median only for this offer. The largest charge is the estimate; the due day is labeled a guess and can be edited. Saved through `BillsService` after the plan commits. An approved essential bill replaces that category in V2. `e2e/statement-onboarding.spec.ts` saves Streamflix and leaves City Grocery unsaved. |
| Manual setup points to Paychecks and Bills (ONB-17)         | Tested end-to-end   | Completion links to Paychecks when no pay schedule was saved and to Bills when no bill was saved, including the manual path. A failed bill save leaves the plan in place and says to add the missing bills on Bills.                                                                                                                                                                                                                              |

---

## Phase 4 — Safe to Spend (Sprint 5)

**Goal:** answer "How much can I safely spend right now?" with a number that
is traceable to real balances and obligations.

| Item                                                 | Status              | Notes                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Calculation engine and line-item explanation         | Persisted and wired | The dashboard shows the amount and every line item. Formula, negative results, and assumptions are unit tested. Reviewed 2026-10-23 against `rules.md` Safe to spend. The horizon is the next paycheck; a month-end horizon is not calculated.                                                                |
| Missing-data safeguard                               | Persisted and wired | No amount is shown until a spendable account, an upcoming paycheck, and a recurring bill exist (`rules.md` Safe to spend #8).                                                                                                                                                                                 |
| Real account balances, obligations, confirmed income | Persisted and wired | Balances, the next payday, bills, and received paychecks can be entered. Bills due from today through the next payday are reserved when paid from checking or cash; one whose date has passed is not, since paying a bill isn't tracked.                                                                      |
| Pending authorizations                               | Persisted and wired | Unsettled purchases, fees, cash withdrawals, and transfers out of checking or cash (`rules.md` Safe to spend #13). Card purchases and card or debt payments are not in that sum. Statement rows marked pending stay out of the ledger. Unit tested.                                                           |
| Stale-data safeguard (balance age)                   | Persisted and wired | A spendable balance older than 7 days, or never confirmed, adds "based on stale data" and the projection still uses it (`rules.md` Safe to spend #11). Unit tested. The warning is shown with the amount.                                                                                                     |
| Protected savings and required cash buffer           | Persisted and wired | Emergency savings stay out of spendable cash. Settings saves `profiles.required_cash_buffer_cents`, including zero. Changing the buffer changes the calculated amount (criterion 4.9, unit tested). The buffer is a line in the amount on the dashboard.                                                      |
| Horizon in the user's timezone                       | Persisted and wired | The dashboard passes today in the user's timezone (`rules.md` Safe to spend #10). Unit tested for a late evening that is already the next UTC day (criterion 4.7).                                                                                                                                            |
| Dashboard integration                                | Persisted and wired | Shows what's missing, or the amount, its line items, and any shortfall once a spendable account, an upcoming paycheck, and a recurring bill exist. Released 2026-10-23 (`SAFE_TO_SPEND_AMOUNT_RELEASED`). `e2e/bills.spec.ts`.                                                                                |
| Card-paid bills not reserved twice (ONB-18)          | Persisted and wired | Approved 2026-10-20 (D10), amended 2026-10-22 and 2026-10-23. A card-paid bill is reserved; once an active debt on that card reserves a minimum, the larger of that minimum and the card's bills due before payday is reserved, never both. Unit tested. The line is included in the amount on the dashboard. |

---

## Phase 5 — Basic Debt Tracking (part of Sprint 7)

**Goal:** accurate balances and interest-aware payoff estimates. The advanced
optimizer UI is not part of the beta.

| Item                                  | Status              | Notes                                                                                                                                                                                                                                                                                                   |
| ------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Debt balances, minimum payments       | Persisted and wired | `/debts`: add and edit a balance, minimum, and APR. An active minimum is reserved from Safe to Spend. Linking a card or loan reserves the larger of its minimum and that account's bills due before payday, not both (`rules.md` Bills #3). A debt is paid only at a zero balance. `e2e/debts.spec.ts`. |
| APR with effective-dated rate changes | Persisted and wired | `debt_rate_history` keeps every rate. The rate in force is read from that history on each view, so a future-dated rate takes effect on its date; the debt row keeps the rate in force when it was last saved. `scripts/debts.integration.sql`.                                                          |
| Interest-aware payoff estimate        | Persisted and wired | `/debts` projects a payoff from the minimum payment. Interest is charged first (`rules.md` Debt #15). A payment that does not cover the month's interest has no payoff date. Five synthetic debts match an independent schedule to the cent and the month.                                              |
| Funding bucket integration            | Persisted and wired | A linked debt-payoff goal shows that debt's balance. The funding bucket's monthly amount is the payment in the payoff projection. `e2e/financial-plan.spec.ts`.                                                                                                                                         |
| Promotional balance deadlines         | Persisted and wired | `/debts` records a remaining balance and expiration on a debt. Deferred interest is flagged at 90, 60, 30, 14, and 7 days, and the flag stays up between those marks. Original amount, start date, retroactive interest, and allocation rules are not stored. `e2e/debts.spec.ts`.                      |

---

## Phase 6 — Beta Readiness

| Item                                                                             | Status              |
| -------------------------------------------------------------------------------- | ------------------- |
| Stripe subscriptions, $2/month founding-member plan                              | Not started         |
| Subscription access controls                                                     | Not started         |
| Privacy policy and terms, including backup retention limits                      | Tested end-to-end   |
| Data export (user-initiated, streamed, not stored)                               | Tested end-to-end   |
| Account deletion, with a deletion record that outlives the account               | Tested end-to-end   |
| Error monitoring that scrubs financial data before sending                       | Persisted and wired |
| Security headers (CSP, frame-ancestors, referrer policy, HSTS, permissions)      | Persisted and wired |
| Patched framework, http-only sessions, bounded request arrays (G19–G21, G23)     | Persisted and wired |
| Per-visitor sign-in rate limit: Vercel firewall rule (G22)                       | Not started         |
| Security testing against the threat model in `privacy-architecture.md` §8        | Persisted and wired |
| Rate limits on write actions (G18)                                               | Persisted and wired |
| Financial calculation test review                                                | Reviewed            |
| Mobile responsiveness pass                                                       | Not started         |
| Turn on `NEXT_PUBLIC_STATEMENT_ONBOARDING` in production (Vercel, then redeploy) | Not started         |
| Private alpha, then paid beta release                                            | Not started         |

Do not start Stripe work before Phases 1–5 meet their criteria.

**Operational, do now:** keep production secrets (service-role key, database password, access tokens) only in Vercel and GitHub environment secrets, point local development at local Supabase, and rotate those secrets once they are off developer machines (`privacy-architecture.md` G12).

---

## Post-beta

Moved out of the beta. Some have tested domain logic already; none is
scheduled.

| Item                                                                                                                                        | Status            |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Reconciliation reporting / "Where did my money go?"                                                                                         | Domain logic only |
| Debt strategy comparison and optimizer UI                                                                                                   | Domain logic only |
| "Can I buy this?" purchase simulator                                                                                                        | Domain logic only |
| Goal-Safe Spend                                                                                                                             | Not started       |
| Plaid Sandbox proof of concept — after the Phase 1 foundation is stable and the Phase 2 canonical schema exists; off the beta critical path | Not started       |
| Live Plaid bank connections                                                                                                                 | Not started       |
| AI features                                                                                                                                 | Not started       |
| Job-loss and other scenario simulations                                                                                                     | Not started       |
| Net worth, historical trends, notifications                                                                                                 | Not started       |

Foundational reconciliation logic that other phases depend on — transfer
matching in particular — stays in the beta under Phase 2.

Live Plaid connectivity is never a dependency of the $2 beta. The beta ships
with manual accounts and CSV import. The design for bank connections, token
encryption, and statement handling is in
[privacy-architecture.md](privacy-architecture.md).

---

## Product rules to protect

1.  Buckets are recurring allocations; goals are outcomes.
2.  A recurring contribution has one source of truth: the funding bucket.
3.  Transfers between owned accounts are not spending.
4.  Credit-card payments are not new spending if the underlying purchases
    were already counted.
5.  Savings withdrawals are not automatically spending; trace what the money
    ultimately funded.
6.  Safe to Spend and Budget Remaining are different numbers.
7.  Protected savings never silently become spendable cash.
8.  Forecasts update when their underlying assumptions change.
9.  Debt forecasts account for interest.
10. Mission Control explains consequences, not merely balances.
11. Every important calculated number is explainable to the user.
12. A number is shown only when the inputs behind it exist. Otherwise the
    product says what is missing.

---

## Current focus

**Active:** Phase 3 is built and tested end to end — pay schedules, paydays
marked received or skipped, recurring bills, bills assigned to paychecks, the
obligations timeline, and the onboarding hand-offs (ONB-15 to ONB-17). Phases
1 and 2 are built and tested end to end but not yet signed off: each criterion
in `beta-release-criteria.md` still has to be checked off. Statement-first
onboarding stays behind `NEXT_PUBLIC_STATEMENT_ONBOARDING`, off in production.

**Next task:** a mobile pass of every critical journey at 375px (criterion 6.11).
Then Stripe. Turning on
`NEXT_PUBLIC_STATEMENT_ONBOARDING` in production stays last, and the user does
it. The private alpha (criterion 6.12) needs five users and is not a code
change.
The ordered list with file pointers is in [agent-handoff.md](agent-handoff.md). Phase 0 still needs its
accessibility and responsive pass. Turning on `NEXT_PUBLIC_STATEMENT_ONBOARDING` in production is
scheduled last, just before the private alpha (Phase 6); until then
`/imports` shows its placeholder in production.

**Fixed (2026-10-21): pages that kept old data after a dialog save.** On
Budgets, Accounts, and Goals a save occasionally left the old data on screen
(about one CI run in three or four lately). Cause: each had a `loading.tsx`,
which wraps the page in a Suspense boundary, and Next.js since 15.4.2 can drop
a server action's revalidated update for a page inside one when its data
arrives quickly (vercel/next.js#87529, fixed by 16.2). Reproduced outside the
app on 15.5.22 with a production build: with `loading.tsx` 5 of 87
saves were lost and never caught up; without it, none of 180, with or
without `router.refresh()`. 15.5.28 still has it. The three `loading.tsx`
files are removed, as on every other screen, and
`src/app/__tests__/no-suspense-boundaries.test.ts` keeps them out until an
upgrade past the fix is re-checked.

**Rule:** Phase 2 is not Complete until Phase 1 meets its criteria.
