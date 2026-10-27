# Data Model

Authoritative entity catalog for Mission Control (Sprint 1).  
SQL migrations under `supabase/migrations/` are the source of truth for Postgres; this document describes the intended model for application code.

## Principles

1. UUID primary keys.
2. Every user-owned row has `user_id` (except `profiles`, keyed by `id = auth.users.id`). `account_deletions` is not a user-owned row: it stores a hash of the user id, the time, and a reason, and has no foreign key to the user.
3. Monetary fields use `bigint` cents.
4. APR uses integer basis points.
5. Timestamps stored as UTC (`timestamptz`); user timezone from `profiles.timezone` at boundaries.
6. Transactions are append-oriented; corrections are auditable.
7. Imports keep each committed transaction's original description (`raw_description`); the rest of the source row and the file itself are not kept (`privacy-architecture.md` §2).
8. Postgres is the only writable source of truth.
9. Calculated projections are derived, never stored as authoritative money.

## Core entities

| Table                       | Purpose                                                                                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `profiles`                  | User settings: timezone, `required_cash_buffer_cents`                                                            |
| `account_deletions`         | Hash of a deleted user id, the time, and a reason. No financial columns, no foreign key to the user              |
| `account_deletion_attempts` | Failed password attempts at deleting the account, per user, for the 15-minute limit                              |
| `rate_limit_windows`        | Changes and error reports in the current minute, per user, for the rate limit. Not exported                      |
| `password_reset_grants`     | Hash of the one-time cookie from an opened password-reset link. Not the link, not the password, and not exported |
| `financial_accounts`        | Asset/liability accounts; `current_balance_cents` is a **cache**                                                 |
| `account_balance_snapshots` | Point-in-time balances for reconciliation / as-of reads                                                          |
| `budget_buckets`            | Purpose buckets (essential / discretionary / debt / savings / goal)                                              |
| `budget_periods`            | Monthly or paycheck budget headers                                                                               |
| `budget_bucket_targets`     | Planned amount, cap, rollover per bucket per period                                                              |
| `merchants`                 | Normalized merchant identity per user                                                                            |
| `merchant_aliases`          | Raw description patterns → merchant                                                                              |
| `categorization_rules`      | Deterministic type / merchant / bucket suggestions                                                               |
| `transactions`              | Typed ledger entries (committed)                                                                                 |
| `recurring_bills`           | Recurring obligations with estimates and paycheck strategy                                                       |
| `paycheck_schedules`        | Cadence + anchor for expected pay                                                                                |
| `paychecks`                 | Expected vs actual paycheck instances                                                                            |
| `paycheck_allocations`      | Funding lines to bill / bucket / goal / debt                                                                     |
| `debts`                     | Revolving and installment balances                                                                               |
| `debt_promotions`           | Remaining promo balance, expiration, and deferred-interest flag                                                  |
| `debt_payments`             | Minimum vs extra payment records                                                                                 |
| `goals`                     | Savings / payoff / sinking targets (evolved from `savings_goals`)                                                |
| `goal_contributions`        | Explicit funding toward goals                                                                                    |
| `reimbursements`            | Expected vs received (partial supported)                                                                         |
| `imported_files`            | One row per import: neutral label, purpose, per-account coverage                                                 |
| `import_rows`               | Retired: accepts no rows (the preview stays in the browser)                                                      |
| `audit_events`              | Import commits, corrections, deletes (opaque IDs)                                                                |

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
  transactions ||--o| debt_payments : may_link
  reimbursements }o--|| transactions : original_expense

  imported_files ||--o{ import_rows : contains
  import_rows ||--o| transactions : commits_to
```

### Accounts

- `financial_accounts.role` (`account_role`: spending, bills, reserve, emergency, external_bill_pay, debt, investment) says what an account is used for. Which roles fit which type is enforced by a trigger (`account_role_fits_type`): credit cards, loans, and mortgages are `debt`; investment and retirement accounts are `investment`; cash-type accounts take the cash roles; `other` takes any. A missing role gets the type's default.
- `is_emergency_savings` is derived from `role = 'emergency'` by the same trigger and cannot be set apart from it. It is what Safe to Spend reads, unchanged.
- `masked_identifier` holds the last four digits or nothing (CHECK `^[0-9]{4}$`). No column stores a full account or routing number.

- `current_balance_cents` is a cache of the latest confirmed balance. For debts it is the amount owed. Every confirmed balance is also written to `account_balance_snapshots`, and `balance_as_of` records when it was confirmed (null if never).
- `source` (`record_source`: manual, csv, plaid) records how an account arrived; it never changes a calculation. `institution_name` is display only.
- Accounts are closed, never deleted: `closed_at` is set and `is_active` cleared together (CHECK keeps them in step). Closed accounts are excluded from Safe to Spend and totals and stay in history.
- Writes: `save_financial_account(...)` creates or edits an account and, when a balance is given, records it with a snapshot, in one transaction; on an edit, no balance leaves the balance and its date unchanged. `set_financial_account_closed(id, closed)` closes or reopens. Both are `SECURITY INVOKER` and audited with ids only.
- Whether roles should change what counts as spendable (for example, excluding a bills account) is a Safe to Spend decision for Phase 4. Today spendable cash is still non-emergency checking and cash.

### Pay schedules

Migration `20261021120000_pay_schedules.sql` (US-070, criterion 3.1):

- `paycheck_schedules` holds when a user is paid: `cadence`, `amount_cents` (expected net pay per paycheck), `anchor_date`, `pay_day`, `second_pay_day`, `weekend_rule`, and `is_active` (false is paused). Rows are written directly under RLS; there is no write function.
- What each cadence stores (CHECK `paycheck_schedules_days_fit_cadence`):
  - `biweekly`: `anchor_date` is a payday; paydays repeat every 14 days from it. No days.
  - `semimonthly`: `pay_day` (1–28) and a later `second_pay_day` (up to 31).
  - `monthly`: `pay_day` only.
  - `irregular` and `manual` have no projected dates and are not offered by the app yet.
- For semimonthly and monthly, `anchor_date` is the date the schedule applies from; no payday is projected before it. A day past a month's end (31 in April) is that month's last day.
- `weekend_rule` is `previous_business_day`, `next_business_day`, or `none`. Biweekly schedules always store `none`.
- Paydays are projected on read by `src/domain/paychecks/schedule.ts` and are never stored.
- Safe to Spend's next paycheck is the earliest projected payday across active schedules that hasn't been marked received or skipped.

### Paychecks received or skipped

Migration `20261024120000_paychecks_received.sql` (criterion 3.3):

- A `paychecks` row exists only once the user records what happened to a projected payday: `received` (with `received_on` and `actual_amount_cents`) or `skipped` (neither). Undoing deletes the row, and the payday is expected again.
- One row per payday: unique `(schedule_id, expected_on)`. `expected_on` is the projected payday; the service refuses a date the schedule doesn't project, more than five weeks back, or more than a week ahead.
- CHECKs: the shape fits the status (a received amount above zero), and `received_on` is no more than seven days before the payday.
- `(user_id, schedule_id)` references `paycheck_schedules (user_id, id)` with `ON DELETE CASCADE` (G17): deleting a schedule removes its paychecks; pausing keeps them.
- `expected_amount_cents` is the schedule's amount when the payday was marked; `amount_cents` is legacy and kept equal to it. `is_third_paycheck` is set for the third biweekly payday in a month.
- Safe to Spend's confirmed income is the pay received after the spendable balances were last confirmed (`rules.md` Safe to spend #9).

### Recurring bills

Migration `20261022120000_recurring_bills.sql` (criteria 3.4–3.8):

- `recurring_bills` holds what a user pays regularly: `name`, `amount_cents`, `amount_kind` (`fixed` or `variable`), `frequency`, `due_day_of_month`, `due_month`, `payment_account_id`, `is_essential`, `is_autopay`, `is_committed`, and `is_active` (false is paused). Rows are written directly under RLS; there is no write function.
- `amount_cents` is what to plan for each time: a fixed bill's amount, or a variable bill's conservative estimate (rules.md Bills #5). `estimated_cents` is legacy and no longer written.
- What each frequency stores (CHECK `recurring_bills_due_fits_frequency`, `NOT VALID` so rows from before it aren't rechecked):
  - `monthly`: `due_day_of_month`; no month.
  - `quarterly`: `due_day_of_month` and any month it falls due; it repeats every three months from there.
  - `annual`: `due_day_of_month` and the month it falls due.
  - A day past a month's end is that month's last day.
- `payment_account_id` references `financial_accounts (user_id, id)`, so a bill can only be paid from the user's own account (F9). The app also requires an open account.
- `is_autopay` records that the bill is paid automatically. It never means the cash is set aside (rules.md Bills #6); funding will come from paycheck allocations.
- Due dates are projected on read by `src/domain/cash-flow/bills.ts` and never stored. Safe to Spend reserves committed, active bills due from today through the next payday.
- **Funding** (migration `20261025120000_bill_funding.sql`, US-072, US-073): `assignment_strategy` is `before_due` (the last payday on or before the due date; the default, and what the old `next_paycheck` meant) or `split` (the last two). `funding_schedule_id` names the pay schedule it's paid from, or null for any; it references `paycheck_schedules (user_id, id)` (G17) and is cleared if that schedule is deleted. Which paycheck covers each due date is derived on read by `src/domain/cash-flow/bill-funding.ts`; `paycheck_allocations` stays unwritten.
- `bucket_id` and `default_category_id` are not used by the app yet.

### Imports

Migration `20261015180000_canonical_transactions.sql` (ONB-1). Design: [statement-onboarding.md](statement-onboarding.md) §3.

- `transactions.source` (`record_source`: manual, csv, plaid) records how a row arrived and never changes a calculation. A CSV row always has an `import_id` and nothing else does (CHECK). `csv` means "from a statement file": rows read from a PDF statement are `csv` too (`rules.md` Transactions #15). Only a `plaid` row may carry `external_id`, the provider's id, unique per account.
- Deleting an `imported_files` row deletes its transactions (`rules.md` Transactions #13). A transfer partner outside the import keeps its row and loses its pair link.
- Dedup lives on the ledger: unique `(user_id, account_id, dedup_hash)` among rows that are not void. The hash includes an occurrence ordinal, so identical real purchases on one day stay distinct.
- `dedup_hash` is lowercase hex SHA-256 of the JSON array `["mc-dedup-v1", account id, date, direction, amount cents, description, ordinal]`. The description is NFC, whitespace-collapsed, trimmed, and lowercased; the ordinal counts identical rows within one statement from 0. Stored hashes depend on this format, so it never changes in place: a new format takes a new version prefix (`src/domain/ingestion/dedup.ts`, ONB-4). Pending rows are not hashed or committed.
- `imported_files` stores a neutral `label` (1–120 characters), a `purpose` (`onboarding` or `import`), and `coverage`: a list of per-account statement start and end dates and row counts. `filename` must be null; file names are not stored.
- `import_rows` is retired: its rows were purged and a CHECK rejects new ones. `transactions.import_row_id` is a legacy column, always null for new rows.
- Suggestions, observed spending, and recurring series are derived on read and never stored (principle 9).

Writes (migration `20261018160000_import_commit_and_delete.sql`, ONB-9), all `SECURITY INVOKER` and audited with ids and counts only:

- `commit_import_batch(p_batch jsonb) → jsonb` inserts the import row and its transactions, skipping (and counting) any row whose `(account_id, dedup_hash)` the ledger already holds, links transfer, card, and loan pairs whose two sides were both inserted, saves remembered corrections as `categorization_rules`, and returns `{ import_id, inserted, skipped }`. The server builds the payload after re-checking every row (`src/server/services/import-batch.ts`): account ownership, the recomputed dedup hash, type against direction, pair symmetry, and that a bucket chosen by a saved rule is one of the user's active buckets. During onboarding, rows reach buckets through the plan's categories. After onboarding (ONB-14), a row goes to the bucket its saved rule names, or else to the active bucket named after its category.
- `complete_statement_onboarding(p_plan, p_batch, p_year, p_month) → jsonb` runs `save_setup_plan` and then `commit_import_batch` in one transaction: the plan and the rows are saved together or not at all, and the user is onboarded only if both succeed. A repeat submission returns `already_onboarded` and writes nothing. `p_batch` null saves the plan alone (D1).
- `delete_import_batch(p_import_id) → integer` deletes the import and, by cascade, its transactions; a partner outside the import keeps its row and loses its pair link. Returns the number of transactions removed; another user's or an unknown import raises `P0002`.

### Correcting transactions

Migration `20261020120000_transaction_corrections.sql` (rules.md Transactions #11, #12; criterion 2.10):

- **`guard_transaction_correction` (BEFORE UPDATE).** It keeps a row consistent whatever the path:
  - An imported row (`source` other than `manual`) keeps its `raw_description`, amount, date, account, dedup hash, source, and import.
  - A type change never turns money in into money out, or back; "other" counts as money in. A matched transfer (`transfer_pair_id` set) keeps its type.
  - Only purchases, fees, interest, cash withdrawals, refunds, reimbursements, and loan payments take a bucket, and only an active bucket.
  - A correction can settle a row, put it back for review, or void it; it never sets `pending`, which only comes from the source.
- **`audit_transaction_correction` (AFTER UPDATE).** It writes a `transaction_corrected` audit row for every change to `bucket_id`, `transaction_type`, `status`, or `is_excluded_from_spending`, including direct updates under RLS. The row's metadata holds the changed field names and their old and new ids, type and status names, or booleans. It never holds an amount or a description.
- **`correct_transactions(p_ids, p_changes, p_rule)` → integer.** `SECURITY INVOKER`. It applies one change to up to 500 of the caller's rows in one transaction: any of `bucket_id`, `transaction_type`, `status`, and `is_excluded_from_spending`, where an absent key leaves the field alone.
  - Any id that isn't the caller's fails the whole call (`P0002`).
  - An optional `p_rule` (`match_pattern`, `bucket_id`) remembers a merchant → bucket rule for future imports, kept to one rule per pattern.
- **Remembered rules stay the user's own** (migration `20261023120000_tenant_scoped_rules.sql`, SEC-1). `categorization_rules.bucket_id` and `merchant_id`, and `merchant_aliases.merchant_id`, reference `(user_id, id)`, so a rule can't point at another user's row. The `categorization_rules_guard` trigger also refuses a saved or re-pointed rule whose bucket isn't one of its owner's active buckets (`23503`), on every write path. Archiving a bucket later leaves its rules in place; imports apply only active buckets.
  - The app sends the normalized merchant key as the pattern.

### Manual transactions

`rules.md` Transactions #14. No migration: the app inserts under RLS, and the existing composite keys keep every link the caller's own.

- A manual row has `source = 'manual'`, `status = 'settled'`, no `import_id`, no `dedup_hash`, and no `raw_description`. `description` is what the user typed (1–120 characters). `occurred_at` is noon UTC on the chosen date, like an imported row.
- A transfer, card payment, or loan payment is two rows in one `INSERT`, each naming the other in `transfer_pair_id`: `transfer_out` and `transfer_in`, or the payment type on both. Neither takes a bucket.
- A mistaken entry is voided through `correct_transactions` with `{"status": "void"}`, with its pair, so `audit_transaction_correction` records it. It is never deleted.
- The service checks the kind against the account type, the destination of a movement, an active bucket, and a date no later than today (`src/domain/cash-flow/manual-entry.ts`). `scripts/manual-transactions.integration.sql` covers the database side.

### Bucket plan vs period instance

- The recurring plan lives on the bucket: `default_monthly_target_cents` and `default_cap_type`.
- A period instance lives in `budget_bucket_targets` for that month (planned amount, cap, rollover).
- **Precedence:** if a `budget_bucket_targets` row exists for the bucket in that period, it is the effective target — including an explicit `planned_cents = 0`. If no row exists, the bucket default is the effective target.
- `ensure_monthly_period` materializes the monthly period (upsert on `(user_id, year, month)` where monthly) and snapshots missing target rows from those defaults on first read of a new month. Existing rows are never overwritten, so an override survives and a later change to the bucket default applies only to months not yet opened. Archived buckets are not carried into a new month.
- Materialize the **current** month only. Opening a past month would snapshot today's plan into history; a read of an unopened past month should resolve through the bucket default instead.
- "Current month" is the calendar month of today's date in the user's timezone (`profiles.timezone`), resolved once at the request boundary by `src/lib/dates/time-zone.ts` and passed down. Setup and every read use the same rule.
- Active bucket names are unique per user (`archived_at IS NULL` only). Archiving a bucket frees the name.
- Buckets are archived (`archived_at` set, `is_active = false`), never deleted: `transactions`, `categorization_rules`, and `recurring_bills` reference them `ON DELETE SET NULL`. Plan reads skip archived buckets; their target rows stay as history.
- `sort_order` holds the user's bucket order (the order chosen in setup). Lists sort by it, then by name.

### Editing the plan after setup

The Budgets tab writes through two functions, both `SECURITY INVOKER` and owned by `auth.uid()`:

- `save_budget_bucket(p_name, p_bucket_type, p_monthly_target_cents, p_cap_type, p_year, p_month, p_bucket_id default null)` creates a bucket (no id) or edits one, in one transaction with its target row. **The monthly amount takes effect now and from now on:** it becomes the bucket's recurring default and the given month's target row. Earlier months are never touched. There is no UI yet for a one-month-only override; the precedence rule above already supports one.
- `set_budget_bucket_archived(p_bucket_id, p_archived)` archives or restores a bucket and writes an `audit_events` row (`bucket_archived` / `bucket_restored`, ids only) in the same transaction. Archiving clears `funded_goal_id` and returns the goal that lost its funding; the goal itself is not changed. Restoring does not re-link.
- A new bucket is appended to the user's order (`sort_order = max + 1`).
- The funding link is not edited from the Budgets tab — it is set from the goal's side (below). A type change is rejected by `BudgetsService.saveBucket` when the bucket funds a goal the new type could not fund.
- Bucket-goal compatibility is enforced in the service, not by a database constraint or trigger. A caller who bypasses the service can only affect their own rows.

The Goals tab writes through two more, on the same terms:

- `save_goal(p_name, p_goal_type, p_target_cents, p_current_cents, p_priority, p_target_date default null, p_funding_bucket_id default null, p_goal_id default null)` creates a goal or edits one **and sets which bucket funds it**, in one transaction. Relinking releases the old bucket and links the new one together, so a goal is never left unfunded by a half-finished move and the one-funder-per-goal index is never tripped. It refuses a bucket that already funds a different goal. Only goals that are `active` or `paused` can be edited.
- `set_goal_status(p_goal_id, p_status)` changes a goal's status and writes an `audit_events` row (`goal_status_changed`, with the old and new status and ids only). Setting the status a goal already has is a no-op.

Status and funding:

| Change                | Funding bucket                                                             |
| --------------------- | -------------------------------------------------------------------------- |
| Pause                 | Keeps its link. The money is still budgeted; the goal shows no projection. |
| Complete              | Released. The bucket stays in the plan with its amount, unassigned.        |
| Archive (`cancelled`) | Released, the same way.                                                    |
| Resume / reactivate   | Nothing is restored. A released link has to be chosen again.               |

- **Causality runs one way.** A bucket's monthly amount is what funds its goal, so changing the bucket changes the goal's projection on the next read. Changing a goal — its target, its date, anything — never changes a bucket. Nothing synchronizes the two because nothing needs to: the projection is derived from both on every read.
- A goal's kind cannot change on edit: a savings goal stays a savings goal and a debt goal a debt goal, because the two stored amounts mean different things for each (see Goal amounts).
- There is no goal delete. "Archive" is the `cancelled` status.

### First-run setup

`save_setup_plan(p_plan jsonb, p_year integer, p_month integer)` writes the whole first-run plan in one transaction: it locks the caller's profile row, archives the signup starter buckets, inserts goals and buckets (each bucket carrying its own monthly amount and its goal link), calls `ensure_monthly_period` for the given month, and stamps `profiles.onboarded_at`. Any error rolls back every write.

- `SECURITY INVOKER`, so RLS applies to every statement. The owner is `auth.uid()`; the payload carries no user id.
- Idempotent: a caller whose profile is already onboarded gets `already_onboarded` and no writes. The profile row lock makes a concurrent second submission wait and then take that path.
- The server action validates the payload with Zod (`src/lib/validation/setup-plan.ts`) and checks bucket-goal compatibility with the domain predicate before calling it. The function itself relies on table constraints: non-negative amounts, the composite tenant keys, and one funding bucket per goal.

### Bucket-goal funding

- Cardinality is at most one bucket → zero-or-one goal (`budget_buckets.funded_goal_id`). A goal may be funded by at most one bucket (rules.md Savings and goals #10; partial unique index `budget_buckets_funded_goal_id_key`). A single bucket cannot point at more than one goal — there is no bucket-to-many-goals join table, and none is planned. Debt-payoff that looks like “one bucket, several debts” is not a second bucket-goal link; see the debt-optimizer note below.
- Compatibility: a goal may only be linked to a bucket whose `bucket_type` is compatible with the goal's purpose. `savings` and `goal` bucket types are both valid funding sources for savings-purpose goals (`emergency_fund`, `sinking_fund`, `future_purchase`, `travel`, `home_maintenance`, `investment`, `retirement`, `custom`); `debt` bucket type is the valid funding source for `debt_payoff` / `promo_payoff` goals. `essential` and `discretionary` buckets never fund a goal.
- A single debt-purpose bucket funding multiple debts (e.g. one "Debt Payoff" bucket split across several cards) is **not** modeled as one-bucket-to-many-goals. The bucket exposes a single pooled recurring amount; `src/domain/debt/debt-optimizer.ts` is the sole authority for splitting that amount across debts per the active payoff strategy (avalanche/snowball/hybrid/etc.). Do not add a bucket-goal allocation/split table to represent this — it would duplicate logic the optimizer already owns.
- A bucket's recurring `budget_bucket_targets` amount for the active period is the source of a linked goal's recurring/committed contribution. Do not also create a recurring `paycheck_allocations` row with `allocation_type = 'goal'` for the same cadence — that double-counts the commitment. Direct `goal_id`-targeted allocations are reserved for one-off contributions outside the bucket's recurring cadence (bonus, windfall, manual transfer).
- Goal trajectory ("on/off track") is a derived read, never stored (see Principle 9). Non-debt savings-goal trajectory (linear projection from the bucket's recurring committed amount) is in scope once bucket-goal linking ships. Debt-goal trajectory must include interest and is blocked on `debt_rate_history` and the debt optimizer — see Deferred, below.

### Goal amounts

A `goals` row has two amount columns, `target_cents` and `current_cents`. What they mean depends on the goal's purpose, and the two meanings are never interchangeable:

| Goal purpose                              | `target_cents`                                   | `current_cents`             |
| ----------------------------------------- | ------------------------------------------------ | --------------------------- |
| Savings (every type except the two below) | The amount to accumulate                         | The amount funded so far    |
| Debt (`debt_payoff`, `promo_payoff`)      | The balance to eliminate, as entered at creation | The amount paid down so far |

Application code never reads the raw pair. `src/domain/goals/goal-amounts.ts` maps it to a tagged `GoalAmounts` value at the repository boundary — `{ kind: "savings", targetCents, fundedCents }` or `{ kind: "debt", startingBalanceCents, paidDownCents }` — and back again on write, so a debt balance cannot be passed where a savings target is expected. That file is the only place the convention is encoded.

- **Funded amount.** `goals.current_cents` is the authoritative funded (or paid-down) amount. It is what setup writes and what the Goals tab will edit.
- **`goal_contributions` is not wired.** The table exists, but nothing writes to it or reads from it, and progress must not be derived from it — every goal created in setup would read as $0 funded. When contributions are activated alongside paycheck allocations, `current_cents` becomes a maintained rollup (opening amount plus contributions), updated only by the service that records a contribution.
- **The debt half is a starting figure, not the live balance.** `target_cents` and `current_cents` stay what was entered when the goal was created. A linked goal reads the live balance, the rate in force, and the payoff projection from `debts` and from its funding bucket's monthly amount (`rules.md` Savings and goals #14). **Never add balance, APR, or minimum-payment columns to `goals`.** An unlinked debt goal still shows the stored starting balance and has no payoff projection.
- **`goals.is_emergency` is derived and deprecated.** `goal_type = 'emergency_fund'` is the source of truth. A trigger sets `is_emergency` from `goal_type` on every insert and update, so a written value is ignored and the two cannot disagree. Application code neither reads nor writes it; drop the column in a later migration. (Emergency _accounts_ are a separate fact: `financial_accounts.is_emergency_savings`, which is what safe-to-spend reads.)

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
- Goal progress: the goal's stored funded amount (`goals.current_cents` — see Goal amounts). Bucket spend does not reduce goal funding. A bucket's recurring _allocation_ (planned target) drives a linked goal's recurring committed contribution and forecast; this is distinct from bucket _spend_ (actual transactions), which never affects goal funding.
- Cash withdrawals: type `cash_withdrawal`, status `pending_categorization` until categorized
- Budget periods: **auto monthly** primary; optional paycheck-scoped targets

## Constraints and indexes

- Money columns non-negative where applicable
- `goals.target_cents >= 0` (zero is a legitimate cleared-debt or undecided target)
- `apr_basis_points >= 0`
- One monthly `budget_periods` row per user per calendar month: unique `(user_id, year, month)` where `period_type = 'monthly'`
- Tenant composite keys: `UNIQUE (user_id, id)` on `goals`, `budget_buckets`, and `budget_periods`. Cross-table links are composite FKs so a row cannot point at another tenant's parent: `budget_buckets (user_id, funded_goal_id) → goals (user_id, id)` (`ON DELETE SET NULL`); `budget_bucket_targets (user_id, bucket_id) → budget_buckets (user_id, id)` and `(user_id, period_id) → budget_periods (user_id, id)` (`ON DELETE CASCADE`)
- Transactions use the same pattern: `UNIQUE (user_id, id)` on `financial_accounts`, `merchants`, `transactions`, and `imported_files`, and `transactions` links through `(user_id, account_id)` (`CASCADE`), `(user_id, bucket_id)`, `(user_id, merchant_id)`, `(user_id, transfer_pair_id)` (each `ON DELETE SET NULL` of that column only), and `(user_id, import_id)` (`CASCADE`).
- Import dedup: unique `(user_id, account_id, dedup_hash)` on `transactions` where `dedup_hash` is set and the row is not void; unique `(account_id, external_id)` for provider records
- Promotion expiration indexed by `(debt_id, expires_on)`
- `paycheck_allocations`: at most one of `recurring_bill_id`, `bucket_id`, `goal_id`, `debt_id`. When a goal is funded by a bucket, its recurring commitment is carried by the `bucket_id`-targeted allocation; a `goal_id`-targeted allocation represents a one-off contribution, not the recurring cadence.
- Transactions indexed by `(user_id, occurred_at)`, `(account_id, occurred_at)`, `(user_id, status)`

## RLS

Every user-owned table has SELECT/INSERT/UPDATE/DELETE policies scoped to `auth.uid()` (`profiles` uses `id = auth.uid()`).  
Server services must also derive `userId` from the session and never trust client-supplied ownership fields.

Table privileges are granted explicitly in migrations, not inherited from project defaults: `authenticated` gets `SELECT, INSERT, UPDATE, DELETE` on RLS-enabled tables only, `service_role` gets all tables, and `anon` gets nothing. A migration that creates a user-owned table must enable RLS, add all four policies, **and** grant the table to `authenticated` and `service_role`. `scripts/schema-hardening.integration.sql` fails CI if an RLS table is not granted, or if a table without RLS is reachable by `authenticated`.

## Safe-to-spend vs budget-remaining

These are **separate** derived calculations (not stored tables):

- **Safe to spend** — cash after obligations through next paycheck (may be negative)
- **Budget remaining** — planned vs actual inside discretionary/lifestyle buckets for a period

Goal-Safe Spend (spending guidance that accounts for goal delay) is a future concept; schema supports `funded_goal_id` on buckets and contribution linkage without implementing that engine yet. Narrower non-debt goal trajectory (see Bucket-goal funding, above) is not the same feature and may ship ahead of it — it does not require the full optimizer.

## Deferred (not in Sprint 1 schema)

- A linked debt-payoff goal reads its balance and payoff projection from the debt and its funding bucket. `debt_promotions` stores the remaining balance, expiration, and deferred-interest flag; the debt screen flags deferred interest at 90, 60, 30, 14, and 7 days. Original amount, start date, estimated retroactive interest, and payment allocation rules are not stored yet (`rules.md` Promotional financing #1, #4, and #5). `debt_rate_history` stores every APR with its effective date (`rules.md` Debt #3); `debts.apr_basis_points` is the rate in force when the debt was last saved; the app reads the rate in force from the history, so a future-dated rate takes effect on its date.
- `scenarios` / `scenario_results` persistence
- Canonical-source fields (`source`, `external_id`, `institution_name`, `balance_as_of`), `bank_connections`, and the non-exposed `private.plaid_items` — designed in `privacy-architecture.md` §5, added in Phase 2 (fields) and with the Plaid proof of concept (tables)
- Multi-currency columns
- Full Goal-Safe Spend optimizer
- AI categorization

## Signup seeding

`handle_new_user` creates a `profiles` row and default **budget buckets** (system names for convenience only). Domain logic must not hard-code bucket names. First-run setup archives these starter buckets and replaces them with the user's plan (see First-run setup).
