Sprint Domain/backend UI built alongside it
1 Buckets + goals Bucket manager + Goals overview
2 Accounts + balances Accounts setup
3 Transaction import/categorization Import review + bucket assignment
4 Paychecks + bills Paycheck planner
5 Safe-to-spend engine Mission Control dashboard
6 Reconciliation Month close / variance screen
7 Debt engine Debt Command Center
8 Scenario engine “Can I afford this?”

Notes:

- `debt_rate_history` schema (table + write-on-APR-change) lands in Sprint 1 with bucket-funded goals, since APR history can't be reconstructed retroactively. The amortization/payoff-forecast engine that reads it stays in Sprint 7.
