Before modifying code, read all authoritative product documentation:

- docs/vision.md
- docs/product.md
- docs/rules.md
- docs/architecture.md
- docs/financial-domain.md

Infrastructure is already complete:

- authentication
- Supabase
- Vercel

We are revising the first product vertical slice.

The objective is not only to calculate safe-to-spend.

We first need enough financial context to understand:

1. what money exists,
2. what money is already committed,
3. what the user has already spent,
4. which budget buckets that spending belongs to,
5. which financial goals are being funded,
6. and what remains genuinely available.

The first useful product milestone should answer:

“How much can the authenticated user safely spend before the next paycheck, how much remains within their spending plan, and which goals would be affected?”

Do not implement yet.

# Product model

We need three distinct concepts:

## Safe to Spend

Cash the user could spend without:

- missing committed bills,
- missing required debt payments,
- touching protected emergency savings,
- violating required cash buffers,
- or counting uncertain income/reimbursements.

## Budget Available

The remaining amount inside the relevant spending buckets.

Example:
Safe to spend may be $1,500, but only $400 may remain in the user’s discretionary/fun buckets.

## Goal-Safe Spend

Eventually, the amount the user can spend without materially delaying active goals.

This does not need to be fully implemented in Sprint 1, but the data model must not prevent it.

# Sprint 1 scope

Design the architecture for:

1. financial accounts
2. account balance snapshots
3. budget buckets
4. monthly/paycheck budget targets
5. goals
6. goal funding / contributions
7. transactions
8. CSV transaction imports
9. transaction categorization
10. merchant normalization / categorization rules
11. internal transfer handling
12. reimbursements
13. paycheck schedules
14. paychecks
15. recurring bills
16. paycheck allocations
17. required cash buffer
18. safe-to-spend calculation
19. budget-remaining calculation
20. reconciliation between projected and actual spending

Do not build polished dashboards, charts, AI, Plaid, investment tooling, or advanced debt optimization yet.

# Budget bucket requirements

Buckets represent financial purpose, not simply merchant category.

Initial examples:

- Housing
- Utilities
- Transportation
- Groceries
- Dining / Coffee
- Entertainment
- Family / Gifts
- Health / Fitness
- Beauty
- Home Maintenance
- Travel / Weddings
- Shopping / Amazon
- Subscriptions
- Minimum Debt Payments
- Extra Debt Payoff
- Savings
- Sinking Funds
- Miscellaneous

Buckets must support:

- name
- parent / hierarchy if appropriate
- type:
  - essential
  - discretionary
  - debt
  - savings
  - goal
- monthly target
- optional per-paycheck target
- hard or soft cap
- rollover behavior
- active/inactive status
- reporting inclusion/exclusion
- user-defined buckets

Do not hard-code the example buckets into domain logic.

# Goal requirements

Goals must support examples such as:

- Emergency fund target
- Pay Citi to $0
- Pay deferred-interest Best Buy balance before expiration
- Wedding travel fund
- Home maintenance fund
- Future refrigerator
- Retirement contribution
- Future investment / real-estate fund

A goal should support:

- target amount
- current funded amount
- target date
- priority
- status
- goal type
- linked account/debt when applicable
- funding strategy
- contributions
- optional required minimum contribution

Goals must be independent from budget buckets while allowing a bucket allocation to fund a goal.

# Transaction requirements

Transactions must distinguish:

- purchase
- income
- internal transfer
- credit-card payment
- debt payment
- refund
- fee
- interest
- reimbursement
- cash withdrawal
- other

Important rules:

- Internal transfers are not spending.
- Credit-card payments are not spending.
- Credit-card purchases are spending.
- Reimbursements do not become available cash until actually received.
- Partial reimbursements must work.
- Refunds should reduce the related spending category when matched.
- Cash withdrawals need reconciliation before being treated as a final spending category.
- Every imported transaction retains its raw description.
- Manual corrections must be auditable.
- Duplicate imported transactions must not affect calculations.

# Transaction import workflow

Design a staged import pipeline:

1. upload CSV
2. parse raw rows
3. normalize fields
4. identify source account
5. detect duplicates
6. suggest transaction type
7. normalize merchant
8. suggest bucket
9. suggest transfers/reimbursements
10. preview
11. user corrects
12. commit
13. reconciliation

Categorization must initially be deterministic/rule-based, not AI-dependent.

Manual corrections should be able to create reusable categorization rules such as:

STARBUCKS -> Dining / Coffee
FPL -> Utilities
LA FITNESS -> Health / Fitness
AMEX EPAYMENT -> Credit Card Payment
TRANSFER TO CHK -> Internal Transfer

Rules must be scoped to the authenticated user.

# Paycheck requirements

Support:

- biweekly
- semimonthly
- monthly
- irregular/manual

Biweekly schedules must naturally support three-paycheck months based on actual dates.

Paychecks need:

- expected date
- actual date
- expected net amount
- actual net amount
- status

Allocations need:

- paycheck
- amount
- allocation type
- target bill/bucket/goal/debt
- status:
  - planned
  - reserved
  - transferred
  - paid
  - reconciled

# Recurring bill requirements

Bills need:

- amount or estimate
- frequency
- due date
- source/payment account
- essential/discretionary classification
- linked bucket
- paycheck assignment strategy
- active status

Bills may:

- be split across paychecks
- vary in amount
- use conservative estimates
- require sinking-fund treatment for annual/irregular costs

Autopay does not mean funded.

# Safe-to-spend requirements

Safe to spend must exclude:

- protected emergency savings
- required checking buffer
- bills due before the next paycheck
- minimum debt payments
- committed extra debt payments
- committed savings
- committed goal contributions
- pending authorizations
- uncertain reimbursements
- uncleared income
- known near-term required obligations

Available credit is never included.

Return an explainable result containing:

- safeToSpend
- spendableCash
- reservedMoney
- nextPaycheckDate
- reservation line items
- warnings
- assumptions

The engine must be pure TypeScript and have no React, Next.js, or Supabase dependencies.

# Budget-remaining requirements

The system must calculate:

- planned bucket amount
- actual committed spending
- actual settled spending
- remaining amount
- overage
- rollover where applicable

Debt payments and internal transfers must not inflate lifestyle spending.

We must be able to distinguish:

“Technically safe to spend $1,500”

from

“Only $400 remains in your discretionary budget.”

# Reconciliation requirements

Projected values and actual values must remain distinct.

We need a model for:

- expected paycheck vs actual paycheck
- estimated bill vs actual bill
- planned allocation vs executed allocation
- imported transaction vs expected recurring bill
- projected month-end cash vs actual month-end cash
- unexplained variance

Unexplained variance should be treated as a data-quality problem.

# Constraints

- Store money as integer cents.
- Store APR as basis points.
- Use explicit timezone boundaries.
- Domain calculations must be framework-independent.
- RLS on every user-owned table.
- Server-side authorization in addition to RLS.
- No real financial data in fixtures.
- No secrets or transaction descriptions in production logs.
- Do not make Google Sheets a second writable source of truth.
- Postgres is the application source of truth.

# Required planning output

Do not implement yet.

Produce:

1. Current repository assessment
2. Proposed entities and schema
3. Entity relationship explanation
4. Which entities should be combined versus separate
5. Proposed domain value objects and interfaces
6. End-to-end transaction import flow
7. Categorization rule architecture
8. Bucket model
9. Goal model
10. Paycheck/bill/allocation model
11. Safe-to-spend domain design
12. Budget-remaining domain design
13. Reconciliation design
14. RLS and authorization strategy
15. Migration sequence
16. Testing strategy
17. Important edge cases
18. Expensive-to-reverse decisions
19. Areas where the docs are ambiguous or conflicting
20. Areas that appear overengineered for MVP
21. Recommended implementation tickets in dependency order

End with:

- assumptions,
- open product questions,
- and a recommendation of whether the design is ready for architecture review.

Wait for approval before writing code.

---

# Design locked

Sprint 1 design is approved and implemented against:

- [data-model.md](data-model.md) — authoritative entity catalog
- [architecture.md](architecture.md) — layer boundaries and domain modules
- Product defaults: expire discretionary rollover; profile-level cash buffer; goal funding via contributions only; cash withdrawals as `cash_withdrawal` + `pending_categorization`; monthly budget periods with optional paycheck targets

Goal-Safe Spend remains a schema-supported future concept, not a Sprint 1 engine.
