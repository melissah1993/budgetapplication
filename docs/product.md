# Mission Control — Product Definition

## Product category

Personal financial decision engine.

## Primary user

A high-income professional with complex cash flow who wants to:

- eliminate high-interest debt,
- preserve emergency savings,
- keep realistic lifestyle spending,
- plan by paycheck,
- avoid new revolving debt,
- and build toward investing, real estate, or financial independence.

The initial product is single-user and privacy-first.

## Jobs to be done

### Safe to spend

When I receive a paycheck, I want to know how much is truly available after bills, debt, savings, and near-term obligations, so I do not accidentally spend committed money.

### Paycheck planning

When I am paid biweekly, I want each obligation assigned to a paycheck, so I know exactly what every check must fund.

### Purchase decision

When I am considering a purchase, I want to see its effect on cash, debt payoff, savings goals, and future obligations, so I can decide without guessing.

### Debt payoff

When I have multiple debts, I want to know the recommended target and why, so I can reduce interest and simplify my finances.

### Spending awareness

When I review a month, I want transfers, debt payments, reimbursements, and purchases classified correctly, so I can understand what actually happened.

### Behavior protection

When I pay off a card, I want the system to help me prevent reuse, so debt reduction is permanent.

## MVP scope

The MVP should include:

1. User authentication
2. Financial accounts
3. Manual transaction entry
4. Generic CSV import with preview
5. Transaction categorization
6. Internal-transfer handling
7. Reimbursement tracking
8. Recurring bills
9. Paycheck schedules
10. Paycheck allocations
11. Safe-to-spend calculation
12. Debt balances and APRs
13. Promotional financing deadlines
14. Monthly budgets
15. Savings goals
16. Dashboard
17. Scenario simulator
18. Monthly summary
19. No-new-credit-card-spending metric
20. Net revolving debt change

### Beta scope

The paid beta narrows and reorders the list above. The phase sequence and the status of each item are in [mission-control-mvp-sprint-tracker.md](mission-control-mvp-sprint-tracker.md); acceptance criteria are in [beta-release-criteria.md](beta-release-criteria.md).

Moved to post-beta: the scenario simulator (17), advanced reconciliation reporting within the monthly summary (18), and debt strategy comparison. Debt tracking in the beta covers balances, effective-dated APRs, minimum payments, and interest-aware payoff estimates.

## Explicitly out of scope for MVP

- Live Plaid or direct bank integrations (a Plaid Sandbox proof of concept may follow the foundation; see `privacy-architecture.md`)
- tax filing or tax advice
- investment execution
- bill payment execution
- credit-score guarantees
- automatic lending recommendations
- production AI recommendations
- shared household accounts
- native mobile applications
- full accounting features
- cryptocurrency tracking
- business finances
- automatic transaction scraping
- monetization beyond the beta's single $2/month founding-member subscription

## Key product surfaces

### Dashboard

Must show:

- cash across active spending accounts,
- committed upcoming bills,
- safe to spend,
- next paycheck,
- current debt target,
- debt paid this month,
- new credit-card purchases this month,
- emergency-fund balance and floor,
- monthly fun budget remaining,
- promotional balances expiring soon,
- and unusual spending.

### Paycheck planner

Must support:

- biweekly schedules,
- twice-monthly schedules,
- three-paycheck months,
- assigning bills to a specific paycheck,
- splitting expenses across paychecks,
- savings allocation,
- debt minimums,
- extra debt payments,
- and spending allowance.

### Debt command center

Must show:

- creditor,
- current balance,
- APR,
- minimum payment,
- due date,
- promotional balance,
- promo expiration,
- accrued-interest risk,
- recommended order,
- payoff date,
- interest estimate,
- and monthly progress.

### Transaction review

Must allow:

- category assignment,
- merchant normalization,
- account transfer matching,
- credit-card purchase versus payment distinction,
- reimbursement linkage,
- exclusion from spending reports,
- and duplicate resolution.

### Goals

Initial goal types:

- emergency fund,
- credit-card payoff,
- loan payoff,
- future purchase,
- annual expense,
- retirement contribution,
- travel,
- home maintenance,
- and custom.

### Scenario simulator

Inputs may include:

- purchase amount,
- purchase date,
- payment method,
- debt payment amount,
- savings contribution,
- bonus or windfall,
- income change,
- recurring expense,
- and one-time expense.

Outputs must include:

- safe-to-spend after decision,
- emergency-fund impact,
- debt-free-date impact,
- interest-cost impact,
- next-paycheck impact,
- and recommendation with assumptions.

## Product metrics

### User-value metrics

- Percentage of months with zero new revolving debt
- Net revolving debt reduction
- Safe-to-spend accuracy
- Number of bills funded before due date
- Number of promotional balances paid before expiration
- Emergency-fund floor adherence
- Percentage of transactions correctly categorized
- Difference between projected and actual month-end cash
- Goal completion rate
- Frequency of scenario use before discretionary purchases

### Product-quality metrics

- Calculation test coverage
- Import duplicate rate
- Reconciliation error rate
- Number of unexplained cash variances
- Authorization failures
- RLS coverage
- Number of manual corrections required per import

## Product principles

1. Explain every recommendation.
2. Never count uncertain money as available.
3. Separate cash visibility from net worth.
4. Prefer realistic plans over punitive plans.
5. Prevent new debt before optimizing old debt.
6. Treat promotional expiration as a hard constraint.
7. Make obligations visible before discretionary cash.
8. Show tradeoffs, not moral judgments.
9. Support the user’s priorities without hiding mathematical consequences.
10. Accuracy before aesthetics.
