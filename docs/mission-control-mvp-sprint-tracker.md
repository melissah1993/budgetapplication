# Mission Control — Beta Roadmap and Sprint Tracker

> Working roadmap for the paid beta. Update this file in the same pull request
> that changes a feature's status. It is a checklist, not a rulebook: where it
> disagrees with `rules.md` or `financial-domain.md`, those win and this file
> gets corrected.

**Last verified against the repository:** 2026-10-18, `main` at `902909c`
(after ONB-2 and ONB-3), plus the Phase 1 browser tests. The e2e suite was run
locally against local Supabase; other rows are from source review, and CI
results were not re-checked.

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

| Item                                                                                                     | Status              | Notes                                                                   |
| -------------------------------------------------------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------- |
| Design tokens (color, spacing, radius, type scale)                                                       | Persisted and wired | `src/app/globals.css`                                                   |
| Light / dark / match-system theme                                                                        | Persisted and wired | Stored in the `mc-color-mode` cookie; toggle in sidebar, login, landing |
| Core primitives (`Card`, `FinancialMetric`, `PageHeader`, `StatusBadge`, `EmptyState`, `PlannedFeature`) | Persisted and wired | In use across the app                                                   |
| Sidebar shell, responsive drawer                                                                         | Persisted and wired |                                                                         |
| Login, landing page, setup wizard restyle                                                                | Persisted and wired |                                                                         |
| Dashboard on the new primitives                                                                          | Persisted and wired |                                                                         |
| Money inputs (`CurrencyInput`, `PercentageInput`)                                                        | Not started         | Design-refresh ticket 4. The wizard still uses plain number inputs.     |
| Shared `Money` display component with locale grouping                                                    | Not started         | `formatCents` renders `$2000.00` with no thousands separator.           |
| Accessibility and responsive verification pass                                                           | Not started         | Required before Phase 0 can be marked Complete.                         |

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
Budgets and Goals offer no delete control were added after that CI run; CI
confirms them on the pull request that adds them.

| Criterion | Browser evidence in `e2e/financial-plan.spec.ts`                                                                                                                 | Status                                               |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 1.7       | "a bucket can be created, renamed, retyped, and restored": also archives it and finds no delete control; retarget is the main plan test's amount edit            | Passes locally and in CI; no-delete check CI pending |
| 1.8       | "a goal can be created, paused, archived, and relinked": also resumes it, finds no delete control, and relinks in one save; editing a goal is the main plan test | Passes locally and in CI; no-delete check CI pending |
| 1.16      | Main plan test: after a Budgets edit, the dashboard shows the bucket's new amount and the same projected date as Goals (Journey 2 step 3)                        | Passes locally and in CI                             |
| J2 step 4 | Main plan test: raising the goal's target raises the required monthly amount over the same months; the bucket is unchanged                                       | Passes locally and in CI                             |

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

| Item                                                 | Status              | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manual account management (create, edit, close)      | Persisted and wired | `/accounts`: add, edit, close, reopen; no delete. Each confirmed balance is dated and kept as a snapshot. Atomic, audited writes; `scripts/accounts.integration.sql` and `e2e/accounts.spec.ts` run in CI.                                                                                                                                                                                                                                     |
| Account roles and protected balances                 | Persisted and wired | Roles (spending, bills, reserve, emergency, external bill pay, debt, investment) constrained by type in the database. The emergency role is what makes savings protected; Safe to Spend's spendable-cash rule is unchanged.                                                                                                                                                                                                                    |
| Transaction ledger with search and filtering         | Not started         | `/transactions` is a placeholder.                                                                                                                                                                                                                                                                                                                                                                                                              |
| CSV import: upload, preview, column mapping, commit  | Domain logic only   | `src/lib/csv/parse-csv.ts` (RFC 4180 tokenizer, size/row/column/cell limits, never throws; ONB-2) and `src/features/imports/csv-adapter.ts` (column mapping, sign conventions, date orders, money parsed from text; ONB-3) are unit tested and browser-safe. The old parser and both old import services are removed. No upload screen or commit path yet (ONB-9, ONB-10).                                                                     |
| Duplicate detection                                  | Domain logic only   | ONB-1 enforces dedup on the ledger: unique `(user_id, account_id, dedup_hash)` among rows that are not void. ONB-4: `src/domain/ingestion/dedup.ts` hashes each row (SHA-256 via `crypto.subtle`, same in browser and server) with per-statement occurrence ordinals and drops overlapping statements' copies; `existingImportHashesAction` checks hashes against the ledger. Unit tested; nothing a user can reach calls either yet (ONB-10). |
| Categorization and remembered rules                  | Domain logic only   | `apply-rules.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Manual recategorization with audit trail             | Not started         |                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Internal transfer matching                           | Not started         | Transfers are already excluded from spending totals in domain code; matching is ONB-5.                                                                                                                                                                                                                                                                                                                                                         |
| Credit-card payment classification                   | Domain logic only   | Payment vs purchase types are distinct and tested; detection on import is unbuilt.                                                                                                                                                                                                                                                                                                                                                             |
| Savings contribution / withdrawal classification     | Not started         | Derived from account roles, no new transaction types (ONB-5).                                                                                                                                                                                                                                                                                                                                                                                  |
| Delete an import (its transactions with it, audited) | Not started         | Moved into the beta from post-beta. Undo or restore stays post-beta (ONB-9, ONB-14).                                                                                                                                                                                                                                                                                                                                                           |

**Privacy requirements for Phase 2** ([privacy-architecture.md](privacy-architecture.md); gap numbers refer to its §0):

| Item                                                                           | Status              | Notes                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Canonical schema: `source`, `external_id`, `institution_name`, `balance_as_of` | Persisted and wired | Account half with accounts; transaction half (`source`, `import_id`, `external_id`) and composite tenant keys on `transactions` in ONB-1. `scripts/imports.integration.sql` runs in CI (G10, G15).     |
| Client-side CSV parsing; only normalized rows reach the server                 | Domain logic only   | The tokenizer (ONB-2) and adapter (ONB-3) are browser-safe and the old server-side import services are removed (G2). Hashing (ONB-4) and an upload screen that runs them in the browser are not built. |
| No server staging: the preview stays in the browser; `import_rows` purged      | Persisted and wired | ONB-1: `import_rows` purged and closed to new rows; file names cannot be stored; the old server import service is removed (G1–G4). Browser-side preview comes with ONB-3 onward.                       |
| Neutral import label instead of the file name                                  | Persisted and wired | ONB-1: `imported_files.label` is required and a CHECK keeps `filename` null; covered by `scripts/imports.integration.sql` (G3).                                                                        |
| Import consent notice                                                          | Not started         | Says what is kept: the transactions, not the file (G9).                                                                                                                                                |
| Log redaction by default                                                       | Persisted and wired | ONB-0: `src/lib/logger.ts` redacts by default in every environment; `console` is a lint error elsewhere in `src/`; validation messages never repeat input values. Unit tested (G5).                    |
| CSV size, row, and formula-injection limits                                    | Domain logic only   | Threat model §8. Size, row, column, and cell limits in `src/lib/csv/parse-csv.ts` (ONB-2). Cell text is never evaluated; formula escaping applies to exports (Phase 6).                                |

### Statement-first onboarding

Recommended setup path; manual setup stays. Approved suggestions are saved as
ordinary buckets through the existing setup path — no new planning model.
**Design approved 2026-10-15** ([statement-onboarding.md](statement-onboarding.md);
decisions D1–D7 accepted as recommended).

| Ticket | Item                                                                        | Status              |
| ------ | --------------------------------------------------------------------------- | ------------------- |
| ONB-0  | Privacy prerequisites: redacting logger, no values in validation errors     | Persisted and wired |
| ONB-1  | Canonical schema migration, ledger dedup, composite tenant keys             | Persisted and wired |
| ONB-2  | CSV tokenizer and limits                                                    | Domain logic only   |
| ONB-3  | CSV adapter: column mapping, signs, dates, money from strings               | Domain logic only   |
| ONB-4  | Normalize and dedup (isomorphic hash, occurrence ordinals)                  | Domain logic only   |
| ONB-5  | Movement classification: transfers, card payments, savings, refunds, review | Not started         |
| ONB-6  | Categorization: merchant normalization, default dictionary, user rules      | Not started         |
| ONB-7  | Coverage, observed spending, recurring detection                            | Not started         |
| ONB-8  | Suggestion engine: amounts, confidence, overrides, income validation        | Not started         |
| ONB-9  | Commit, delete, remember (atomic RPCs)                                      | Not started         |
| ONB-10 | Onboarding UI: path choice, consent, accounts, add statements               | Not started         |
| ONB-11 | Onboarding UI: check transactions, your spending                            | Not started         |
| ONB-12 | Onboarding UI: suggested plan, hand-off to Goals and Review, save           | Not started         |
| ONB-13 | End-to-end: statement path, network assertion, delete, manual regression    | Not started         |
| ONB-14 | Imports page: list and delete imports; later imports on the same pipeline   | Not started         |

---

## Phase 3 — Paychecks + Bills (Sprint 4)

**Goal:** Mission Control knows what money is coming in and what must be paid
before the next paycheck.

| Item                               | Status            | Notes                                          |
| ---------------------------------- | ----------------- | ---------------------------------------------- |
| Recurring income and pay schedules | Not started       | Tables and a read-only repository exist.       |
| Three-paycheck months              | Domain logic only | `detectThreePaycheckMonth`, from actual dates. |
| Paycheck allocation validation     | Domain logic only | `allocate-paycheck.ts`.                        |
| Recurring bills with due dates     | Not started       | No `/bills` route.                             |
| Funding account per bill           | Not started       |                                                |
| Upcoming obligations timeline      | Not started       |                                                |

---

## Phase 4 — Safe to Spend (Sprint 5)

**Goal:** answer "How much can I safely spend right now?" with a number that
is traceable to real balances and obligations.

| Item                                                 | Status              | Notes                                                                                                                         |
| ---------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Calculation engine and line-item explanation         | Domain logic only   | Formula, negative results, assumptions — unit tested.                                                                         |
| Missing-data safeguard                               | Persisted and wired | No amount is shown until a spendable account, an upcoming paycheck, and a recurring bill exist (`rules.md` Safe to spend #8). |
| Real account balances, obligations, confirmed income | Blocked             | Needs Phases 2 and 3; there is no way to enter the inputs yet.                                                                |
| Pending authorizations                               | Not started         | The service passes a fixed zero.                                                                                              |
| Stale-data safeguard (balance age)                   | Not started         |                                                                                                                               |
| Protected savings and required cash buffer           | Domain logic only   | Applied in the formula; no way to set the buffer in the UI.                                                                   |
| Horizon in the user's timezone                       | Not started         | The horizon date is still derived from UTC.                                                                                   |
| Dashboard integration                                | Persisted and wired | Renders the unavailable state today.                                                                                          |

---

## Phase 5 — Basic Debt Tracking (part of Sprint 7)

**Goal:** accurate balances and interest-aware payoff estimates. The advanced
optimizer UI is not part of the beta.

| Item                                  | Status            | Notes                                                                                            |
| ------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------ |
| Debt balances, minimum payments       | Not started       | Table and a read-only repository exist; `/debts` is a placeholder.                               |
| APR with effective-dated rate changes | Not started       | `debt_rate_history` is not in the schema yet.                                                    |
| Interest-aware payoff estimate        | Not started       | Never estimate a payoff date by treating the full payment as principal.                          |
| Funding bucket integration            | Not started       | A debt bucket can already be linked to a debt-payoff goal; nothing reads a balance from `debts`. |
| Promotional balance deadlines         | Domain logic only | `promotions.ts`.                                                                                 |

---

## Phase 6 — Beta Readiness

| Item                                                                      | Status      |
| ------------------------------------------------------------------------- | ----------- |
| Stripe subscriptions, $2/month founding-member plan                       | Not started |
| Subscription access controls                                              | Not started |
| Privacy policy and terms, including backup retention limits               | Not started |
| Data export (user-initiated, streamed, not stored)                        | Not started |
| Account deletion, with a deletion record that outlives the account        | Not started |
| Error monitoring that scrubs financial data before sending                | Not started |
| Security headers (CSP, frame-ancestors, referrer policy)                  | Not started |
| Security testing against the threat model in `privacy-architecture.md` §8 | Not started |
| Financial calculation test review                                         | Not started |
| Mobile responsiveness pass                                                | Not started |
| Private alpha, then paid beta release                                     | Not started |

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
| PDF statement import                                                                                                                        | Not started       |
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

**Active:** Phase 2. Accounts are Persisted and wired; ONB-0 through ONB-3
are merged. Phase 1's Playwright criteria now have browser tests that pass
locally (see Phase 1 browser evidence under Sprint 1B); Phase 1 is not yet
marked Complete — that needs CI to pass them and each criterion checked off.
Phase 2 work began at the user's request.

**Next task:** ONB-4, normalize and dedup
([statement-onboarding.md](statement-onboarding.md) §10).

**Rule:** Phase 2 is not Complete until Phase 1 meets its criteria.
