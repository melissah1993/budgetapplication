# Data Model

Authoritative entity catalog for Mission Control (Sprint 1).  
SQL migrations under `supabase/migrations/` are the source of truth for Postgres; this document describes the intended model for application code.

## Principles

1. UUID primary keys.
2. Every user-owned row has `user_id` (except `profiles`, keyed by `id = auth.users.id`).
3. Monetary fields use `bigint` cents.
4. APR uses integer basis points.
5. Timestamps stored as UTC (`timestamptz`); user timezone from `profiles.timezone` at boundaries.
6. Transactions are append-oriented; corrections are auditable.
7. Imports preserve raw source data separately from committed ledger rows.
8. Postgres is the only writable source of truth.
9. Calculated projections are derived, never stored as authoritative money.

## Core entities

| Table                       | Purpose                                                             |
| --------------------------- | ------------------------------------------------------------------- |
| `profiles`                  | User settings: timezone, `required_cash_buffer_cents`               |
| `financial_accounts`        | Asset/liability accounts; `current_balance_cents` is a **cache**    |
| `account_balance_snapshots` | Point-in-time balances for reconciliation / as-of reads             |
| `budget_buckets`            | Purpose buckets (essential / discretionary / debt / savings / goal) |
| `budget_periods`            | Monthly or paycheck budget headers                                  |
| `budget_bucket_targets`     | Planned amount, cap, rollover per bucket per period                 |
| `merchants`                 | Normalized merchant identity per user                               |
| `merchant_aliases`          | Raw description patterns → merchant                                 |
| `categorization_rules`      | Deterministic type / merchant / bucket suggestions                  |
| `transactions`              | Typed ledger entries (committed)                                    |
| `recurring_bills`           | Recurring obligations with estimates and paycheck strategy          |
| `paycheck_schedules`        | Cadence + anchor for expected pay                                   |
| `paychecks`                 | Expected vs actual paycheck instances                               |
| `paycheck_allocations`      | Funding lines to bill / bucket / goal / debt                        |
| `debts`                     | Revolving and installment balances                                  |
| `debt_promotions`           | Promo balances with expiration                                      |
| `debt_payments`             | Minimum vs extra payment records                                    |
| `debt_rate_history`         | Append-only APR change log per debt (effective date, basis points)  |
| `goals`                     | Savings / payoff / sinking targets (evolved from `savings_goals`)   |
| `goal_contributions`        | Explicit funding toward goals                                       |
| `reimbursements`            | Expected vs received (partial supported)                            |
| `imported_files`            | CSV upload metadata                                                 |
| `import_rows`               | Staged raw/normalized rows before commit                            |
| `audit_events`              | Import commits, corrections, deletes (opaque IDs)                   |

### Legacy (migrated, not used by app paths)

- `transaction_categories` → migrated into `budget_buckets`
- `monthly_budgets` / `budget_categories` → `budget_periods` / `budget_bucket_targets`
- `category_rules` → copied into `categorization_rules`

## Enums (Sprint 1)

| Enum                        | Values                                                                                                                                       |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `account_type`              | checking, savings, hysa, credit_card, loan, mortgage, investment, retirement, cash, other                                                    |
| `transaction_type`          | purchase, income, transfer_in, transfer_out, credit_card_payment, debt_payment, refund, fee, interest, reimbursement, cash_withdrawal, other |
| `transaction_status`        | pending, settled, void, pending_categorization                                                                                               |
| `bucket_type`               | essential, discretionary, debt, savings, goal                                                                                                |
| `budget_period_type`        | monthly, paycheck                                                                                                                            |
| `cap_type`                  | none, soft, hard                                                                                                                             |
| `rollover_policy`           | expire, roll, to_debt, to_savings                                                                                                            |
| `paycheck_cadence`          | biweekly, semimonthly, monthly, irregular, manual                                                                                            |
| `paycheck_status`           | expected, received, skipped                                                                                                                  |
| `allocation_type`           | bill, minimum_debt, extra_debt, savings, goal, spending, buffer                                                                              |
| `allocation_status`         | planned, reserved, transferred, paid, reconciled                                                                                             |
| `goal_type`                 | emergency_fund, debt_payoff, promo_payoff, sinking_fund, future_purchase, retirement, investment, travel, home_maintenance, custom           |
| `goal_status`               | active, paused, completed, cancelled                                                                                                         |
| `categorization_match_type` | contains, regex, exact                                                                                                                       |
| `debt_payment_type`         | minimum, extra                                                                                                                               |
| `reimbursement_status`      | pending, received, cancelled                                                                                                                 |
| `import_file_status`        | uploaded, processing, preview, committed, failed                                                                                             |
| `import_row_status`         | pending, duplicate, committed, rejected, skipped                                                                                             |

## Relationships

```mermaid
erDiagram
  profiles ||--o{ financial_accounts : owns
  profiles ||--o{ budget_buckets : owns
  profiles ||--o{ goals : owns
  profiles ||--o{ paycheck_schedules : owns
  profiles ||--o{ merchants : owns

  financial_accounts ||--o{ account_balance_snapshots : snapshots
  financial_accounts ||--o{ transactions : posts

  budget_buckets ||--o{ budget_bucket_targets : planned_in
  budget_periods ||--o{ budget_bucket_targets : contains
  budget_buckets ||--o{ transactions : categorizes
  budget_buckets }o--o| goals : may_fund

  merchants ||--o{ merchant_aliases : aliases
  merchants ||--o{ transactions : normalizes
  categorization_rules }o--|| budget_buckets : suggests
  categorization_rules }o--o| merchants : creates

  paycheck_schedules ||--o{ paychecks : generates
  paychecks ||--o{ paycheck_allocations : allocates
  recurring_bills ||--o{ paycheck_allocations : funded_by
  paycheck_allocations }o--o| budget_buckets : may_target
  paycheck_allocations }o--o| goals : may_target
  paycheck_allocations }o--o| debts : may_target

  goals ||--o{ goal_contributions : receives
  debts ||--o{ debt_promotions : has
  debts ||--o{ debt_payments : receives
  debts ||--o{ debt_rate_history : has
  transactions ||--o| debt_payments : may_link
  reimbursements }o--|| transactions : original_expense

  imported_files ||--o{ import_rows : contains
  import_rows ||--o| transactions : commits_to
```

## Goal funding

A goal's recurring funding may come from a linked budget bucket (`budget_buckets.funded_goal_id`) or from manual/ad hoc contributions. Both write to `goal_contributions`; there is one contribution ledger regardless of source.

1. Cardinality is many-to-one, bucket to goal: a bucket funds at most one goal (scalar FK); a goal may be funded by one or more buckets.
2. A bucket may only fund a goal of compatible purpose: `bucket_type = savings` funds goal types `emergency_fund`, `sinking_fund`, `future_purchase`, `travel`, `home_maintenance`; `bucket_type = debt` funds goal types `debt_payoff`, `promo_payoff`. Enforced at the service layer via Zod, not by a DB constraint.
3. A goal linked to a funding bucket does not store its own recurring-contribution amount. When a `paycheck_allocation` targeting that bucket becomes realized (status `reserved`/`transferred`/`paid`/`reconciled`), the service layer writes a corresponding `goal_contributions` row referencing the same `source_allocation_id`, so goal progress is derived from the same ledger entry rather than duplicated.
4. Splitting one bucket's allocation across multiple goals is not supported by the scalar FK and is out of scope until a real use case appears; it would require a join table (`bucket_goal_allocations`) and is a breaking migration when it happens.
5. Changing a goal's target amount never changes its funding bucket's allocation. The system shows whether the current allocation is on-trajectory, ahead, behind, or at risk instead.
6. Changing a funding bucket's allocation recalculates the linked goal's forecast on next read. Forecasts are derived (rule 9 below) and are never persisted.
7. Debt-payoff and promo-payoff goal forecasts must include interest and must use `debt_rate_history`, not only the debt's current APR, and must reuse `src/domain/debt/` amortization logic rather than a separate implementation.
8. Direct `paycheck_allocations.goal_id` funding (not mediated by a bucket) remains supported for goals without a funding bucket — this proposal does not remove that path.

## Combine vs separate

| Decision                                               | Rationale                                |
| ------------------------------------------------------ | ---------------------------------------- |
| Buckets ≠ merchants ≠ goals                            | Purpose vs counterparty vs outcome       |
| `import_rows` ≠ `transactions`                         | Staging vs committed ledger              |
| `debt_payments` linked to, not replacing, transactions | Min vs extra semantics                   |
| Reimbursements ≠ income                                | Not earned; partial receive supported    |
| Monthly + paycheck budgets in `budget_periods`         | One budget system, two period types      |
| `current_balance_cents` + snapshots                    | Cache for UX; history for reconciliation |

## Product defaults (Sprint 1)

- Discretionary rollover policy default: **expire**
- Required cash buffer: **profile-level** (`profiles.required_cash_buffer_cents`)
- Goal progress: **derived from `goal_contributions` rows.** A goal linked via `budget_buckets.funded_goal_id` receives a system-generated contribution each time a realized paycheck allocation targets that bucket; unlinked goals accept manual contributions. Bucket _spend_ (transactions posted against the bucket) never reduces goal funding — only realized allocations do.
- Cash withdrawals: type `cash_withdrawal`, status `pending_categorization` until categorized
- Budget periods: **auto monthly** primary; optional paycheck-scoped targets

## Constraints and indexes

- Money columns non-negative where applicable
- `apr_basis_points >= 0`
- Import dedup: unique `(user_id, dedup_hash)` on `import_rows` where not rejected
- Promotion expiration indexed by `(debt_id, expires_on)`
- `paycheck_allocations`: at most one of `recurring_bill_id`, `bucket_id`, `goal_id`, `debt_id`
- Transactions indexed by `(user_id, occurred_at)`, `(account_id, occurred_at)`, `(user_id, status)`

## RLS

Every user-owned table has SELECT/INSERT/UPDATE/DELETE policies scoped to `auth.uid()` (`profiles` uses `id = auth.uid()`).  
Server services must also derive `userId` from the session and never trust client-supplied ownership fields.

## Safe-to-spend vs budget-remaining

These are **separate** derived calculations (not stored tables):

- **Safe to spend** — cash after obligations through next paycheck (may be negative)
- **Budget remaining** — planned vs actual inside discretionary/lifestyle buckets for a period

Goal-Safe Spend is a future concept; schema supports `funded_goal_id` on buckets (many buckets may fund one goal; a bucket funds at most one goal) and contribution linkage without implementing that engine yet.

## Deferred (not in Sprint 1 schema)

- `scenarios` / `scenario_results` persistence
- Multi-currency columns
- Full Goal-Safe Spend optimizer
- Debt-payoff interest/amortization forecast engine (Sprint 7 — see [sprints.md](sprints.md)); `debt_rate_history` is written starting Sprint 1 but the engine that consumes it for full payoff forecasting ships later
- AI categorization

`debt_rate_history` schema and write path land in Sprint 1 alongside goal funding, ahead of the engine that consumes it: APR-change history cannot be reconstructed retroactively, so a row must be inserted whenever a debt's `apr_basis_points` changes, independent of when amortization forecasting is built. Indexed by `(debt_id, effective_at)`.

## Signup seeding

`handle_new_user` creates a `profiles` row and default **budget buckets** (system names for convenience only). Domain logic must not hard-code bucket names.
