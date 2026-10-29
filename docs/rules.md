# Mission Control — Product and Calculation Rules

## General

1. All money values are stored as integer cents.
2. APRs are stored in basis points.
3. Percentages used in calculations must use decimal-safe arithmetic.
4. Dates are stored in UTC and interpreted using the user’s timezone.
5. Financial calculations must be deterministic, explainable, and unit tested.
6. UI components must not contain authoritative financial logic.
7. Every calculated result must expose its inputs and assumptions.
8. Pending, projected, and confirmed values must be visually distinct.

## Accounts

1. An account belongs to exactly one user.
2. Account types include checking, savings, HYSA, credit card, loan, mortgage, investment, retirement, cash, and other.
3. An emergency-fund account is not spendable by default.
4. Closed accounts remain in history.
5. Account numbers must be masked.
6. Available credit is not an asset.
7. Credit limits are used for utilization, not net-worth calculations.
8. An account's role must fit its type: credit cards, loans, and mortgages are debts; investment and retirement accounts are investments.
9. Emergency savings is an account role. Protected status follows the role and cannot be set separately.
10. Every confirmed balance is dated and kept in history; editing an account without a new balance leaves its last confirmed balance and date unchanged.
11. Balances that are owed are never added to balances that are held.

## Transactions

1. Purchases, payments, transfers, refunds, income, fees, interest, and reimbursements are distinct transaction types.
2. Internal transfers are not income or spending.
3. Credit-card payments are not spending.
4. Credit-card purchases are spending.
5. Refunds reduce the related spending category when a match exists.
6. Cash withdrawals are spending only after categorized or reconciled.
7. Imported transactions remain uncommitted until approved.
8. Duplicate transactions must not affect calculations.
9. Reversed or voided transactions must not affect final reporting.
10. Merchant aliases may normalize to one merchant identity.
11. Every transaction must retain its original imported description.
12. Editing a transaction must create an audit trail.
13. A user can delete an import. Its transactions are removed together, and the deletion is audited with ids and counts only.
14. A user can add a transaction by hand. Spending and money in are one row on one open account. Money moved between two of the user's own accounts (a transfer, a card payment, or a loan payment) is two linked rows, one on each account, saved together. A manual entry is settled, dated no later than today in the user's timezone, and leaves account balances as last confirmed. A mistaken entry is voided, with the other side of a movement, never deleted; the void is audited. Only an imported row's bank facts are fixed (#11); a manual entry's date and amount are corrected by voiding it and adding it again.
15. A statement can be imported as a PDF as well as a CSV. Its text is read in the browser; nothing about the file is sent until the user approves the rows, exactly as for a CSV. A line that starts with a date and ends with one or more amounts is a row. Balance and total lines are not transactions. A line that starts with a date but has no amount on it is not guessed at; the number of such lines is shown so the user can add them by hand. A date printed without a year takes the year of the statement period printed on the document, or the year before if the date falls after the period ends; a document that prints no year at all is refused. The printed statement period is proposed as the import's period. The user matches the columns and confirms the sign as for a CSV. A PDF that is password-protected, has no text (a scan), has more than 60 pages, or is larger than 10 MB is refused with a plain message and is never sent to an OCR or AI service.

## Reimbursements

1. Expected reimbursements are not available cash.
2. A reimbursement becomes available only when received and reconciled.
3. Partial reimbursements must be supported.
4. Outstanding reimbursement equals expected minus received.
5. The original expense remains visible.
6. Net personal cost equals expense minus received reimbursement.
7. Reimbursements must not be treated as earned income.
8. Overdue expected reimbursements should be surfaced but not assumed recoverable.

## Bills

1. Every recurring bill must have amount or amount rule, frequency, due date, account, essential/discretionary classification, and paycheck assignment strategy.
2. A bill may be split across multiple paychecks.
3. Bills due before the next paycheck are reserved when they are paid from checking or cash. A bill paid from a credit card or another debt is reserved too. When an active debt on that account reserves a minimum payment, Safe to Spend reserves the larger of that minimum and the account's bills due before the next paycheck, never both: the card's payment pays for those bills, so adding the two counts the money twice, and taking the smaller would overstate what is safe to spend. A tie reserves the minimum. A bill with no payment account, or one whose account cannot be found, is reserved.
4. Annual and irregular bills must support sinking-fund allocation.
5. Estimated variable bills must use a conservative estimate.
6. Autopay status does not mean funded status.
7. Funded, scheduled, paid, and overdue are distinct states.
8. A bill due on a day the month doesn't have (the 31st in April) falls on that month's last day, never in the following month.
9. A bill is paid from one of the user's own open accounts.
10. Each bill is funded by the last payday on or before its due date, or split across the last two (the earlier takes the larger half when the amount doesn't divide evenly). The user may limit it to one pay schedule. A skipped payday funds nothing, and a payday more than five weeks before the due date doesn't count; a bill with none is shown as uncovered. A bill is funded once every paycheck covering it has been received; until then it is planned.
11. Each paycheck shows the bills it covers and what's left after them. Bills may exceed a paycheck: the excess is shown, never hidden or scaled away.

## Paychecks

1. Paycheck schedules may be biweekly, semimonthly, monthly, irregular, or manual.
2. Biweekly schedules naturally produce occasional three-paycheck months.
3. Three-paycheck months must be detected from actual dates, not hard-coded.
4. A paycheck is not fully available until received.
5. Each paycheck may allocate to bills, minimum debt payments, extra debt payments, savings, goals, spending, and buffer. A goal-targeted allocation is a one-off contribution outside the funding bucket's recurring cadence — the recurring commitment for a bucket-funded goal is carried by the bucket-targeted allocation (see Savings and goals).
6. Allocations cannot exceed paycheck net income unless explicitly funded from existing cash.
7. Unallocated paycheck money must remain visible.
8. A planned allocation is not complete until transferred or paid.
9. A payday set for a day the month doesn't have (the 31st in April) falls on that month's last day, never in the following month.
10. Each schedule says where a payday that lands on a weekend is paid: the business day before, the business day after, or the weekend day itself. Bank holidays are not modeled, and projected paydays say so.
11. Upcoming paydays are projected from active schedules on read. A paused schedule projects nothing.
12. A payday is expected until the user marks it received (the day it arrived and the amount that arrived) or skipped. Only a payday the schedule projects can be marked, from five weeks back to one week ahead, and a mark can be undone.

## Safe to spend

Safe to spend must exclude:

- bills due before the next paycheck,
- minimum debt payments due before the next paycheck,
- planned extra debt payments already committed,
- savings allocations already committed,
- emergency-fund balances,
- expected reimbursements not yet received,
- uncleared deposits,
- pending transactions,
- known annual obligations due before funding is available,
- and required account minimums.

Baseline formula:

```text
safe_to_spend =
  spendable_cash
  + confirmed_income_before_next_paycheck
  - committed_bills
  - committed_minimum_debt_payments
  - committed_extra_debt_payments
  - committed_savings
  - committed_goal_contributions
  - required_cash_buffer
  - pending_authorizations
```

Rules:

1. Safe to spend may never include available credit.
2. Safe to spend may be negative.
3. A negative value must show the shortfall and affected obligation.
4. The user must be able to inspect every included item.
5. Conservative assumptions are preferred when values are uncertain.
6. Emergency savings may only be included if the user explicitly models an emergency withdrawal.
7. Safe to spend should be calculated to the next paycheck and optionally to month end.
8. Safe to spend is shown as an amount only when its inputs exist: at least one spendable account (non-emergency checking or cash), an upcoming paycheck date to bound the horizon, and at least one active recurring bill. Until then the product shows an explicit unavailable state that names what is missing. It never shows an amount computed from incomplete data — the formula returns a plausible-looking number from an empty ledger, and that number would overstate what is available. Shipping decision (2026-10-23): a user with no active recurring bill still sees that unavailable state. There is no separate confirmation that the absence of bills is real.
9. Confirmed income is pay marked received after the spendable balances were last confirmed and on or before today, at the amount that arrived. Pay received on or before the day the balances were confirmed may already be in them and is not added. Expected and skipped pay are never added. Until paychecks name the account they land in, the latest confirmation of any spendable account is the cut-off.
10. The horizon starts on today in the user's timezone and ends on the next paycheck that has not been marked received or skipped.
11. A spendable balance confirmed more than 7 days before today, or never confirmed, is stale. The projection still uses that balance and says the amount is based on stale data. A balance confirmed exactly 7 days ago is still fresh. Emergency savings and other non-spendable accounts are not checked.
12. The required cash buffer is an amount the user sets, including zero, and it is reserved from Safe to Spend. It is also how a user reserves for a hold the ledger does not have.
13. Pending authorizations are unsettled ledger rows that take cash out of a spendable account: purchases, fees, cash withdrawals, and transfers out. The confirmed balance is the posted balance, so these rows are not in it yet. Unsettled deposits, refunds, and reimbursements are not added. A purchase on a credit card is not one of these rows: it does not leave checking, and the card's payment is reserved as a bill. A pending card or debt payment is not one either, so that payment is not reserved twice. A statement row marked pending is not saved to the ledger, because its amount can still change; it does not reduce Safe to Spend until a source commits it as pending.

## Budgets

1. Minimum debt payments count as required obligations.
2. Extra debt payments are financial goals, not essentials.
3. A fun budget is valid and should be explicit.
4. Unused discretionary budget may roll over, move to debt, move to savings, or expire based on user preference.
5. Overspending must not automatically pull from savings.
6. Category overages should show corrective options rather than shame.
7. Family gifts should be separable from personal entertainment.
8. Groceries and restaurants must remain separate categories.
9. Debt payments must never inflate spending totals.

## Budget suggestions

Statement-first onboarding (`statement-onboarding.md`).

1. A suggestion is a projection from observed history. It shows the months it used, its rule, and its confidence, and is never described as safe, affordable, or recommended spending.
2. Observed and suggested amounts are shown separately.
3. Observed spending excludes transfers between the user's accounts, credit-card payments, and savings contributions and withdrawals. It nets refunds into their category and subtracts reimbursements only once received.
4. Only complete months are averaged, and a month is complete only when every imported account covers all of it. With no complete month, no amount is suggested.
5. Inflows that are not clearly pay, refunds, or transfers are put to the user for review; they are never treated as income by default.
6. A plan whose allocations exceed known income shows the shortfall and needs the user's acknowledgment. Amounts are never changed automatically.
7. Nothing from a suggestion is persisted without explicit approval, and approval saves through the same path as manual setup.

## Debt

1. Debt types include revolving credit, deferred-interest promotional debt, installment loan, tax debt, auto loan, student loan, mortgage, PACE assessment, and other.
2. Minimum payments and extra payments are distinct.
3. APR changes must retain history.
4. Recommendations must use current APR, balance, promo terms, and cash-flow impact.
5. The system must support avalanche, snowball, hybrid, promo-deadline-first, cash-flow-first, and user-defined ordering.
6. Deferred-interest expiration may override APR ordering.
7. A debt with nearly identical APR but much smaller balance may be recommended earlier in hybrid mode.
8. Tax debt may be prioritized for cash-flow relief or compliance, but reasoning must be shown.
9. No debt should be marked paid until the confirmed balance is zero.
10. Closed paid cards must remain in history.
11. Paying off a card must not imply closing it.
12. New purchases after payoff must be tracked as regression.
13. “Payments made” is not equivalent to “debt reduced.”
14. When a debt-purpose bucket funds more than one debt-payoff goal, the debt optimizer — not a stored bucket-goal split — determines how the bucket's pooled recurring amount is allocated across those debts (see Savings and goals #13).
15. A payoff estimate charges interest before any of the payment reduces the balance. Monthly interest is the balance times the APR divided by 12, rounded to the nearest cent, and half a cent rounds up. The estimate uses the rate in force on the as-of date and assumes that rate, the payment, and a balance with no new charges all stay the same. A payment that does not exceed that month's interest does not pay the debt off, and the estimate does not invent a date. This is a projection for one debt. A linked debt-payoff goal uses it with the funding bucket's monthly amount (Savings and goals #14).

## Promotional financing

1. Each promotional balance must track original amount, remaining amount, start date, expiration date, deferred-interest flag, estimated retroactive interest, and payment allocation rules.
2. Deferred-interest promotions are treated as hard deadlines.
3. The system should warn at 90, 60, 30, 14, and 7 days.
4. A payment plan must verify full payoff before expiration.
5. If payment allocation is ambiguous, the product must warn the user to confirm issuer allocation.
6. Promo balances must be distinct from the card’s non-promo balance.

## Savings and goals

1. Emergency savings and goal savings are separate.
2. Emergency savings must have current balance, target, floor, and months of essential expenses.
3. Savings targets should use essential monthly expenses, not gross income.
4. Withdrawals must state purpose, category, and replenishment plan.
5. A future purchase is not funded until the goal balance is sufficient.
6. Goals may have priority and deadline.
7. Retirement balances are not emergency cash.
8. Home equity is not spendable cash.
9. Credit availability is not savings.
10. A goal may be funded by at most one compatible bucket. Savings-purpose goals link to `savings`- or `goal`-type buckets; debt-payoff goals link to `debt`-type buckets. Essential and discretionary buckets never fund a goal.
11. A bucket's recurring allocation, not a separate recurring paycheck allocation to the goal, is the source of a linked goal's recurring committed contribution. Do not fund the same cadence twice.
12. Changing a bucket's allocation recalculates the forecast of any goal it funds. Changing a goal's target does not change the bucket's allocation — show whether the current allocation is on or off trajectory instead.
13. One bucket funding multiple debt-payoff goals (e.g. a single "Debt Payoff" bucket split across several cards) is resolved by the debt optimizer, not by a bucket-goal link. The bucket exposes one pooled recurring amount; the optimizer allocates it across debts per the active strategy.
14. A debt-payoff goal with one linked debt reads that debt's balance and the rate in force. Its funding bucket's monthly amount is the payment in the payoff estimate (Debt #15). Do not copy the balance, APR, or minimum onto the goal. When one bucket would fund more than one debt-payoff goal, the debt optimizer allocates the pooled amount (see #13); until that allocation is shown, each goal still has at most one funding bucket.
15. Non-debt goal trajectory may use a simple linear projection from the funding bucket's recurring committed amount. It is a derived projection, never stored as authoritative, and must be labeled as such.

## Scenario simulation

1. Scenarios never alter production data unless explicitly committed.
2. Each scenario must show baseline, changed inputs, projected result, and assumptions.
3. Purchase scenarios must show immediate cash impact, debt impact, savings impact, safe-to-spend impact, payoff-date impact, and alternative timing.
4. A scenario must distinguish cash purchase, financed purchase, and credit-card purchase.
5. A recommendation should be one of safe now, safe with adjustment, wait, high risk, or insufficient data.
6. Recommendations must include uncertainty.
7. A projection is not a guarantee.

## Security and privacy

1. No real financial data in source control.
2. No real account numbers in fixtures.
3. No secrets in prompts or logs.
4. Service-role credentials never reach the browser.
5. Row-level security must protect every user-owned table.
6. Server authorization is required in addition to RLS.
7. Imported descriptions, balances, and account identifiers must not appear in production logs.
8. Exports must be user-initiated. The download is a zip created for that request and not stored. It contains JSON of every user-owned table and one CSV per table. Amounts are integer cents. A CSV cell that starts with `=`, `+`, `-`, `@`, a tab, or a carriage return is prefixed with a single quote so a spreadsheet does not treat it as a formula. An export that would exceed 100,000 rows in one table fails instead of sending a partial file.
9. Destructive actions require confirmation.
10. Data deletion must be auditable. Account deletion leaves one record — a hash of the user id, the time, and a reason code — and no other row for that user.
11. Bank credentials are never collected or stored. Bank access goes through a provider's own flow (Plaid Link).
12. No full account or routing number is stored; the last four digits at most.
13. Original statement files are never retained. Only normalized records are kept, and the staged rows from an import are purged after commit or abandonment.
14. Statement parsing happens in the browser where feasible. Server-side processing is in memory or ephemeral storage with guaranteed cleanup.
15. Provider access tokens are encrypted with a key held outside the database, stored server-side apart from user-readable tables, and never returned to a client, logged, or sent to analytics.
16. Financial data is never sent to a third-party AI service.
17. Logs, telemetry, and error reports carry opaque ids, event names, and counts only. An unhandled error is reported as a route label, an error name, and sometimes a digest. The route label is one of the app's own routes, or `other`. The message, the stack, and the page contents are not included. The browser can send a report only from a signed-in session.
18. Connecting a bank or importing data requires a plain-language consent that says what is kept and for how long.
19. Users can disconnect a bank (revoking the provider token), export their data, and delete their account.
20. Every response sends a content security policy whose script nonce changes per request, `frame-ancestors 'none'`, and `Referrer-Policy: no-referrer`. Styles allow inline rules because Primer injects them. Workers load only from the app's own origin; the PDF reader (Transactions #15) runs in one. Responses also send `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, a `Permissions-Policy` that turns off the camera, microphone, location, payment, and USB, and `Cross-Origin-Opener-Policy: same-origin`.
21. A signed-in user can make 60 changes and send 10 error reports a minute. The count is kept in the database, so every server instance shares it. A change over the limit saves nothing and returns "Too many changes. Wait a minute and try again." If the count cannot be read, the change goes ahead. Downloading the export counts as one change.
22. Session cookies are http-only and `SameSite=Lax`, and Secure wherever the site is served over HTTPS. No browser code reads the session.
23. A password has at least 8 characters, checked by the server and by the Auth settings. Every array in a request is refused by its length before any entry is checked.
24. CI fails on a critical advisory in a production dependency.

Design and retention schedule: `privacy-architecture.md`.
