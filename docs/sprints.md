# Sprints and beta phases

The beta is delivered in phases. Each phase ships its domain logic and its UI
together. Status and detail: [mission-control-mvp-sprint-tracker.md](mission-control-mvp-sprint-tracker.md).

| Phase | Covers sprint | Domain / backend                                                                                  | UI built alongside it                               |
| ----- | ------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 0     | —             | —                                                                                                 | Design System v2                                    |
| 1     | 1             | Buckets + goals                                                                                   | Bucket manager, Goals overview                      |
| 2     | 2, 3          | Accounts, ingestion pipeline (import, dedup, transfer matching, categorization), plan suggestions | Accounts, statement-first onboarding, Import review |
| 3     | 4             | Paychecks + bills                                                                                 | Paycheck planner, Bills manager                     |
| 4     | 5             | Safe-to-spend engine                                                                              | Dashboard                                           |
| 5     | part of 7     | Debt balances, rates, payoff estimates                                                            | Basic debt tracking                                 |
| 6     | —             | Subscriptions, export, deletion                                                                   | Billing, account management                         |

Post-beta: reconciliation reporting (sprint 6), debt strategy comparison (rest
of sprint 7), and the scenario engine (sprint 8).
