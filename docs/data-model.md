# Data Model

All tables use UUID primary keys and user ownership via `user_id` (except `profiles`, keyed by `id = auth.users.id`).

## Core entities

| Table | Purpose |
|---|---|
| `profiles` | User settings (timezone) |
| `financial_accounts` | Checking, savings, credit cards |
| `transactions` | Ledger entries with typed semantics |
| `transaction_categories` | User categories |
| `category_rules` | Auto-categorization patterns |
| `recurring_bills` | Committed obligations |
| `paycheck_schedules` | Biweekly anchor |
| `paychecks` | Expected/received paycheck instances |
| `paycheck_allocations` | Bill funding per paycheck |
| `debts` | Non-mortgage revolving/installment debts |
| `debt_promotions` | Promotional balances with expiration |
| `debt_payments` | Minimum vs extra payment tracking |
| `monthly_budgets` | Monthly budget header |
| `budget_categories` | Per-category allocations |
| `savings_goals` | Target savings buckets |
| `goal_contributions` | Contributions toward goals |
| `reimbursements` | Pending/received reimbursements |
| `imported_files` | CSV upload metadata |
| `import_rows` | Raw/normalized import rows |

## Key relationships

- `financial_accounts` → `transactions`
- `transactions.transfer_pair_id` links internal transfers
- `debts.account_id` optionally links to credit card account
- `paycheck_allocations.recurring_bill_id` assigns bills to paychecks
- `import_rows.transaction_id` links committed imports

## Constraints

- Money columns: non-negative where applicable, stored as cents
- APR: `apr_basis_points >= 0`
- Import dedup: unique `(user_id, dedup_hash)` for non-rejected rows
- Promotion expiration indexed by `(debt_id, expires_on)`

## RLS

Every table has SELECT/INSERT/UPDATE/DELETE policies scoped to `auth.uid()`.

## Known simplification

`financial_accounts.current_balance_cents` is stored for scaffold convenience. Long-term, balances should be derived from transactions.
