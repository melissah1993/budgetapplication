# Mission Control — Beta Release Criteria

Measurable acceptance criteria for the $2/month paid beta. A phase is
**Complete** only when every criterion below is met and demonstrated by the
named evidence. Status per item lives in
[mission-control-mvp-sprint-tracker.md](mission-control-mvp-sprint-tracker.md).

`rules.md` and `financial-domain.md` remain authoritative for financial
behavior. Nothing here overrides them.

## How to read a criterion

Each criterion is written so that it can be checked by a person or a test
without interpretation. "Evidence" names what proves it: a unit test, a
database integration test, a Playwright flow, or a manual check with a
recorded result. A criterion without evidence is not met.

## Gates that apply to every phase

1. `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm format:check`, and
   `pnpm build` pass.
2. Migrations apply to an empty database (`supabase db reset`), and the CI
   `migrations` job passes.
3. Every new user-owned table has all four RLS policies, and every
   cross-table link is tenant-safe (composite foreign key or equivalent).
4. Money is integer cents end to end; APR is integer basis points. No
   floating-point arithmetic on money.
5. Every number shown as a projection is labeled as one and exposes its
   assumptions.
6. No number is shown when the inputs behind it are missing; the product
   states what is missing instead.
7. Fixtures, tests, logs, and screenshots contain synthetic data only.
8. Documentation in `docs/` matches what was built.

---

## Phase 0 — Design System v2

| #   | Criterion                                                                                         | Evidence                          |
| --- | ------------------------------------------------------------------------------------------------- | --------------------------------- |
| 0.1 | Every implemented screen renders correctly in light and dark themes.                              | Manual check, both themes         |
| 0.2 | The theme choice persists across reloads and sign-out.                                            | Playwright                        |
| 0.3 | Every implemented screen is usable at 375px, 768px, and desktop widths with no horizontal scroll. | Manual check or Playwright        |
| 0.4 | All interactive controls are keyboard reachable with a visible focus state.                       | Manual check                      |
| 0.5 | No status is conveyed by color alone.                                                             | Review of `StatusBadge` usage     |
| 0.6 | Text contrast meets WCAG AA in both themes.                                                       | Automated contrast check          |
| 0.7 | Money is entered through one shared currency input and displayed through one shared formatter.    | Code review; no ad-hoc formatting |
| 0.8 | No themed chrome copy ("Flight Deck", "All systems go", and similar) appears in the product.      | Repository search                 |

---

## Phase 1 — Financial Plan

| #    | Criterion                                                                                                                                            | Evidence                    |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| 1.1  | Setup saves buckets, monthly targets, goals, and funding links in one transaction. A forced failure leaves zero new rows and the user not onboarded. | DB integration test         |
| 1.2  | Submitting setup twice (double click, two tabs) produces exactly one plan and no duplicate goals.                                                    | DB integration test         |
| 1.3  | Every invalid setup payload is rejected with a field-level message and writes nothing. No value is coerced.                                          | Unit test                   |
| 1.4  | On the first day of a new month, the plan is present with the same amounts, with no user action.                                                     | DB integration test         |
| 1.5  | A deliberate monthly override — including an explicit $0 — is preserved, and changing the recurring amount does not rewrite earlier months.          | DB integration test         |
| 1.6  | "Which month is it" is decided in the user's timezone, consistently in setup and on every read.                                                      | Unit test                   |
| 1.7  | A user can create, rename, retarget, retype, and archive a bucket after setup. There is no delete.                                                   | Playwright                  |
| 1.8  | A user can create, edit, pause, and archive a goal, and relink its funding bucket without ever leaving it unfunded by accident.                      | Playwright                  |
| 1.9  | An incompatible or doubly-claimed funding link is rejected server-side even when the request bypasses the UI.                                        | Service test                |
| 1.10 | Editing a bucket's monthly amount changes the linked goal's forecast on the next read. Editing a goal's target never changes the bucket.             | Playwright and service test |
| 1.11 | Archiving a funding bucket warns first, clears the link, leaves the goal active, and the goal reads "No funding source".                             | Playwright                  |
| 1.12 | A savings goal with a target date shows the monthly amount required to reach it, with its assumptions.                                               | Unit test                   |
| 1.13 | A debt goal never shows a payoff date or forecast. It shows its starting balance and a stated reason.                                                | Unit test                   |
| 1.14 | The dashboard shows planned amounts as planned. The word "remaining" appears only once the period has recorded spending.                             | Unit test (rendered markup) |
| 1.15 | The dashboard shows no Safe to Spend amount unless a spendable account, an upcoming paycheck, and a recurring bill exist.                            | Unit test                   |
| 1.16 | Setup, Budgets, Goals, and Dashboard read and write the same rows. Editing in one place is reflected in the others; nothing is duplicated.           | Playwright                  |
| 1.17 | One user can never read or link to another user's buckets, goals, periods, or targets.                                                               | DB integration test         |

Playwright evidence for 1.7, 1.8, 1.10, 1.11, and 1.16 is in
`e2e/financial-plan.spec.ts`. The tests for 1.7, 1.8, and the dashboard half
of 1.16 were added on 2026-10-18 and pass locally against local Supabase; they
count as met once CI's `e2e` job passes them.

---

## Phase 2 — Accounts + Transactions

| #    | Criterion                                                                                                                                                                     | Evidence                           |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| 2.1  | A user can add, edit, and close an account. Closed accounts remain in history. Account identifiers are masked everywhere.                                                     | Playwright                         |
| 2.2  | Each account has a role, and a protected balance is never counted as spendable.                                                                                               | Unit test                          |
| 2.3  | Available credit is never shown or counted as cash.                                                                                                                           | Unit test                          |
| 2.4  | A CSV import shows a preview before anything is committed. Nothing reaches the ledger until the user confirms.                                                                | Playwright                         |
| 2.5  | Importing the same file twice adds zero transactions the second time.                                                                                                         | Integration test                   |
| 2.6  | A transfer between two of the user's own accounts appears as neither income nor spending in any total.                                                                        | Unit test                          |
| 2.7  | A credit-card payment is not counted as spending; the underlying purchases are, exactly once.                                                                                 | Unit test                          |
| 2.8  | A savings contribution or withdrawal is classified as money movement, not spending, unless the user says otherwise.                                                           | Unit test                          |
| 2.9  | An ambiguous transaction is flagged for review rather than silently classified.                                                                                               | Integration test                   |
| 2.10 | Recategorizing a transaction keeps its original imported description and writes an audit record.                                                                              | Integration test                   |
| 2.11 | For a synthetic month with known inputs, total spending by bucket equals the hand-calculated total to the cent.                                                               | Unit test                          |
| 2.12 | No transaction description, balance, or account identifier appears in server logs.                                                                                            | Log review                         |
| 2.13 | Importing a CSV sends only normalized rows to the server; the file and its unmapped columns never leave the browser.                                                          | Playwright (network log)           |
| 2.14 | No import data is staged on the server: `import_rows` receives no rows, and the file name is not stored.                                                                      | Integration test                   |
| 2.15 | No column anywhere stores more than the last four digits of an account number.                                                                                                | Schema review                      |
| 2.16 | Manual and imported transactions share one table and one calculation path; `source` records only how a row arrived.                                                           | Unit test                          |
| 2.17 | Setup offers an import path and a manual path. The manual path is unchanged and passes its existing end-to-end test.                                                          | Playwright                         |
| 2.18 | Nothing from an onboarding import is written before the user approves; a failed save writes nothing, and the user is not onboarded.                                           | DB integration test                |
| 2.19 | Observed spending excludes transfers, card payments, and savings movement, nets refunds and received reimbursements, and matches a hand-calculated synthetic set to the cent. | Unit test                          |
| 2.20 | Only complete months are averaged, across all imported accounts; with no complete month, no amount is suggested.                                                              | Unit test                          |
| 2.21 | Every suggested amount shows the months it used, its rule, and its confidence. Observed and suggested amounts are shown separately, and no suggestion is described as safe.   | Unit test (rendered markup)        |
| 2.22 | A plan whose allocations exceed the stated income shows the shortfall in dollars and cannot be saved without an explicit acknowledgment. No amount is changed automatically.  | Unit test and Playwright           |
| 2.23 | Approved suggestions are saved as ordinary buckets through the setup path, and goals link to them as they do in manual setup.                                                 | DB integration test                |
| 2.24 | A user can delete an import; its transactions are removed, the plan is unchanged, and an audit record without amounts or descriptions is written.                             | DB integration test and Playwright |

---

## Phase 3 — Paychecks + Bills

| #    | Criterion                                                                                                                                  | Evidence   |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| 3.1  | A user can define biweekly, semimonthly, and monthly pay schedules and see the resulting paycheck dates.                                   | Playwright |
| 3.2  | A three-paycheck month is detected from actual dates for at least three different anchor dates.                                            | Unit test  |
| 3.3  | Expected income is not counted as available until the paycheck is marked received.                                                         | Unit test  |
| 3.4  | A user can add a recurring bill with amount, due date, funding account, and essential/discretionary classification.                        | Playwright |
| 3.5  | Autopay status and funded status are shown as separate facts.                                                                              | Playwright |
| 3.6  | Every bill due before the next paycheck appears in the upcoming-obligations list with its amount and date.                                 | Unit test  |
| 3.7  | A variable bill uses its conservative estimate until the actual amount is known.                                                           | Unit test  |
| 3.8  | A bill due on the 31st falls on the last day of shorter months, never in the following month.                                              | Unit test  |
| 3.9  | Pay or bills found during statement onboarding are saved only when the user approves each one (ONB-15 and ONB-16).                         | Playwright |
| 3.10 | Every bill due names the paycheck that funds it, or says it is uncovered; a split divides it across the last two paydays before it is due. | Unit test  |
| 3.11 | Each paycheck lists the bills it covers and what is left, and shows by how much its bills exceed it.                                       | Playwright |

---

## Phase 4 — Safe to Spend

| #    | Criterion                                                                                                                                      | Evidence                 |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| 4.1  | For each of at least ten synthetic scenarios, the displayed amount equals the hand-calculated result of the formula in `rules.md` to the cent. | Unit test                |
| 4.2  | Every dollar of the result is traceable to a visible line item; the line items sum to the amount.                                              | Unit test                |
| 4.3  | A negative result is shown as negative, with the shortfall and the first affected obligation named.                                            | Unit test                |
| 4.4  | Emergency savings, available credit, expected reimbursements, and unreceived income never increase the amount.                                 | Unit test                |
| 4.5  | With any required input missing, no amount is shown and the missing input is named.                                                            | Unit test and Playwright |
| 4.6  | A balance older than the configured freshness window is flagged, and the amount is marked as based on stale data.                              | Unit test                |
| 4.7  | The horizon ends at the next paycheck in the user's timezone.                                                                                  | Unit test                |
| 4.8  | Safe to Spend and Budget Remaining are shown as visibly different numbers with distinct labels.                                                | Playwright               |
| 4.9  | Changing any input (balance, bill, paycheck, buffer) changes the amount on the next read with no stale cache.                                  | Playwright               |
| 4.10 | The result is labeled a projection and lists its assumptions.                                                                                  | Playwright               |

---

## Phase 5 — Basic Debt Tracking

| #   | Criterion                                                                                                                        | Evidence         |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 5.1 | A user can add a debt with balance, APR in basis points, and minimum payment, and edit each.                                     | Playwright       |
| 5.2 | An APR change is stored with its effective date; earlier rates remain in history.                                                | Integration test |
| 5.3 | For at least five synthetic debts, the payoff estimate matches an independently computed amortization to the cent and the month. | Unit test        |
| 5.4 | A payoff estimate is never produced by treating the full payment as principal.                                                   | Unit test        |
| 5.5 | A payment that does not cover the month's interest is reported as never paying off, not as a distant date.                       | Unit test        |
| 5.6 | A debt-payoff goal reads its balance from the linked debt, and its funding bucket's monthly amount feeds the estimate.           | Playwright       |
| 5.7 | A deferred-interest promotional balance is flagged at 90, 60, 30, 14, and 7 days before expiration.                              | Unit test        |
| 5.8 | A debt is not marked paid until its confirmed balance is zero.                                                                   | Unit test        |

---

## Phase 6 — Beta Readiness

| #    | Criterion                                                                                                                 | Evidence                     |
| ---- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| 6.1  | A user can subscribe to the $2/month founding-member plan and reach the app immediately after payment.                    | Playwright, Stripe test mode |
| 6.2  | Access follows subscription state within one webhook delivery, including failed payment and cancellation.                 | Integration test             |
| 6.3  | A user can update the payment method and cancel without contacting support.                                               | Playwright, Stripe test mode |
| 6.4  | After cancellation, the user keeps read access and export until the paid period ends.                                     | Integration test             |
| 6.5  | A user can export all of their data in a documented format, on demand.                                                    | Playwright                   |
| 6.6  | Account deletion removes every user-owned row and is recorded in an audit log that contains no financial content.         | Integration test             |
| 6.7  | Privacy policy and terms are published and linked from sign-up and the footer.                                            | Manual check                 |
| 6.8  | Unhandled errors reach the monitoring service with no financial data in the payload.                                      | Manual check                 |
| 6.9  | A second user cannot read or modify the first user's data through any route, server action, or database function.         | Security test                |
| 6.10 | The service-role key is absent from every client bundle.                                                                  | Build inspection             |
| 6.11 | Every critical journey below passes on a 375px viewport.                                                                  | Playwright                   |
| 6.12 | A private alpha with at least five users completes every critical journey with no financial-correctness defect open.      | Alpha log                    |
| 6.13 | An error report triggered on a page full of transactions contains no amount, description, balance, or account identifier. | Manual check                 |
| 6.14 | Account deletion leaves a deletion record (hashed id, time, reason) and no other row for that user.                       | Integration test             |
| 6.15 | The privacy policy states what is collected, what is never collected, retention per data type, and backup limitations.    | Manual check                 |
| 6.16 | No production secret is present in any developer environment file.                                                        | Manual check                 |
| 6.17 | No foreign key between user-owned tables can point at another user's row, except those on an allowlist that CI checks.    | CI check                     |

---

## Critical user journeys

The beta ships when all five pass end to end against a real authenticated
session with synthetic data.

### Journey 1 — Set up a plan and keep it across a month boundary

1. A new user signs up and completes financial setup with at least one
   savings goal funded by a savings bucket.
2. The dashboard shows the monthly plan with the amounts entered.
3. The date advances into the next month.
4. The plan is still present with the same amounts, and the goal is still on
   the same trajectory.
5. The previous month's plan is unchanged.

**Pass when:** steps 2, 4, and 5 show identical amounts for every bucket, and
no step required the user to re-enter anything.

**Phases:** 1. **Today:** steps 1–5 are implemented. Steps 1–2 are covered by
`e2e/financial-plan.spec.ts`; steps 3–5 at the database level
(`scripts/setup-plan.integration.sql`), not yet by a browser test. The
browser tests added on 2026-10-18 do not change this journey: none of them
advances the date.

### Journey 2 — Edit buckets and goals and see consistent data everywhere

1. The user changes a bucket's monthly amount on the Budgets tab.
2. The Goals tab shows the linked goal's forecast moved accordingly.
3. The dashboard shows the same new amount and the same forecast.
4. The user changes the goal's target; the bucket's amount is unchanged and
   the required monthly amount updates.
5. The user archives the bucket; the goal reads "No funding source".

**Pass when:** every surface shows the same value after each step, and the
database holds one row per bucket and goal throughout.

**Phases:** 1. **Today:** steps 1–5 are covered by
`e2e/financial-plan.spec.ts`, which passed locally against local Supabase on
2026-10-18 and passes in CI's `e2e` job. The database-row half of the pass
condition is covered by `scripts/setup-plan.integration.sql`, not by the
browser test.

### Journey 3 — Import transactions without double-counting

1. The user adds a checking account, a savings account, and a credit card.
2. The user imports a CSV for each that includes a checking-to-savings
   transfer, a credit-card payment from checking, and the card purchases that
   payment covers.
3. The preview flags the transfer and the payment for confirmation.
4. After commit, total spending equals the sum of the purchases only.
5. Importing the same files again adds nothing.

**Pass when:** spending for the period equals the hand-calculated purchase
total to the cent.

**Phases:** 2. **Today:** steps 1–3 and 5 are covered by
`e2e/statement-onboarding.spec.ts` in CI, behind the onboarding flag; step 5
also after onboarding, on `/imports`. Step 4's total is checked to the cent by
unit tests (`plan-view.test.ts`), not in the browser: there is no ledger
screen yet.

### Journey 6 — Start from statements

1. A new user chooses the import path and adds a checking account, a savings
   account, and a credit card.
2. The user selects one synthetic CSV for each. They include pay, a
   checking-to-savings transfer, a card payment and the purchases it covers,
   a refund, and one incomplete month.
3. The preview matches the transfer and the payment, nets the refund, marks
   the incomplete month, and lists anything ambiguous for review.
4. The user edits, merges, and removes suggestions, enters take-home pay,
   adds a goal funded by the Savings bucket, and saves.
5. Budgets, Goals, and the dashboard show the approved plan; the ledger holds
   the approved transactions once.

**Pass when:** observed spending equals the hand-calculated purchases net of
the refund to the cent, the network log shows no file content or file name,
and every saved bucket is an ordinary bucket.

**Phases:** 2. **Today:** steps 1–5 are covered by
`e2e/statement-onboarding.spec.ts` in CI's `e2e` job, behind
`NEXT_PUBLIC_STATEMENT_ONBOARDING`. It checks the network log for file names
and unmapped columns, and that the saved buckets appear on Budgets, Goals,
and the dashboard. The ledger (`/transactions`) then shows September's 13 transactions
once, with spending, income, and transfers equal to hand-calculated totals.

### Journey 4 — Get a trustworthy, explainable Safe to Spend

1. With no accounts, paychecks, or bills, the dashboard shows no Safe to
   Spend amount and names what is missing.
2. The user enters an account balance, a pay schedule, and their recurring
   bills.
3. The dashboard shows an amount with every line item that produced it.
4. The amount equals the hand calculation for the same inputs.
5. Adding a bill due before the next paycheck lowers the amount by exactly
   that bill.

**Pass when:** steps 1, 4, and 5 hold, and every line item sums to the
displayed amount.

**Phases:** 2, 3, 4. **Today:** step 1 only.

### Journey 5 — Subscribe, manage billing, cancel, export, delete

1. A new user subscribes to the founding-member plan.
2. The user updates the payment method.
3. The user cancels; access continues to the end of the paid period.
4. The user exports their data.
5. The user deletes the account; no user-owned row remains.

**Pass when:** each step completes without support intervention, and a query
for the deleted user's id returns no rows in any user-owned table.

**Phases:** 6. **Today:** not started.
