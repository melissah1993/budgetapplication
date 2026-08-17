# Mission Control — Financial Domain Model

## Domain objective

The financial domain exists to model one central question:

> What can the user safely do with their money while preserving obligations and progressing toward goals?

The domain is not a general ledger and is not intended to replace accounting software.

## Financial states

Every dollar should conceptually belong to one of these states:

1. Available
2. Committed
3. Reserved
4. Spent
5. Saved
6. Invested
7. Owed
8. Expected
9. Pending
10. Reimbursable

The same dollar must not occupy multiple spendable states.

## Cash classifications

### Spendable cash

Cash in active checking or spending accounts that may be used after commitments are deducted.

### Committed cash

Cash assigned to a known obligation, including:

- upcoming bills,
- minimum debt payments,
- extra debt payments,
- savings transfers,
- goal contributions,
- and planned essential purchases.

Committed cash may still be visible in a bank balance but is not available.

### Emergency cash

Cash held in accounts designated for emergencies.

Emergency cash is excluded from safe to spend unless the user explicitly models a withdrawal.

### Buffer cash

A required checking cushion for timing differences, pending charges, or user comfort.

### Pending cash

Deposits or reimbursements not yet settled.

Pending cash is not available.

## Income

Income types:

- paycheck,
- bonus,
- equity compensation,
- reimbursement,
- refund,
- interest,
- gift,
- asset sale,
- and other.

Rules:

1. Reimbursements and refunds are not earned income.
2. Asset sales must separately track proceeds and gain/loss when known.
3. Expected income is not available until received.
4. Gross and net income must be distinct.
5. Paycheck planning uses net income.

## Expense classifications

### Essential

Necessary to maintain housing, transportation, insurance, food, health, work, legal compliance, and required debt payments.

### Discretionary

Lifestyle choices that can be reduced or delayed.

### Financial goal

A use of cash intended to improve financial position.

Examples:

- extra debt payoff,
- emergency savings,
- retirement contributions,
- and sinking funds.

Financial goals must not be mixed into lifestyle spending.

### Transfer

Movement between accounts owned by the same user.

Transfers do not affect income or spending.

## Account model

### Asset accounts

- checking,
- savings,
- high-yield savings,
- investment,
- retirement,
- cash,
- and other assets.

### Liability accounts

- credit cards,
- personal loans,
- tax debt,
- auto loans,
- student loans,
- mortgage,
- home-improvement financing,
- and other liabilities.

## Debt model

Each debt should include:

- balance,
- current APR,
- APR history,
- minimum payment,
- due date,
- payment status,
- credit limit when applicable,
- promotion terms,
- payoff strategy,
- and target date.

### Debt priority

Debt prioritization should consider:

1. Promotion expiration risk
2. APR
3. Balance
4. Minimum payment released
5. Legal or compliance risk
6. User motivation
7. Liquidity constraints
8. Prepayment penalties
9. Tax treatment
10. Credit-utilization impact

Supported strategies:

- avalanche,
- snowball,
- hybrid,
- promotion-first,
- cash-flow-first,
- user-defined.

Every recommendation must show the strategy and reason.

## Credit-card behavior metrics

The product should track:

- new credit-card purchases this month,
- total credit-card payments,
- interest charged,
- net revolving debt change,
- number of paid-off accounts reused,
- utilization,
- and consecutive months with zero new purchases.

The strongest behavioral milestone is not “large payments.” It is:

> Revolving balances decline without new purchases.

## Paycheck model

A paycheck includes:

- expected date,
- actual date,
- expected net amount,
- actual net amount,
- employer,
- status,
- and allocations.

### Allocation types

- bill,
- minimum debt payment,
- extra debt payment,
- savings,
- goal,
- spending,
- and buffer.

### Funding status

- planned,
- reserved,
- transferred,
- paid,
- reconciled.

### Three-paycheck month

A three-paycheck month is determined by actual biweekly dates.

The third paycheck is not automatically “extra.” The system should identify:

- bills assigned to the period,
- annual or irregular obligations,
- debt opportunities,
- savings needs,
- and discretionary allowance.

## Budget model

Budgets may be monthly or paycheck-based.

For this product, paycheck-based budgeting is primary, with monthly reporting layered above it.

Each category includes:

- planned amount,
- actual amount,
- remaining amount,
- rollover rule,
- hard or soft cap,
- and essential/discretionary classification.

### Guilt-free spending

A discretionary budget is valid when:

- bills are funded,
- minimum debt payments are funded,
- required savings is funded,
- debt-plan commitments are funded,
- and spending does not require credit.

The system should explicitly tell the user when discretionary spending is within plan.

## Reimbursements

A reimbursement object links:

- original transaction,
- expected amount,
- payer,
- expected date,
- received amount,
- received date,
- and status.

Statuses:

- expected,
- partially received,
- received,
- overdue,
- waived,
- disputed.

Reimbursements do not increase safe to spend until received.

## Savings model

### Emergency fund

Inputs:

- current balance,
- essential monthly expenses,
- target months,
- minimum floor,
- and replenishment rule.

Outputs:

- months funded,
- gap to target,
- and whether a planned withdrawal breaches the floor.

### Sinking fund

Used for predictable irregular expenses such as:

- car insurance,
- tires,
- annual subscriptions,
- travel,
- weddings,
- home maintenance,
- and property-related costs.

A predictable expense should not be treated as an emergency when it can be funded over time.

### Goal funding

A goal's recurring funding may come from a linked budget bucket (`budget_buckets.funded_goal_id`) or from manual/ad hoc contributions.

Rules:

1. A bucket funds at most one goal; a goal may be funded by one or more buckets.
2. Bucket purpose must match goal type: savings-purpose buckets fund savings, sinking-fund, and future-purchase goals; debt-purpose buckets fund debt-payoff and promo-payoff goals.
3. The recurring contribution rate for a linked goal is the bucket's realized allocation, not a value re-entered on the goal.
4. Goal trajectory output shows projected completion relative to the target date given the current funding rate — it never silently changes the bucket allocation when a target changes.
5. Trajectory categories: ahead, on track, behind, at risk, insufficient data.

### Debt-payoff goal forecasts

Debt-payoff and promo-payoff goals project a payoff date and total interest using the linked debt's balance, current APR, APR history, and funding rate. This calculation must reuse the debt domain's amortization logic (`src/domain/debt/`) rather than a separate implementation, so debt projections stay consistent between the debt module and goal forecasts.

## Scenario model

A scenario is a proposed future change.

Types:

- purchase,
- debt payment,
- income change,
- recurring expense,
- savings change,
- asset sale,
- reimbursement,
- promotion,
- and emergency withdrawal.

### Scenario result

Must include:

- current baseline,
- projected cash balance,
- projected safe to spend,
- affected obligations,
- affected goals,
- debt payoff date delta,
- interest delta,
- emergency-fund delta,
- and risk level.

### Recommendation categories

- Safe now
- Safe within budget
- Safe with adjustment
- Wait
- High risk
- Insufficient data

The user retains final authority.

## Monthly close

At month end, Mission Control should reconcile:

- income received,
- essential spending,
- discretionary spending,
- debt payments,
- new debt,
- savings contributions,
- savings withdrawals,
- reimbursements,
- transfers,
- and ending cash.

Required outputs:

- net cash flow,
- net revolving debt change,
- savings change,
- category variance,
- largest outliers,
- and unexplained variance.

An unexplained variance should be treated as a data-quality issue.

## Net worth

Net worth equals assets minus liabilities.

Rules:

1. Available credit is not an asset.
2. Retirement accounts are assets but not liquid cash.
3. Home equity may be included if the user supplies a defensible property value and mortgage balance.
4. Personal property should be excluded by default.
5. Luxury goods should not be valued as investments unless explicitly tracked.
6. Net worth should not replace safe-to-spend calculations.

## Decision hierarchy

When evaluating a proposed expense:

1. Are required bills funded?
2. Are minimum debt payments funded?
3. Is the promotional-debt deadline protected?
4. Does safe to spend remain nonnegative?
5. Does emergency savings remain above floor?
6. Does the expense require new revolving debt?
7. Does it materially delay the debt plan?
8. Is it within the relevant discretionary category?
9. Is it recurring or one-time?
10. Is the user knowingly accepting the tradeoff?

A one-time expense and a recurring expense must be treated differently. A recurring expense creates a permanent reduction in future cash flow.

## Explainability

Every financial output should be explainable in plain language.

Example:

```text
You can safely spend $1,100 before your next paycheck.

Starting spendable cash: $4,500
Mortgage and car payments reserved: -$3,000
Pending charges: -$150
Required checking buffer: -$250
Safe to spend: $1,100
```

Recommendations should not rely on hidden calculations.
