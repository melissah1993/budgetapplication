# Mission Control --- MVP Sprint Tracker

> Working roadmap for Mission Control. Update this file as features move
> from planned → in progress → complete.

## Status Legend

- [ ] Planned
- \[\~\] In progress
- [x] Complete
- \[!\] Blocked / needs decision

---

## Sprint 1 --- Financial Plan

**Goal:** Establish how the user wants money allocated and what they are
working toward.

### Sprint 1A --- Foundation

- [x] Mission Control application shell
- [x] Navigation
- [x] Dashboard foundation
- [x] Financial Setup flow
- [x] Budget Buckets UI
- [x] Financial Goals UI
- [x] Review Plan UI
- [x] Initial Debts, Paychecks, Transactions, Imports, Budgets, Goals,
      and Settings routes

### Sprint 1B --- Buckets → Goals

- \[\~\] Separate bucket purpose from spending classification
- \[\~\] Bucket purposes: Spending / Savings / Debt
- \[\~\] Spending buckets support Essential / Discretionary
  classification
- \[\~\] Savings and Debt buckets do not require Essential /
  Discretionary
- \[\~\] Add `Fund from` relationship to goals
- \[\~\] Filter compatible funding buckets by goal type
- \[\~\] Allow creation of a funding bucket while creating a goal
- \[\~\] Use bucket allocation as the source of recurring goal
  contributions
- \[\~\] Add goal completion forecasts
- \[\~\] Add On Trajectory / Off Trajectory status
- \[\~\] Calculate required allocation to hit a target date
- \[\~\] Update Review Plan to show Bucket → Goal relationships
- [ ] Persist revised bucket/goal model
- [ ] Remove remaining hard-coded sample budget/goal data from
      dashboard
- [ ] Validate calculations and edge cases

Debt-goal forecasting deferred to Sprint 7 per rules.md Savings and
goals #14 — 1B shows linkage and funded amount only.

**Core model:** `Income → Buckets → Goals → Forecasts`

**Exit criteria:** A user can create a monthly financial plan, connect
long-term goals to recurring allocations, and see labeled savings
forecasts. Debt-payoff goals show linkage and funded amount only.

---

## Sprint 2 --- Accounts

**Goal:** Teach Mission Control where money lives and what each account
is for.

- [ ] Account CRUD
- [ ] Account name, institution, and type
- [ ] Account roles: Spending / Bills / Reserve / Savings / Debt /
      External bill-pay
- [ ] Current balance
- [ ] Mark balances as spendable vs protected
- [ ] Protected savings handling
- [ ] Identify accounts owned by the user
- [ ] Internal transfer relationships
- [ ] External-owned-account / bill-pay handling
- [ ] Include/exclude account from Safe to Spend
- [ ] Account-level settings

**Exit criteria:** Mission Control knows which balances are available,
which are protected, and which transfers are simply money moving between
the user's accounts.

---

## Sprint 3 --- Transactions & Imports

**Goal:** Understand what actually happened to the user's money.

### Imports

- [ ] CSV and bank statement upload
- [ ] Import preview
- [ ] Column mapping
- [ ] Validation before commit
- [ ] Duplicate detection

### Transaction Engine

- [ ] Transaction ledger
- [ ] Merchant normalization
- [ ] Bucket/category suggestions
- [ ] Manual recategorization
- [ ] Remember categorization rules
- [ ] Essential vs discretionary classification
- [ ] Search/filtering

### Money Movement Intelligence

- [ ] Detect and match internal transfers
- [ ] Exclude internal transfers from spending
- [ ] Recognize credit-card and debt payments
- [ ] Recognize savings contributions and withdrawals
- [ ] Handle transfers to external bill-pay accounts
- [ ] Flag ambiguous transactions for review
- [ ] Flag anomalies / unusual spending

**Exit criteria:** Imported activity reconciles into actual spending,
debt payments, savings movement, and transfers without double-counting
money.

---

## Sprint 4 --- Paychecks & Bills

**Goal:** Understand what money is coming in and what must be paid
before the next horizon.

- [ ] Recurring income sources
- [ ] Pay frequency and actual paycheck dates
- [ ] Biweekly and semimonthly schedules
- [ ] Three-paycheck months
- [ ] Variable paycheck amounts
- [ ] Confirmed vs projected income
- [ ] Recurring and variable bills
- [ ] Due dates and autopay status
- [ ] Funding account
- [ ] Assign bills to paycheck horizons
- [ ] Split obligations across paychecks
- [ ] Funded vs unfunded obligations
- [ ] Upcoming obligation timeline

**Exit criteria:** Mission Control can project cash obligations from
today through upcoming paychecks.

---

## Sprint 5 --- Safe to Spend

**Goal:** Answer: **"How much can I safely spend right now?"**

- [ ] Spendable cash calculation
- [ ] Protected savings exclusion
- [ ] Required cash buffer
- [ ] Upcoming obligation deduction
- [ ] Pending authorization handling
- [ ] Confirmed income before next paycheck
- [ ] Savings, debt, and goal commitments
- [ ] Paycheck-horizon calculation
- [ ] Explainable Safe to Spend breakdown
- [ ] Distinguish Safe to Spend from Budget Remaining
- [ ] Warning states when cash is tight
- [ ] Dashboard integration

**Core concept:**
`Spendable cash + confirmed incoming cash - obligations - protected funds - required buffer - commitments = Safe to Spend`

**Exit criteria:** Safe to Spend is traceable, explainable, and based on
real cash obligations rather than simply a budget balance.

---

## Sprint 6 --- Reconciliation / Where Did My Money Go?

**Goal:** Explain cash movement instead of merely displaying
transactions.

- [ ] Opening cash vs closing cash
- [ ] Income received
- [ ] Actual spending by bucket
- [ ] Debt payments
- [ ] Savings contributions and withdrawals
- [ ] Internal transfers excluded
- [ ] External bill-pay transfers reconciled
- [ ] Unexplained variance detection
- [ ] Trace reserve/savings withdrawals to final use where possible
- [ ] Monthly and paycheck-to-paycheck cash-flow stories
- [ ] Overspending explanation

Example:

```text
Reserve started at       $5,000
Travel                   -$1,000
Debt payment               -$816
Bills shortfall          -$1,000
Other                      -$184
Reserve now              $2,000
```

**Exit criteria:** A user can ask "Where did my money go?" and receive
an understandable explanation without internal transfers inflating
spending.

---

## Sprint 7 --- Debt Command Center

**Goal:** Produce accurate, adjustable debt payoff plans.

- [ ] Debt CRUD
- [ ] Current balances
- [ ] APR and rate history
- [ ] Add debt-specific goal fields: balance, APR, minimum payment
- [ ] Account for interest in debt payoff forecasts
- [ ] Support editable/changing APRs
- [ ] Show estimated monthly and total remaining interest
- [ ] Minimum payments
- [ ] Promo APR and expiration dates
- [ ] Monthly interest calculation
- [ ] Principal vs interest breakdown
- [ ] User-adjustable payoff allocation
- [ ] Allocation may change month to month
- [ ] Payoff date forecast
- [ ] Total remaining interest forecast
- [ ] Avalanche / snowball / custom strategies
- [ ] Compare payoff scenarios
- [ ] Show impact of payment changes
- [ ] Debt-free launch date
- [ ] Integrate with buckets and Safe to Spend

**Important:** Never calculate payoff dates by treating the full payment
as principal. Interest and changing APRs must be included.

**Exit criteria:** Debt projections remain accurate when rates or
monthly payoff allocations change.

---

## Sprint 8 --- "Can I Buy This?" Simulator

**Goal:** Turn Mission Control into a financial decision engine.

- [ ] Enter proposed purchase
- [ ] Amount and category/bucket
- [ ] Cash vs credit/financing
- [ ] One-time vs recurring
- [ ] Safe to Spend impact
- [ ] Cash and budget impact
- [ ] Emergency savings impact
- [ ] Upcoming obligations impact
- [ ] Debt payoff impact
- [ ] Goal completion impact
- [ ] Identify which goal would be delayed and by how much
- [ ] Suggest funding adjustment when appropriate
- [ ] Recommendation: Safe now / Safe with adjustment / Wait / High
      risk
- [ ] Explain why the recommendation was made
- [ ] Scenario comparison

**Exit criteria:** Mission Control can evaluate a purchase in the
context of the user's entire financial plan rather than answering only
from current cash.

---

## Post-MVP

- [ ] Automated bank connections
- [ ] Smarter merchant/category learning
- [ ] Subscription detection
- [ ] Cash-flow anomaly detection
- [ ] Goal scenario modeling
- [ ] Debt refinance scenarios
- [ ] Large purchase planning
- [ ] Net worth
- [ ] Historical trends
- [ ] Notifications / alerts
- [ ] Mobile optimization / native experience
- [ ] AI financial copilot layer

---

## Product Rules to Protect

1.  Buckets are recurring allocations; goals are outcomes.
2.  A recurring contribution should have one source of truth: the
    funding bucket.
3.  Transfers between owned accounts are not spending.
4.  Credit-card payments are not new spending if the underlying
    purchases were already counted.
5.  Savings withdrawals are not automatically spending; trace what the
    money ultimately funded.
6.  Safe to Spend and Budget Remaining are different numbers.
7.  Protected savings should not silently become spendable cash.
8.  Forecasts must update when their underlying assumptions change.
9.  Debt forecasts must account for interest.
10. Mission Control should explain consequences, not merely show
    balances.
11. Every important calculated number should eventually be explainable
    to the user.

---

## Current Focus

**Active Sprint:** Sprint 1B --- Buckets → Goals

**Next Sprint:** Sprint 2 --- Accounts

**Rule:** Do not expand scope until Sprint 1B exit criteria are met.
