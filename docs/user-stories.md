# Mission Control — User Stories

## Purpose

Mission Control is a financial decision-support app designed to answer:

- Where did my money actually go?
- How much can I safely spend?
- Am I overspending or just moving money between accounts?
- What money is already committed?
- What happens to my goals if I make a purchase?
- Which debt should I pay next?
- Am I actually improving month over month?

The product must distinguish **cash movement** from **true spending** and make recommendations explainable.

---

# Epic 1 — Financial Setup

## US-001 — Create a financial plan

**As a user,** I want to create an initial financial plan, **so that** Mission Control understands how I want my money organized.

### Acceptance criteria

- I can configure budget buckets.
- I can configure financial goals.
- I can review before saving.
- I can leave setup and resume later.
- I can edit the plan after onboarding.

## US-002 — Use starter buckets

**As a user,** I want suggested starter buckets, **so that** I do not have to build my budget structure from scratch.

- Starter buckets are optional.
- I can accept, remove, rename, or replace them.
- I can add custom buckets.
- Starter buckets are not hard-coded domain requirements.

## US-003 — Define bucket purpose

**As a user,** I want each bucket to have a financial purpose, **so that** Mission Control can distinguish essentials, discretionary spending, savings, and debt.

Bucket types:

- Essential
- Discretionary
- Savings
- Debt

## US-004 — Set monthly bucket targets

**As a user,** I want to set a monthly target for each bucket, **so that** I can compare planned and actual spending.

Show:

- Planned
- Settled
- Pending
- Remaining
- Overage

## US-005 — Choose how to start

**As a new user,** I want to choose between starting from my statements and setting up by hand, **so that** I can begin with whatever I have on hand.

- Importing statements is recommended; manual setup is an equal choice and is unchanged.
- Before any file is chosen, I am told what is kept (the transactions I approve, not the file) and that I can delete an import later.

## US-006 — Start from my statements

**As a new user,** I want to import recent statements for my accounts, **so that** my plan starts from what I actually spend.

- CSV first, one file per account, read on my device.
- I map columns, confirm whether amounts are charges or credits, and confirm the statement period.
- Duplicates, transfers between my accounts, and card payments are recognized before anything is counted.
- Anything ambiguous is put in front of me rather than guessed.

## US-007 — See my spending before I plan

**As a new user,** I want to see my monthly spending by category from my statements, **so that** I understand my history before I set a budget.

- Only complete months are averaged; partial months are labeled.
- Money moved between my accounts, card payments, and savings are shown separately, never as spending.
- History is never presented as a budget.

## US-008 — Review suggested buckets

**As a new user,** I want suggested monthly buckets I can change, **so that** I do not have to build a plan from a blank page.

- Each suggestion shows what I spent, the suggested amount, how confident it is, and why.
- I can rename, retype, change the amount, merge, split, remove, and add buckets, and recategorize transactions.
- Removed buckets stay visible with their spending.

## US-009 — Approve a plan that fits my income

**As a new user,** I want my plan checked against my income and obligations before I approve it, **so that** I do not save a plan that cannot work.

- I enter my take-home pay; without it, an estimate from my statements is labeled as one.
- A shortfall is shown in dollars and needs my acknowledgment; nothing is cut automatically.
- Approving saves my buckets and goals the same way manual setup does, then takes me to goals and the dashboard.

---

# Epic 2 — Goals

## US-010 — Create financial goals

**As a user,** I want to define financial goals, **so that** Mission Control understands what I am working toward.

Goal examples:

- Emergency fund
- Debt payoff
- Travel
- Wedding expenses
- Home project
- Future purchase
- Retirement / investing
- Custom savings goal

Fields:

- Name
- Goal type
- Target amount
- Current amount where applicable
- Optional target date
- Priority
- Status

## US-011 — Prioritize goals

**As a user,** I want to rank my goals, **so that** Mission Control can explain which goals are affected by spending decisions.

Priority:

- High
- Medium
- Low

## US-012 — Track goal progress

**As a user,** I want to see progress toward each goal, **so that** I know whether I am on track.

---

# Epic 3 — Accounts

## US-020 — Add financial accounts

**As a user,** I want to define the accounts I use, **so that** Mission Control understands where my money lives.

Account roles may include:

- Spending checking
- Bills checking
- Savings / reserve
- Emergency savings
- Credit card
- Loan
- Mortgage
- Investment / retirement
- External bill-payment account

## US-021 — Assign account roles

**As a user,** I want to assign a role to each account, **so that** Mission Control understands whether it is used for spending, bills, savings, or debt.

Example:

- `...7800` → Spending
- `...7880` → Bills
- `...6786` → Reserve
- Spectrum account → Mortgage / car bill funding

## US-022 — Mark protected savings

**As a user,** I want to mark savings as protected, **so that** emergency savings is excluded from Safe to Spend.

---

# Epic 4 — Transaction Import

## US-030 — Upload recent transactions

**As a user,** I want to upload recent transactions, **so that** Mission Control can understand what I actually spent.

Initial support:

- CSV import
- Raw description
- Source account
- Date
- Amount
- Duplicate detection
- Preview before commit

## US-031 — Review imported transactions

**As a user,** I want to review Mission Control's interpretation, **so that** incorrect assumptions do not distort my budget.

Review fields:

- Date
- Raw description
- Normalized merchant
- Amount
- Source account
- Suggested transaction type
- Suggested bucket
- Duplicate warning
- Transfer warning
- Reimbursement warning

## US-032 — Categorize transactions into buckets

**As a user,** I want transactions assigned to buckets, **so that** I can see how spending compares with my plan.

- Categorization begins rule-based.
- I can correct categories.
- Corrections can create reusable user-specific rules.

## US-033 — Normalize merchants

**As a user,** I want noisy bank descriptions normalized, **so that** repeated merchants are easy to recognize.

Examples:

- `STARBUCKS...` → Starbucks
- `DD *DOORDASH...` → DoorDash
- `IC* INSTACART...` → Instacart
- `AMERICAN EXPRESS ACH PMT...` → American Express Payment

---

# Epic 5 — Transaction Classification and Transfers

## US-040 — Distinguish spending from transfers

**As a user,** I want Mission Control to distinguish real spending from money moved between my accounts, **so that** transfers do not make it look like I spent money twice.

Transaction types:

- Purchase
- Income
- Internal transfer
- Savings contribution
- Savings withdrawal
- Credit-card payment
- Debt payment
- Refund
- Fee
- Interest
- Reimbursement
- Cash withdrawal
- Other

## US-041 — Match internal transfers

**As a user,** I want transfers between my accounts matched into one logical event, **so that** the same dollars are not counted as an expense and income.

Example:

`7800 → 7880 = $816`

should be one transfer event, not:

- $816 expense
- $816 income

## US-042 — Trace transfer destination purpose

**As a user,** I want Mission Control to understand why money moved, **so that** I can trace cash to its final use.

Example:

`Reserve → Bills account → American Express`

should become:

> Savings drawdown: $816  
> Final use: American Express payment  
> Purpose: Debt payment

## US-043 — Handle external accounts I own

**As a user,** I want transfers to my accounts at other institutions to remain transfers, **so that** leaving one bank is not automatically treated as spending.

## US-044 — Avoid double-counting final expenses

**As a user,** I want the final expense counted once, **so that** staging money in a bills account does not inflate spending.

Example:

`Spending → Bills account → Mortgage`

Count:

- Transfer: not spending
- Mortgage payment: housing expense

---

# Epic 6 — Savings Drawdown

## US-050 — Explain where my savings went

**As a user,** I want Mission Control to explain why my savings balance declined, **so that** money does not feel like it mysteriously disappeared.

Example:

```text
WHERE DID MY SAVINGS GO?

Starting reserve                     $5,000

Vegas / travel                      -$1,000
American Express payment              -$816
Mortgage/car account shortfall      -$1,000
Other transfers / spending            -$184

Current reserve                      $2,000
```

## US-051 — Separate savings drawdown from overspending

**As a user,** I want to know whether savings funded planned bills, debt, emergencies, travel, or discretionary spending, **so that** I know what actually caused the decline.

Possible classifications:

- Planned bills
- Debt payoff
- Travel
- Emergency
- Family / gifts
- Discretionary spending
- Account shortfall
- Unknown / unreconciled

## US-052 — Detect repeated checking top-offs

**As a user,** I want Mission Control to surface repeated savings-to-checking transfers, **so that** I notice a cash-flow problem before savings is depleted.

---

# Epic 7 — Budget Tracking

## US-060 — See remaining budget by bucket

**As a user,** I want to see what remains in each bucket, **so that** I know where I can still spend.

## US-061 — Distinguish budget from cash

**As a user,** I want Mission Control to distinguish cash available from budget available, **so that** I do not overspend just because checking has money.

Example:

```text
Safe to Spend                    $1,500
Discretionary Budget Available     $400
```

## US-062 — See overspending by category

**As a user,** I want to see which buckets caused me to exceed plan, **so that** I know what behavior actually needs to change.

---

# Epic 8 — Paychecks and Bills

## US-070 — Configure paycheck schedule

**As a user,** I want Mission Control to understand when I get paid, **so that** it can plan obligations between paychecks.

Supported:

- Biweekly
- Semimonthly
- Monthly
- Irregular / manual

## US-071 — Support three-paycheck months

**As a biweekly-paid user,** I want three-paycheck months detected automatically, **so that** extra-paycheck opportunities come from actual dates.

## US-072 — Assign bills to paychecks

**As a user,** I want to know which paycheck funds each bill, **so that** I do not spend money already needed for obligations.

## US-073 — Split large bills across paychecks

**As a user,** I want to reserve portions of large bills across paychecks, **so that** one paycheck is not overwhelmed.

## US-074 — Distinguish autopay from funded

**As a user,** I want Mission Control to recognize that autopay does not mean funded, **so that** I know whether the cash is actually reserved.

## US-075 — Start my pay schedule from setup

**As a user setting up from statements,** I want the take-home pay I enter while reviewing my plan to become my pay schedule, **so that** I don't enter it twice.

- It is saved only if I choose to, after my plan is saved.
- It asks for the same payday details as Paychecks.

## US-076 — Start my bills from my statements

**As a user setting up from statements,** I want the recurring charges Mission Control finds to be offered as bills, **so that** I don't type in rent and utilities by hand.

- Each one is off until I tick it; nothing is saved without my approval.
- A charge that varies uses the highest amount seen as its estimate, and shows the range.
- The day it was charged is labeled as a guess at the due date, and I can change it.

---

# Epic 9 — Safe to Spend

## US-080 — Calculate Safe to Spend

**As a user,** I want to know how much I can safely spend before my next paycheck, **so that** I do not use money needed for obligations.

Exclude:

- Protected emergency savings
- Required checking buffer
- Bills due before next paycheck
- Minimum debt payments
- Committed extra debt payments
- Committed savings
- Committed goal contributions
- Pending authorizations
- Unreceived reimbursements
- Uncleared income
- Known near-term obligations

Available credit is never included.

## US-081 — Explain Safe to Spend

**As a user,** I want to see exactly how Safe to Spend was calculated, **so that** I can trust the number.

---

# Epic 10 — Reimbursements

## US-090 — Track expected reimbursements

**As a user,** I want to record money someone owes me, **so that** Mission Control tracks it without pretending I already have the cash.

## US-091 — Exclude reimbursements until received

**As a user,** I want expected reimbursements excluded from Safe to Spend until received, **so that** I do not spend based on a promise.

## US-092 — Handle partial reimbursement

**As a user,** I want partial reimbursements tracked, **so that** I know my actual out-of-pocket cost and what is still owed.

---

# Epic 11 — Debt Command Center

## US-100 — See all debts in one place

**As a user,** I want balances, APRs, minimums, and promotional terms together, **so that** I can prioritize payoff intelligently.

## US-101 — Track promotional balances

**As a user,** I want promotional and deferred-interest balances tracked separately, **so that** I pay them before expiration.

## US-102 — Recommend the next debt target

**As a user,** I want Mission Control to recommend where extra debt money should go, **so that** I can reduce interest and eliminate balances efficiently.

## US-103 — Track new revolving purchases

**As a user,** I want to see whether I am adding new card balances while paying debt down, **so that** progress reflects actual behavior.

---

# Epic 12 — Reconciliation / Month Close

## US-110 — Reconcile projected vs actual

**As a user,** I want to compare what I expected with what happened, **so that** I can understand variance.

Compare:

- Expected vs actual paycheck
- Estimated vs actual bill
- Planned vs actual allocation
- Planned vs actual savings
- Planned vs actual debt payoff
- Projected vs actual month-end cash

## US-111 — Identify unexplained money

**As a user,** I want unexplained cash-flow variance flagged, **so that** missing transactions or bad classifications do not distort my finances.

## US-112 — Answer “Where did my money go?”

**As a user,** I want a monthly cash-flow explanation in plain language, **so that** I understand why balances changed.

Internal transfers are excluded.

---

# Epic 13 — Can I Buy This?

## US-120 — Evaluate a proposed purchase

**As a user,** I want to enter a purchase I am considering, **so that** Mission Control can show whether it is financially safe.

Inputs:

- Purchase amount
- Category / bucket
- Cash or financing
- Optional purchase date

## US-121 — Show purchase consequences

**As a user,** I want to see what changes if I buy something, **so that** I understand the tradeoff.

Example:

```text
Purchase: $700 laptop

Safe to Spend now                 $1,250
Safe to Spend after                 $550

Fun budget remaining                $400
Goal impact                     +5 days
Emergency fund impact                None

Recommendation:
Safe with adjustment
```

## US-122 — Give a recommendation

**As a user,** I want a clear recommendation, **so that** I can quickly understand the risk.

Recommendation states:

- Safe now
- Safe with adjustment
- Wait
- High risk

---

# Epic 14 — Goal-Safe Spend

## US-130 — Calculate Goal-Safe Spend

**As a user,** I want to know how much I can spend without materially delaying my goals, **so that** I can distinguish technically affordable from goal-compatible.

Goal-Safe Spend is separate from Safe to Spend.

---

# Epic 15 — Decision Dashboard

## US-140 — See the most important decisions first

**As a user,** I want the dashboard to prioritize what I can safely do and what needs attention, **so that** I do not have to interpret dozens of charts.

Priority:

1. Safe to Spend
2. Next paycheck / horizon
3. Budget Available
4. Goal status
5. Upcoming obligations
6. Debt progress
7. Savings drawdown
8. Reconciliation warnings

## US-141 — See upcoming financial risks

**As a user,** I want upcoming problems highlighted, **so that** I can act before they become overdrafts, missed bills, or deferred-interest charges.

Examples:

- Bills account underfunded
- Promo balance expiring soon
- Savings drawdown unusually high
- Bucket over plan
- Checking buffer below minimum
- Upcoming obligations exceed cash

---

# Epic 16 — Explainability and Auditability

## US-150 — Understand every recommendation

**As a user,** I want Mission Control to explain the numbers behind recommendations, **so that** I can trust the product.

## US-151 — Correct classifications

**As a user,** I want to correct a transaction, transfer match, or bucket assignment, **so that** the system can recover from imperfect automation.

## US-152 — Preserve raw transaction history

**As a user,** I want imported bank data preserved after normalization, **so that** classifications remain auditable.

---

# Epic 17 — Progress Feedback

## US-160 — Celebrate real financial milestones

**As a user,** I want meaningful progress moments acknowledged, **so that** improvement feels visible and motivating.

Examples:

- Debt paid off
- Emergency fund milestone reached
- Promotional balance cleared
- Savings goal funded
- Month completed without new revolving debt

Mission Control should not use arbitrary XP, points, or meaningless badges.

---

# Suggested Delivery Order

## Sprint 1A — Financial Setup

- US-001
- US-002
- US-003
- US-004
- US-010
- US-011
- US-012

## Sprint 1B — Bucket + Goal Management

- Persisted bucket editing
- Persisted goal editing
- Bucket overview
- Goal overview

## Sprint 2 — Accounts

- US-020
- US-021
- US-022

## Sprint 3 — Transactions, Transfers, and Statement-first Onboarding

- US-030 through US-044
- US-005 through US-009 (design: `statement-onboarding.md`)

This sprint is critical because all downstream calculations depend on distinguishing actual spending from internal money movement.

## Sprint 4 — Paychecks and Bills

- US-070 through US-074
- US-075 and US-076 (proposed 2026-10-20, after review)

## Sprint 5 — Safe to Spend

- US-060
- US-061
- US-080
- US-081

## Sprint 6 — Reconciliation

- US-050 through US-052
- US-110 through US-112

## Later

- Debt Command Center
- Can I Buy This?
- Goal-Safe Spend
- Full dashboard
- Advanced recommendations

---

# Core Product Rules

1. Money movement is not automatically spending.
2. Internal transfers must not inflate income or expenses.
3. Final use matters more than the staging transfer.
4. Savings withdrawals should be traceable to final purpose where possible.
5. Cash in checking is not automatically Safe to Spend.
6. Budget Available and Safe to Spend are different concepts.
7. Expected reimbursements are not cash until received.
8. Available credit is never cash.
9. Debt payments must not be counted as lifestyle spending.
10. A credit-card purchase is spending; the later payment is not a second expense.
11. Projected and actual values remain distinct.
12. Unexplained variance is a data-quality issue.
13. Recommendations must be explainable.
14. Financial clarity takes priority over the Mission Control theme.
15. Real financial progress is the game; arbitrary gamification is not.
