# Mission Control — Statement-First Onboarding

**Status: approved 2026-10-15; ONB-0 to ONB-14 shipped.** Decisions D1–D7 were accepted as recommended, along with the roadmap and rule changes. Implementation followed the tickets in §10; their status is in the tracker. §11 reviews the design against the updated brief of 2026-10-20 and adds D8–D10 (approved 2026-10-20) and ONB-15 to ONB-18.

Statement-first onboarding becomes the recommended way to set up Mission Control. The user imports recent statements and reviews their spending, categorized. Mission Control then suggests monthly buckets, which the user edits and approves as their plan. Manual setup stays as an equal alternative.

The feature adds **no new planning model**. Approved suggestions become ordinary `budget_buckets`, saved through the same path manual setup uses, and goals attach to them exactly as they do today (`data-model.md`, Bucket-goal funding).

Related: [privacy-architecture.md](privacy-architecture.md) (statement lifecycle, canonical schema), [rules.md](rules.md) (Transactions, Budget suggestions, Security), [data-model.md](data-model.md), [mission-control-mvp-sprint-tracker.md](mission-control-mvp-sprint-tracker.md), [beta-release-criteria.md](beta-release-criteria.md).

---

## 0. Decisions (approved 2026-10-15)

| #   | Decision                                                                                  | Decision taken                                                                                                                                                                                                                                                     |
| --- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | After approval, are the imported transactions kept in the ledger, or used for setup only? | **Keep them**, so the user starts with history and Budget Remaining has data. Offer "Use for setup only" at approval; with it, only the plan is saved. Either way the user can delete an import later.                                                             |
| D2  | Where does "known income" come from? Paychecks are Phase 3.                               | The user enters take-home pay and cadence on the suggestions step. Without it, use pay observed in the statements and label it an estimate. Validation uses this figure but does not persist it. When Phase 3 ships, the same input creates the paycheck schedule. |
| D3  | Does the preview stay in the browser, with nothing staged on the server?                  | **Yes.** It is simpler and more private than staging, then purging, `import_rows` (`privacy-architecture.md` §3 is amended accordingly). The server receives data once, at approval.                                                                               |
| D4  | Can a plan be saved when its allocations exceed known income?                             | **Yes, with an explicit acknowledgment.** The shortfall is shown in dollars and never scaled away silently. If required costs alone exceed income, show the critical warning but still allow saving: the user may be planning a change.                            |
| D5  | How little data still gets suggested amounts?                                             | **At least one complete month**, with three recommended. With less, the categories are shown but every amount is left for the user to enter (`rules.md` General #7, Safe to spend #8's "no number without its inputs").                                            |
| D6  | Mortgage and loan payments: spending or not?                                              | They are **obligations**. They appear in the plan (mortgage under Housing, other loans under Debt Payments) but never in lifestyle-spending totals. This satisfies both `rules.md` Budgets #9 and US-044.                                                          |
| D7  | Does deleting an import move from post-beta into the beta?                                | **Yes.** The brief requires deleting imported records. Delete only; undo or restore stays post-beta.                                                                                                                                                               |

---

## 1. Audit of what exists

Reviewed against `main` on 2026-10-15.

### Setup wizard — `src/components/setup/`, `src/app/setup/page.tsx`

- Five steps: Welcome → Buckets → Goals → Review → Completion. The draft lives in `sessionStorage` (`mc.setup.v1`). Amounts are whole-dollar JS numbers in the client.
- Saves through `saveSetupPlan` → `setupPlanSchema` (Zod) → `SetupService.savePlan` → `buildSetupPlanRows` → `save_setup_plan` RPC: one transaction, idempotent, sets `onboarded_at`.
- 15 starter buckets (`STARTER_BUCKETS`) with fixed example amounts. Groceries is separate from Dining & Coffee, and Family & Gifts is separate from Entertainment (`rules.md` Budgets #7, #8).
- **Reusable:** the Goals, Review, and Completion steps; `save_setup_plan`; the Zod schema; the bucket-goal compatibility checks; and the starter bucket names as the default suggestion taxonomy.
- **Issues:**
  - `setup-service.ts` imports `WIZARD_GOAL_TYPE_TO_CANONICAL` from a component module, which is a layering violation.
  - The draft in `sessionStorage` would be the wrong home for statement data (see §8).
  - Dollars as floats in the client: the Phase 0 money-input ticket is still open.

### CSV parser — `src/features/imports/parsers/generic-csv.ts`

| Finding                                                                                         | Consequence                                                                                      |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Splits each line on `,`.                                                                        | Breaks on quoted fields (`"ACME, INC"`), embedded newlines, and escaped quotes.                  |
| `parseFloat(amount)` then `Math.round(abs × 100)`.                                              | Floating-point money parsing; loses the sign, so refunds and credits become debits.              |
| Expects fixed `date`, `description`, `amount`, `direction` headers.                             | No column mapping; real bank files never match.                                                  |
| Dates are passed through as text with `T12:00:00Z` appended; no format detection or validation. | `10/03/2026` produces an invalid timestamp.                                                      |
| Imports Node's `crypto`.                                                                        | Cannot run in the browser, contrary to `privacy-architecture.md` §3 step 2.                      |
| Dedup hash covers date, description, amount, and type, but no account and no occurrence count.  | Two real $4.50 coffees on one day collapse into one. The same purchase on two accounts collides. |
| `detectTransferCandidates` matches the word "transfer" only.                                    | Placeholder.                                                                                     |

**Reusable:** the module boundaries (parser → normalize → dedup → classify). The code itself should be replaced.

### Import services

- There are two parallel services:
  - `src/features/imports/service.ts`, with an in-memory repository used by tests.
  - `src/server/services/import-service.ts`, with `src/server/repositories/imports-repository.ts`.
- **Nothing calls either one.** There is no upload route; `/imports` and `/transactions` are placeholders.
- The server service takes the whole file's text and writes every raw row to `import_rows.raw_data` before the user confirms (privacy gaps G1, G2). It stores the file name verbatim (G3).
- `commitRows` inserts transactions one at a time from the client library, with no transaction around them, so a failure halfway leaves a partial import.
- **Reusable:** the repository and service seams and the audit-event idea. Replace the implementation.

### Categorization — `src/domain/categorization/apply-rules.ts`

- `applyCategorizationRules` is deterministic and priority-ordered (contains / exact / regex), with no AI. This is the right core, and it is **reusable as is** for user rules.
- Missing: a default merchant dictionary, merchant normalization, and remembered corrections. Regex rules from users need a length limit before any server-side use (see §8).
- `suggestTransactionTypeFromDirection` treats every credit as income, which is wrong for refunds, reimbursements, and transfers in.

### Cash-flow domain — `src/domain/cash-flow/summarize-month.ts`

- `summarizeMonthlyCashFlow` counts `purchase` and `fee` as spending and excludes transfers.
- It ignores refunds, `status` (void or pending), `is_excluded_from_spending`, and interest.
- It is reusable as the place where "what counts as spending" lives, but it must learn refunds and statuses before observed spending can be trusted (ticket ONB-7).

### Bucket and goal model

- Buckets carry a recurring monthly default plus per-month target rows. Goals are funded by at most one compatible bucket.
- **Nothing needs to change.** Suggestions map one-to-one onto the wizard's `Bucket` shape and then onto `save_setup_plan`.

### Schema

- `transactions` already has:
  - `transfer_pair_id`, a self-reference usable for matched transfers and card payments.
  - `import_row_id`, `dedup_hash`, `raw_description`, `status`, `bucket_id`, `merchant_id`, and `is_excluded_from_spending`.
  - `amount_cents >= 0`, with direction carried by `transaction_type`.
- `transactions.account_id` and `transactions.bucket_id` are **single-column** foreign keys. A crafted insert could point a row at another tenant's account or bucket id. RLS does not apply to foreign-key checks, so this needs a composite tenant key.
- `import_rows` is unique on `(user_id, dedup_hash)` where not rejected, so legitimate identical transactions in one file cannot both be staged.
- `merchants`, `merchant_aliases`, and `categorization_rules` exist with RLS. Nothing writes to them yet.

### Documentation

- `data-model.md` principle 7 ("Imports preserve raw source data separately from committed ledger rows") contradicts `privacy-architecture.md` §2.4 and `rules.md` Security #13. It is reworded in this change.
- `architecture.md`'s "Import pipeline" describes server-side upload and raw-row storage. It now points to §2 here.
- `data-model.md` contained a duplicated copy of its own opening sections inside the Accounts section, a text-substitution accident in the accounts change. It is fixed in this change.

---

## 2. Architecture: one ingestion pipeline

```text
          Source adapters                         Source-agnostic pipeline                         Consumers
┌──────────────────────────┐          ┌──────────────────────────────────────────────┐   ┌─────────────────────────┐
│ CSV (browser)            │          │ 1 normalize → 2 dedup → 3 classify movement  │   │ Statement onboarding    │
│  tokenize → map columns  │──────────│ 4 categorize → 5 detect recurring            │──▶│  (suggest → approve)    │
│ Plaid (server, post-beta)│ Ingested │ 6 coverage & completeness                    │   │ Imports page (Phase 2)  │
│  /transactions/sync      │ Txn      └──────────────────────────────────────────────┘   │ Plaid sync (post-beta)  │
└──────────────────────────┘                                                              └─────────────────────────┘
                                                     │ commit (server, atomic RPC)
                                                     ▼
                                     transactions (source = csv | plaid | manual)
```

### Canonical records

The adapters differ; everything after them does not.

```ts
// src/domain/ingestion/types.ts — framework-free, runs in the browser and on the server
interface IngestedTransaction {
  key: string; // stable within a batch (dedup hash once computed)
  accountId: string; // a financial_accounts id the user chose
  source: "csv" | "plaid";
  externalId: string | null; // provider id (Plaid); null for CSV
  occurredOn: string; // YYYY-MM-DD as the bank reports it
  amountCents: bigint; // > 0
  direction: "inflow" | "outflow";
  rawDescription: string; // kept per rules.md Transactions #11
  pending: boolean; // CSV: false unless a status column says so
}

interface ClassifiedTransaction extends IngestedTransaction {
  transactionType: TransactionType; // existing enum, unchanged
  movement:
    | "spending"
    | "obligation"
    | "income"
    | "transfer"
    | "card_payment"
    | "refund"
    | "reimbursement"
    | "needs_review";
  pairKey: string | null; // matched transfer or card payment
  merchant: string | null; // normalized display name
  categoryKey: CategoryKey | null; // suggestion taxonomy (§6.1)
  reasons: string[]; // why it was classified this way
}
```

`movement` is derived on every run and is never stored. It is the field the recommendation engine reads. Savings contributions and withdrawals are `transfer` with a purpose derived from the account roles, so the `transaction_type` enum needs no new values.

### Where code lives

| Concern                                                                   | Location                                                                  | Runs in            |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------ |
| RFC 4180 tokenizer, size and row limits                                   | `src/lib/csv/` (generic, non-financial)                                   | Browser            |
| Column mapping → `IngestedTransaction`                                    | `src/features/imports/csv-adapter.ts`                                     | Browser            |
| Normalize, dedup, movement classification, transfer match                 | `src/domain/ingestion/`                                                   | Browser and server |
| Merchant normalization, default dictionary, user rules                    | `src/domain/categorization/` (extends `apply-rules.ts`)                   | Browser and server |
| Recurring detection, coverage, observed spending, suggestions, validation | `src/domain/plan-suggestions/`                                            | Browser            |
| Commit, delete import, remembered rules                                   | `src/server/services/`, `src/server/repositories/`, RPCs                  | Server             |
| Onboarding screens                                                        | `src/components/setup/import/`, view models in `src/features/onboarding/` | Browser            |

Domain code stays pure: no wall clock, and no Node or browser APIs. Hashing uses `crypto.subtle` (SHA-256), which exists in both browsers and Node 18+. That one function serves the browser preview, the server's re-check at commit, and future Plaid sync.

### Browser and server split

- **Browser:** everything before approval. It reads the file, maps it, normalizes, deduplicates within the batch, classifies, categorizes, and computes suggestions and validation. The file, its unmapped columns, and its name never leave the device.
- **Server, before approval:** two read-only calls.
  1. Fetch the user's accounts and categorization rules.
  2. Send a list of dedup hashes and get back the ones already in the ledger. Hashes reveal nothing about the rows; a brand-new user has none to match.
- **Server, at approval:** one write of the normalized rows the user approved, plus the plan. The server re-validates every row with Zod and recomputes each dedup hash rather than trusting the client's. It checks that every account, bucket, and pair belongs to the user, then calls one atomic RPC (§4).

---

## 3. Minimal schema changes

All additive except one, which relaxes a NOT NULL constraint. One migration, with RLS and grants unchanged, plus an integration SQL script for CI.

| Change                                                                                                                                                                                                                                      | Why                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `transactions.source record_source NOT NULL DEFAULT 'manual'`                                                                                                                                                                               | Canonical schema (G10); the enum already exists from the accounts change.                                           |
| `transactions.import_id uuid NULL`, composite FK `(user_id, import_id) → imported_files (user_id, id)` `ON DELETE CASCADE`                                                                                                                  | Which import a row came from; deleting an import removes its rows (D7).                                             |
| `transactions.external_id text NULL`, unique `(account_id, external_id)` where not null                                                                                                                                                     | Plaid dedup key, unused by CSV.                                                                                     |
| Unique `(user_id, account_id, dedup_hash)` on `transactions` where `dedup_hash IS NOT NULL AND status <> 'void'`                                                                                                                            | Dedup is enforced in the ledger, where it matters, not in staging.                                                  |
| Composite FKs on `transactions (user_id, account_id)` and `(user_id, bucket_id)`                                                                                                                                                            | Closes the cross-tenant foreign-key hole found in §1. Needs `UNIQUE (user_id, id)` on `financial_accounts`.         |
| `imported_files`: `filename` becomes nullable and is no longer written; add `label text NOT NULL`, `purpose text CHECK (purpose IN ('onboarding','import'))`, `coverage jsonb` (per account: start, end, row count), `UNIQUE (user_id, id)` | Neutral label (G3). Coverage is kept so later reads know which months are complete. It holds dates and counts only. |
| `import_rows`: no longer written by the new pipeline; `raw_data` becomes nullable; existing rows are purged                                                                                                                                 | Closes G1 and G4 by construction. The table is dropped once nothing reads it.                                       |

**No new tables.** Suggestions, observed spending, recurring series, and confidence are all derived (`data-model.md` principle 9). Recomputing them from the ledger always gives the same answer, so there is nothing to store or to delete. Remembered categorization uses the existing `categorization_rules` and `merchants` tables.

**New RPCs**, all `SECURITY INVOKER`, owner `auth.uid()`, and audited with ids and counts only:

- `commit_import_batch(p_batch jsonb) → uuid` inserts the batch row and its transactions in one statement set. It links transfer pairs within the batch and returns the import id. A row whose `(account_id, dedup_hash)` already exists is skipped and counted, never errored.
- `complete_statement_onboarding(p_plan jsonb, p_batch jsonb, p_year int, p_month int)` calls the body of `save_setup_plan`, then `commit_import_batch`, in **one transaction**. Bucket ids are generated by the service before the call, as today, so transactions can carry their `bucket_id`. With D1 "Use for setup only", `p_batch` is null.
- As built (ONB-9): `commit_import_batch` returns `{ import_id, inserted, skipped }` rather than the id alone, so the UI can say what was added. Only transfer, card, and loan-payment pairs are stored in `transfer_pair_id`; a refund's link to its purchase is not stored, since the refund already carries the purchase's bucket. Remembered corrections are saved with priority 100.
- `delete_import_batch(p_import_id uuid) → integer` deletes the batch, and with it, by cascade, its transactions. It writes an audit row (`import_deleted`, the import id and row count) and returns the count. It is confirmed in the UI first (`rules.md` Security #9, #10).

---

## 4. Service changes

| Service                             | Change                                                                                                                                                                                                                                                                    |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SetupService`                      | Add `completeStatementOnboarding(userId, plan, batch, now)`. It reuses `buildSetupPlanRows`, maps suggestion client ids to the generated bucket ids on the batch rows, and calls the new RPC. Move `WIZARD_GOAL_TYPE_TO_CANONICAL` out of `components/` into `features/`. |
| `ImportService` (one, server-side)  | Replace both existing classes. It needs three methods: `existingHashes(userId, accountId, hashes)`, `commitBatch(userId, batch)`, and `deleteBatch(userId, importId)`. It does no parsing; that happens in the browser.                                                   |
| `CategorizationService` (new, thin) | `listRules(userId)` for the browser, and `rememberRules(userId, rules)` at commit, inside the same RPC payload.                                                                                                                                                           |
| `AccountsService`                   | Unchanged. Onboarding adds accounts through the existing dialog and `save_financial_account`. A balance is still required on create; nothing is inferred from a statement's running balance.                                                                              |
| Server actions                      | `completeStatementOnboardingAction`, `deleteImportAction`, `existingImportHashesAction`. Each authenticates, validates with Zod, and delegates. The row limit is 10,000 per commit, and `serverActions.bodySizeLimit` is raised to match (about 4 MB).                    |

---

## 5. Revised onboarding flow

```text
Welcome ─▶ Choose a starting point
            ├─ Import statements (recommended)
            │    1 What we keep (consent)
            │    2 Your accounts
            │    3 Add statements (select + map columns, per file)
            │    4 Check transactions (coverage, duplicates, transfers, review queue)
            │    5 Your spending (history only)
            │    6 Suggested plan (observed vs suggested, edit, income check)
            │    ─▶ Goals ─▶ Review ─▶ Save ─▶ Done ─▶ Dashboard
            └─ Set it up myself
                 Buckets ─▶ Goals ─▶ Review ─▶ Save ─▶ Done ─▶ Dashboard   (unchanged)
```

Every step uses the Design System v2 primitives (`Card`, `FinancialMetric`, `PageHeader`, `StatusBadge`, `EmptyState`) and existing tokens. It adds no new visual language and no themed copy (UX-009). The stepper shows the steps of the chosen path. Switching path keeps nothing from the abandoned path's statement data.

1. **Choose a starting point.** There are two equal cards:
   - "Import statements — we'll suggest a plan from your recent spending. About 10 minutes. Recommended."
   - "Set it up myself — start from common buckets and enter your own amounts."
2. **What we keep.** A plain-language notice (`rules.md` Security #18):
   - Your file is read on this device and never uploaded or stored.
   - When you approve, we keep each transaction's date, amount, and description, and the plan you approve.
   - You can delete an import at any time.
   - Nothing is sent to AI services.
   - Deleted data stays in encrypted backups until they expire (`privacy-architecture.md` §7).

   The user continues with an explicit "I understand" action.

3. **Your accounts.** List accounts and add with the existing account dialog. Each statement belongs to one account.
4. **Add statements.** For each file:
   - Choose the account.
   - Map the columns: date; description; either one signed amount or separate debit and credit columns; optionally a status column.
   - Confirm the sign convention against two sample rows ("Is this a purchase?").
   - Confirm the date format when it is ambiguous (03/04).
   - Confirm the statement period. The default is the first to the last transaction date.

   Errors are listed by row number, without echoing content into logs. Limits: 5 MB and 10,000 rows per file. The mapping can be remembered on this device by header names only, never by values.

5. **Check transactions.** Summary metrics: rows read, duplicates skipped, transfers matched, card payments matched, refunds matched, and items to review. Coverage per account by month, with partial months marked. The **review queue** holds:
   - inflows that are not clearly pay;
   - transfers to accounts that were not imported;
   - card payments with no card imported;
   - cash withdrawals;
   - uncategorized purchases over $100.

   The user resolves each item, or bulk-resolves by merchant, and can tick "remember this".

6. **Your spending.** History only, so no amount here reads as a budget. It shows:
   - Lifestyle spending by category, per complete month and as an average.
   - Obligations: housing, loan payments, insurance.
   - Savings movement, as net contributions or drawdown.
   - A reconciliation line listing what was excluded and why ("$2,410 moved between your accounts · $1,880 card payments — not counted as spending").
7. **Suggested plan.** One row per suggested bucket shows:
   - **Observed** (average of N complete months), **Suggested** (editable), confidence, and a "Why" disclosure with the rule, the months used, and any exclusions.
   - Actions: rename, change type, edit amount, merge, split by category, remove, and add a bucket.
   - Recategorizing a merchant here recomputes the observed figures.
   - Removed buckets stay listed under "Not in your plan" with their observed spending, so spending never disappears from view.
   - Beside the list sits an income panel (D2) with the validation results (§6.7). Continuing past a shortfall needs an explicit acknowledgment (D4).
8. **Goals, Review, Done.** These are the existing steps.
   - Review adds the import summary: "312 transactions from 3 accounts will be saved; the files are not kept". It also offers D1's "Use for setup only" choice.
   - Saving calls `complete_statement_onboarding`, which is all or nothing.
   - On failure nothing is written, the screen keeps the user's work in memory, and it says so.

**States:** empty (no statements), parsing, parse error, no complete month (D5), all rows duplicates, review queue pending, save failed, and already onboarded (redirect, as today).

**As built (ONB-11, ONB-12):**

- **Review answers.** Each item in the queue offers the answers that fit it:
  - an inflow: pay, other income, a refund, a reimbursement, or a transfer between the user's accounts;
  - a transfer to an account not imported: a transfer, spending, or a card payment;
  - a lone card payment: a card payment, or spending;
  - cash: cash spending, or not spending;
  - an uncategorized purchase over $100: a category.
- **Refunds and reimbursements.** Both take a category and net against it in the month they post. Neither is linked to a single purchase. "Other income" is kept out of the income estimate, which reads pay only.
- **Answering many at once.** An answer can apply to every open item of the same kind from the same merchant. Every answer can be changed or cleared.
- **Leaving items open.** The user may continue with items still open. They stay out of spending and the suggestions and are saved as needing review (`pending_categorization`).
- **The ledger check.** Rows already in the ledger are found with `existingImportHashesAction`, which receives hashes and an account id only. If the check fails, the screen says so, and the save still skips duplicates.
- **Coverage.** When one account's statements leave a gap, averages use the longest unbroken run. The gap is reported, and the import records every run.
- **Recategorizing.** A merchant can be moved to another category from Your spending or from a suggestion's "Why this amount". "Remember" saves the merchant's category as a rule.
- **The stepper and leaving.** On the import path the stepper lists the import steps, then Goals and Review. It only jumps back: going forward re-approves the plan. From Goals or Review, Back and Edit return to the suggested plan, with everything kept in memory. A plan restored after a reload has lost its statements, and Review says only the plan will be saved.
- **Approval.** Approving hands the buckets to Goals with ids `imported-<suggestion key>`, so goal links survive a second approval.
- **Saving.** Review shows the import summary and the D1 choice. Saving calls `completeStatementOnboardingAction`; with "Use them for setup only" it sends no rows.

**As built (ONB-13, ONB-14):**

- **The Imports page.** `/imports` lists each import: its label, the day it was saved, how many transactions it added, and per account the period it covers. It is behind the same flag as onboarding.
- **Deleting an import.** Delete asks first, then calls `delete_import_batch`. The plan, buckets, and goals don't change.
- **Importing after onboarding.** "Import statements" runs the same steps as setup: Statements, then Check transactions. It then saves through `commitImportAction` → `commit_import_batch`, with no plan step. If every row is already in the ledger, the check says so, and nothing can be saved.
- **Buckets for imported rows.**
  - Saved categorization rules apply in the browser. A rule names a bucket, and the row carries that bucket's id (`bucketId` on the import row). The server accepts only the user's active buckets.
  - A row with a category and no rule goes to the active bucket of the same name, so "Groceries" lands in "Groceries".
  - A bucket the user renamed or merged gets no rows this way. Those rows stay without a bucket until recategorized in the ledger.
- **The end-to-end test.** `e2e/statement-onboarding.spec.ts` covers §7's statement path, the network assertion, deleting an import, and importing the same statement twice. It runs in CI's `e2e` job, which builds with the flag on.
- **Not yet covered.** The test doesn't compare a ledger total with hand-calculated purchases, because there is no ledger screen yet. Observed spending is checked to the cent by the unit tests (`plan-view.test.ts`, `observed.test.ts`).

**Leaving and resuming:** the plan draft (bucket names, types, amounts) may be kept in `sessionStorage` as today. Statement-derived rows are held **in memory only**. After a reload the user re-selects the files, and their mapping and review decisions are re-applied from memory where the same tab survives. This is deliberate (§8).

---

## 6. Recommendation algorithm

Pure functions in `src/domain/plan-suggestions/`, operating on integer cents, deterministic for the same input. `suggestPlan(transactions, coverage, overrides, income?)` returns the observed figures, the suggestions, and the validation results.

### 6.1 Category taxonomy

The keys match the starter bucket names, so suggestions land in familiar buckets:

| Group         | Categories                                                                                                                   | Default bucket type |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Essentials    | Housing, Utilities, Transportation, Groceries, Health & Fitness, Insurance, Home Maintenance, Childcare & Education          | essential           |
| Lifestyle     | Dining & Coffee, Entertainment, Shopping, Personal Care, Subscriptions, Family & Gifts, Travel, Cash spending, Miscellaneous | discretionary       |
| Costs of debt | Interest & fees                                                                                                              | essential           |
| Obligations   | Loan payments (Debt Payments)                                                                                                | debt                |
| Savings       | Savings                                                                                                                      | savings             |

Categorization precedence, applied in order:

1. The user's edit in this session.
2. The user's saved `categorization_rules` (`apply-rules.ts`, priority order).
3. The default merchant dictionary: synthetic keyword patterns versioned in code, with no AI.
4. Uncategorized.

Merchant normalization strips processor prefixes (`SQ *`, `TST*`, `DD *`, `IC*`, `PAYPAL *`), store numbers, trailing locations, and digit runs before matching.

### 6.2 Movement classification (stage 3)

Run before categorization. Each rule records its reason.

1. **Matched transfer.** An outflow on account A and an inflow on account B ≠ A, both the user's, with the same amount and B's date 0–3 days after A's (−1 allowed for posting order).
   - At least one side must carry a cue: transfer or payment wording, or the other account's last four digits. An ordinary purchase is never hidden as a transfer because an unrelated inflow of the same amount happened to land nearby. A side that names a _different_ account's last four digits is never paired against it.
   - Pick the closest date first; ties break on description cues, then a stable order.
   - If B is a credit card, both sides are `credit_card_payment`.
   - If B is a loan or mortgage, the payment is `debt_payment`: Housing for a mortgage, Debt Payments otherwise (D6).
   - Otherwise it is `transfer_out` / `transfer_in`. The purpose comes from roles: into `reserve`/`emergency` is a savings contribution; out of them is a savings withdrawal.
2. **Card payment without its pair.** An outflow with a payment cue (`EPAYMENT`, `AUTOPAY`, `CARD PMT`, an issuer name) is `credit_card_payment`. It is excluded from spending and adds the coverage warning "card spending not visible". An inflow with a payment cue on a card account is also `credit_card_payment`.
3. **Refund.** An inflow on the account of an earlier purchase from the same normalized merchant, within 90 days, for no more than that purchase. It is `refund`, takes the purchase's category, and is linked to it.
4. **Pay.** An inflow with a payroll cue (`PAYROLL`, `DIR DEP`, `SALARY`) or a cadence-consistent repeating inflow of similar amount (§6.4) is `income`. ONB-5 implements the cue; the repeating-inflow rule arrives with recurring detection (ONB-7). Interest earned is income; interest charged is spending (Interest & fees).
5. **Everything else that flows in** is `needs_review`, **never income by default**. The user chooses: pay, other income, reimbursement (linked to an expense, which reduces its net cost), refund, or a transfer from an account not imported.
6. **Cash withdrawals** are `cash_withdrawal`, with movement `needs_review` until confirmed. They count as Cash spending only after the user confirms (`rules.md` Transactions #6). Until then they are listed as unassigned and excluded from suggestions.
7. **Remaining outflows** are `purchase`, plus `fee` / `interest` by cue.

### 6.3 Coverage and complete months (stage 6)

- Each account's coverage is the statement period the user confirmed.
- A calendar month is **complete** only if every imported account covers all of it. A month missing the card statement would undercount spending.
- Partial months are shown and labeled, but excluded from averages.
- **Gap warning:** an account that usually has at least 4 transactions a week but shows a run of 20+ days with none.
- Dates are the bank's calendar dates; no timezone shift is applied.

### 6.4 Recurring detection

- Group outflows by normalized merchant.
- A group is a series when it has at least 3 occurrences (2 for annual, which needs at least 13 months of coverage). Amounts must be within ±5% or ±$2 of their median, whichever is larger. Intervals must fit one cadence: weekly 7±2 days, biweekly 14±2, semimonthly, monthly 28–33, quarterly 85–95, annual 360–370.
- Each series gives cadence, typical amount (the latest occurrence), and next expected date.
- Series feed the fixed-amount rule below. When Phase 3 ships, they are offered as recurring bills; until then they are not persisted.

### 6.5 Observed monthly amounts

For each category c and complete month m:

```text
net(c, m) = Σ spending outflows in c during m
          − Σ refunds linked to c that posted in m
          − Σ received reimbursements linked to expenses in c that posted in m
observed(c, m) = max(net(c, m), 0)   // a month whose credits exceed spending is noted, not negative
```

- Transfers, card payments, savings movement, `needs_review` items, unassigned cash, pending rows, and duplicates are never in `net`.
- Loan payments and the mortgage are in their obligation categories.
- **Savings:** `observedSavings(m)` = net transfers into `reserve`/`emergency` accounts. A negative result is reported as a drawdown (US-051), never as spending.
- **Card pay-down:** `payDown(m)` = payments to a card − purchases on that card in m, floored at 0. It is shown as debt progress. It is **not** a bucket on its own, because the purchases it pays for are already counted in their categories (`rules.md` Transactions #3, #4).

**One-time items.** A single transaction worth over 50% of its category's total for the whole window, and over twice the category's median month, is flagged as one-time. It is excluded from that category's months by default and listed. The user can include it, or turn it into a sinking-fund bucket at amount ÷ 12.

- Only **discretionary** categories set items aside. A lumpy essential, such as a quarterly premium seen once, stays in, so the essential suggestion errs high rather than dropping to $0 (`rules.md` Bills #5).
- A charge that belongs to a recurring series is never one-time.
- A refund or reimbursement of a set-aside item is set aside with it.
- A category whose only spending in the complete months was set aside reads $0 for each month, so its suggestion is $0 rather than missing. The set-aside item is listed so the user can count it.
- Rows a saved rule assigns to an existing bucket are counted toward spending but kept out of category suggestions, and spending filed under Savings counts toward the savings figure.
- The ledger's monthly summary (`summarize-month.ts`) uses the same definition of spending: purchases and fees, plus cash once categorized, minus refunds and received reimbursements, never below zero.

### 6.6 Suggested amounts

With n complete months (n ≥ 1, D5), the median of the monthly values, the mean (integer division, floored), and the spread in basis points (`(max − min) × 10000 / median`, where 0 means no spread):

| Category kind                                                 | Suggested monthly amount                                                                                                               |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Fixed recurring (≥ 80% of the category's spend is one series) | Latest occurrence × cadence factor (monthly 1, biweekly 26/12, weekly 52/12, quarterly 1/3, annual 1/12), rounded **up** to the dollar |
| Essential, variable                                           | max(median, mean), rounded **up** to the next $5 (conservative estimate: `rules.md` Bills #5)                                          |
| Discretionary                                                 | median, rounded to the nearest $5 (half up). Labeled "What you spent — keeping it is a choice, not a safe limit."                      |
| Savings                                                       | median of `observedSavings`, rounded down to the dollar; $0 when the user drew savings down, with the drawdown shown                   |
| Debt Payments (loans)                                         | Fixed-recurring rule on the loan payments; card pay-down is shown but not suggested                                                    |
| Uncategorized                                                 | Not suggested. Shown with its observed amount and the prompt "Categorize or add to Miscellaneous"                                      |

**Confidence**, per suggestion:

- **High:** n ≥ 3, and either fixed recurring or spread ≤ 3000 bp, and no included one-time items.
- **Medium:** n ≥ 2 and spread ≤ 7500 bp.
- **Low:** otherwise.

Overall coverage is reported as "Based on N complete months (Jul–Sep 2026); X% of spending categorized". Every amount carries its rule, months, and exclusions, so "Why" can be answered without new data (`rules.md` General #7).

**Wording.** Observed values are "You spent" or "Average of N months". Suggested values are "Suggested" and editable. The product never says "safe", "you can afford", or "recommended budget" about these numbers (`rules.md` Budget suggestions).

### 6.7 Validation against income and obligations

Monthly baseline income:

- **Biweekly:** 2 × take-home. The third paycheck in a three-paycheck month is shown as extra, never in the baseline (`rules.md` Paychecks #2, #3).
- **Semimonthly:** 2 × take-home.
- **Monthly:** 1 × take-home.
- **Irregular or estimated from statements:** the **lowest** complete month of observed pay.

| Check                                                                       | Result when it fails                                                                                  |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| V1 Σ suggested ≤ baseline                                                   | Shortfall in dollars; continuing needs acknowledgment (D4)                                            |
| V2 essentials + obligations ≤ baseline                                      | Critical: required costs alone exceed income                                                          |
| V3 unallocated = baseline − Σ suggested                                     | Always shown, including $0 (`rules.md` Paychecks #7)                                                  |
| V4 savings drawdown observed                                                | Warning with the monthly amount                                                                       |
| V5 card purchases exceeded payments on average                              | Warning: "Spending relied on credit by about $X a month" (`financial-domain.md`, Guilt-free spending) |
| V6 uncategorized > 10% of spending, or a card payment with no card imported | Warning; confidence is capped at Medium                                                               |
| V7 no income known                                                          | Validation is not run; the panel says what is missing                                                 |

Validation never changes an amount. A "Fit to income" action may _propose_ proportional cuts to discretionary buckets for the user to accept; it is out of scope for the first release.

### 6.8 Edits as overrides

The user's edits are stored as overrides on top of the derived result, so a recategorization recomputes the figures without losing them:

```ts
interface PlanOverrides {
  transactions: Record<
    string,
    { movement?: Movement; categoryKey?: CategoryKey; includeOneTime?: boolean }
  >;
  categoryToBucket: Record<CategoryKey, SuggestionKey>; // merge and split
  amounts: Record<SuggestionKey, bigint>; // a user-set amount always wins
  names: Record<SuggestionKey, string>;
  types: Record<SuggestionKey, BucketType>;
  removed: SuggestionKey[];
  added: SuggestionKey[];
}
```

- A suggested bucket is a set of categories. Unless the user set its amount, the amount is the sum of its categories' suggested amounts (§6.6). Each category keeps its own rule; the history is never recomputed as one combined series.
- **Merge(A, B)** moves B's categories to A. If neither amount was set by the user, the amount is the sum of the categories' amounts. Otherwise it is the sum of the displayed amounts, stored as an override.
- **Split(A, categories)** creates a new suggestion with those categories.
- **Remove** moves a suggestion to "Not in your plan" and keeps its observed amount visible.

Approved suggestions become wizard `Bucket`s with whole-dollar `monthlyTarget` and a default `limitMode`: soft for discretionary, none otherwise. From there the existing flow takes over.

---

## 7. Test cases

All fixtures are synthetic: fictional merchants, round invented amounts, and accounts ending in `1234`/`5678`.

### Domain unit tests

| #   | Case                                                                                          | Expected                                                                                                    |
| --- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| T1  | Quoted field `"ACME, INC"`, embedded newline, `""` escape, BOM, CRLF                          | Parsed exactly; row numbers stable                                                                          |
| T2  | Amounts `"1,234.56"`, `"(45.00)"`, `"-45"`, `"$7"`, `"0.1"`                                   | 123456, −4500, −4500, 700, 10 cents; no floating point anywhere                                             |
| T3  | `03/04/2026` with format MM/DD vs DD/MM                                                       | 2026-03-04 vs 2026-04-03; an invalid date is a row error, never coerced                                     |
| T4  | Two identical $4.50 purchases on the same day in one file                                     | Both kept (ordinals 0, 1); re-importing the file adds 0                                                     |
| T5  | Overlapping statements Jul–Sep and Aug–Oct of one account                                     | August and September appear once                                                                            |
| T6  | Checking −$816.00 on 10/01; savings (role reserve) +$816.00 on 10/02                          | One matched pair, savings contribution, $0 spending, $816 savings                                           |
| T7  | Checking −$500 to card on 10/05; card +$500 on 10/06; card purchases $320 + $180 in September | Spending $500 (the purchases) exactly once; payment excluded                                                |
| T8  | Checking −$500 "CARD EPAYMENT" with no card imported                                          | `credit_card_payment`, $0 spending, warning "card spending not visible", confidence ≤ Medium                |
| T9  | Two equal transfers the same day to two different accounts                                    | Each matched to the inflow on its own account; no cross-match                                               |
| T10 | Purchase $80 at Store X on 09/10; credit $30 from Store X on 09/25                            | Refund; Shopping September net $50                                                                          |
| T11 | Refund larger than the month's category spend                                                 | Month observed $0; note shown; never negative                                                               |
| T12 | Inflow $60 "ZELLE FROM J"                                                                     | `needs_review`; not income; after the user marks it a reimbursement linked to a $120 dinner, Dining net $60 |
| T13 | Mortgage payment matched to a mortgage account                                                | Housing obligation; not in lifestyle spending; in V2                                                        |
| T14 | Groceries Jul $412.30, Aug $388.10, Sep $455.60                                               | median 41230, mean 41866 → max 41866 → $420 suggested; spread (45560−38810)×10000/41230 = 1637 bp → High    |
| T15 | Dining Jul $210, Aug $95, Sep $240                                                            | median $210 → $210; spread 6904 bp → Medium                                                                 |
| T16 | Streaming $15.49 monthly ×3                                                                   | Fixed recurring → $16 suggested, High                                                                       |
| T17 | Annual $120 charge with 14 months of coverage                                                 | Series annual → $10/month sinking-fund suggestion                                                           |
| T18 | Single $1,200 TV in Shopping, other months ~$150                                              | One-time flagged and excluded; Shopping suggestion from the remaining months; option to include             |
| T19 | Coverage checking Jul 1–Sep 30, card Jul 15–Sep 30                                            | Complete months: August and September only                                                                  |
| T20 | Only 18 days of data                                                                          | No complete month: categories shown, no amounts suggested (D5)                                              |
| T21 | Biweekly take-home $2,000; suggestions total $4,150                                           | Baseline $4,000; V1 shortfall $150; V3 unallocated −$150                                                    |
| T22 | Net savings −$300 a month                                                                     | Savings suggestion $0; V4 drawdown $300 a month shown                                                       |
| T23 | Merge Groceries ($420) + Dining ($210), no overrides                                          | One bucket of $630 (sum of the category amounts); split restores both                                       |
| T24 | User sets Dining to $150, then recategorizes a $40 charge into Dining                         | Observed changes; suggested stays $150                                                                      |
| T25 | Same input twice                                                                              | Identical output, deep-equal (determinism)                                                                  |
| T26 | Cash withdrawal $100 not yet confirmed                                                        | Excluded from suggestions; listed as unassigned; included once confirmed                                    |

### Database integration (CI `migrations` job)

- `complete_statement_onboarding` with a forced failure in the batch leaves no buckets, no goals, no transactions, and the user not onboarded.
- A second call takes the `already_onboarded` path; the transactions are not duplicated.
- Re-committing the same batch inserts 0 and reports the skipped count.
- `delete_import_batch` removes exactly its rows, clears `transfer_pair_id` on any partner outside the batch, and writes one audit row with no amounts or descriptions.
- Cross-tenant: an insert pointing `account_id`, `bucket_id`, or `import_id` at another user's row fails, via the composite foreign keys.
- After commit, `import_rows` has no rows for the batch and `imported_files.filename` is null.

### End-to-end (Playwright, CI `e2e` job)

- **Statement path.** Sign up, choose import, add checking, savings, and a card, upload three synthetic CSVs, resolve the review queue, edit, merge, and remove suggestions, enter take-home, acknowledge the shortfall, add a goal funded by the Savings bucket, then save. Then:
  - The Budgets tab shows the approved amounts.
  - The ledger total equals the hand-calculated purchases.
  - Goals and the dashboard read the same rows.
- **Network assertion (criterion 2.13).** No request body contains the file, an unmapped column's value, or the file name.
- **Delete import.** Its transactions disappear; the plan is unchanged.
- **Regression.** The manual path is unchanged (`e2e/financial-plan.spec.ts`).

---

## 8. Risks

### Privacy

| Risk                                                              | Mitigation                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A statement file is uploaded or stored                            | Parsed in the browser. No upload endpoint accepts files. The server action schema accepts only normalized fields. Checked by an e2e network assertion.                                                                                                                      |
| Unmapped columns (running balance, full card numbers, names) leak | Only mapped fields enter `IngestedTransaction`. Digit runs of 5 or more in descriptions are masked for display and matching, but the raw description is stored as the bank sent it (`rules.md` Transactions #11). Risk accepted: some banks put partial card numbers there. |
| Statement data persists in the browser                            | Rows live in memory only, never in `sessionStorage`/`localStorage`/IndexedDB. The saved mapping is header names only.                                                                                                                                                       |
| Data sent to AI                                                   | No AI dependency. The default dictionary is static code. A lint rule bans AI SDK imports.                                                                                                                                                                                   |
| Logs carry row content                                            | Server actions log event names and counts only. Zod errors are turned into messages without values. Log redaction by default (G5) is a prerequisite (ONB-0).                                                                                                                |
| Data retained after the user changes their mind                   | `delete_import_batch`. Account deletion is in Phase 6. Backups age out per `privacy-architecture.md` §7, as the consent notice states.                                                                                                                                      |
| Failure leaves partial data                                       | One atomic RPC; nothing is written before approval; there are no temporary files on the server.                                                                                                                                                                             |

### Security

| Risk                                                                          | Mitigation                                                                                                                                                                       |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A crafted commit attaches rows to another tenant's account, bucket, or import | Composite tenant foreign keys (§3), plus a server-side ownership check before the RPC.                                                                                           |
| The client lies about dedup hashes or pairs                                   | The server recomputes hashes. It checks each pair's sides: same user, different accounts, equal amounts, opposite directions.                                                    |
| Oversized payloads                                                            | Client limits (5 MB, 10,000 rows); the server re-checks row count and body size.                                                                                                 |
| Hostile CSV (formulas, scripts)                                               | Text is never evaluated, and React escapes it. Formula escaping applies to exports (Phase 6).                                                                                    |
| ReDoS through user regex rules                                                | Patterns are capped at 200 characters and run in the browser for now. Before any server-side matching (Plaid), restrict them to `contains`/`exact`, or use a linear-time engine. |
| Supply chain                                                                  | An in-house tokenizer of about 150 lines with tests, rather than a new parsing dependency.                                                                                       |

### Financial correctness

| Risk                                                           | Mitigation                                                                                                                                                        |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transfers counted as spending or income                        | Matched before categorization; transfers are never in `net` (T6, T9).                                                                                             |
| Card purchases and payments double-counted                     | Payments are always excluded. Pay-down is shown, not budgeted. A warning appears when the card was not imported (T7, T8).                                         |
| Savings movement read as consumption                           | Role-based savings contribution and withdrawal; drawdown reported separately (T6, T22).                                                                           |
| Refunds and reimbursements counted as income                   | Refunds net into their category; unknown inflows go to review, never to income (T10–T12).                                                                         |
| Partial months understate spending                             | Only complete months are averaged, across all accounts (T19, T20).                                                                                                |
| History taken as a safe budget                                 | Wording rules; observed and suggested are shown separately; validation against income; explicit approval (§6.6, §6.7).                                            |
| A one-time purchase inflates a category                        | Flagged and excluded by default (T18).                                                                                                                            |
| Annual bills missed in short windows                           | Annual detection needs at least 13 months; otherwise the coverage note says annual bills may be missing.                                                          |
| A three-paycheck month inflates income                         | The baseline uses two paychecks; observed pay uses the lowest complete month (T21).                                                                               |
| Sign convention flipped (card CSVs show purchases as positive) | Confirmed against sample rows per file.                                                                                                                           |
| Pending rows later post with different amounts                 | CSV pending rows, when marked, are excluded from suggestions and not committed.                                                                                   |
| CSV and later Plaid records of the same transaction            | Post-beta: cross-source matching by account, date, amount, and description before Plaid sync is enabled for an account with CSV history. Recorded in the tracker. |
| Currency                                                       | USD only; stated as an assumption on the suggestions step.                                                                                                        |

---

## 9. Roadmap placement

Statement-first onboarding is part of **Phase 2**. It is the ingestion pipeline's first consumer; the Imports page and transaction ledger are the second. Phase 2 is resequenced so the pipeline is built once (`mission-control-mvp-sprint-tracker.md`):

1. Privacy prerequisites and the canonical schema.
2. The ingestion pipeline (domain).
3. Plan suggestions (domain).
4. Commit, delete, and onboarding screens.
5. The Imports page, ledger, and recategorization, on the same pipeline.

Phase 3 later turns the income input and recurring series into paycheck schedules and bills.

---

## 10. Ticket-by-ticket plan

Each ticket is one PR. It updates the tracker and passes the pre-flight checks. SQL changes ship with an integration script in CI.

| #      | Ticket                                                                                                                                                                                                                                                                    | Depends on           | Done when                                                                                             |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------- |
| ONB-0  | **Privacy prerequisites.** Redacting logger by default; a lint rule against `console.*` in `src/server`; Zod error messages that never echo values.                                                                                                                       | —                    | Unit tests show redaction of email, token, description, amount, and account fields. Closes G5.        |
| ONB-1  | **Canonical schema migration** (§3): `source`, `import_id`, `external_id`, ledger dedup index, composite tenant foreign keys, `imported_files` label/purpose/coverage, `import_rows` raw data nullable and purged. Regenerate types.                                      | —                    | `scripts/imports.integration.sql` passes in CI, including the cross-tenant cases. Data model updated. |
| ONB-2  | **CSV tokenizer and limits** in `src/lib/csv/`.                                                                                                                                                                                                                           | —                    | T1; size and row limits; fuzzed malformed input never throws an unhandled error.                      |
| ONB-3  | **CSV adapter**: column mapping, sign convention, date formats, money parsing from strings → `IngestedTransaction`. Delete `generic-csv.ts` and the in-memory import service (the server-side service was removed in ONB-1, since it wrote to the retired `import_rows`). | ONB-2                | T2, T3. No `parseFloat` on money (lint or test guard).                                                |
| ONB-4  | **Normalize and dedup**, with the isomorphic SHA-256 hash and ordinals; an existing-hashes server action.                                                                                                                                                                 | ONB-1, ONB-3         | T4, T5; the browser and server compute the same hash for the same row.                                |
| ONB-5  | **Movement classification**: transfer and card-payment matching, savings purpose from roles, refunds, pay, review queue, cash.                                                                                                                                            | ONB-4                | T6–T13, T26                                                                                           |
| ONB-6  | **Categorization**: merchant normalization, default dictionary, precedence with user rules, remembered rules.                                                                                                                                                             | ONB-5                | Dictionary tests on synthetic descriptions; precedence tests                                          |
| ONB-7  | **Coverage, observed spending, recurring detection**; teach `summarize-month.ts` about refunds and statuses so the ledger and suggestions agree.                                                                                                                          | ONB-5, ONB-6         | T14 (observed part), T17, T19, T20; one definition of spending shared by both paths                   |
| ONB-8  | **Suggestion engine**: amounts, confidence, explanations, overrides, income validation.                                                                                                                                                                                   | ONB-7                | T14–T18, T21–T25                                                                                      |
| ONB-9  | **Commit, delete, remember**: `commit_import_batch`, `complete_statement_onboarding`, `delete_import_batch`; services; server actions; body limit. Move the goal-type map out of `components/`.                                                                           | ONB-1, ONB-4         | DB integration cases in §7 pass in CI                                                                 |
| ONB-10 | **Onboarding UI 1**: choose a path, consent, accounts, add statements (mapping).                                                                                                                                                                                          | ONB-3, ONB-4         | Render tests; a visual check at 375 px and desktop in both themes                                     |
| ONB-11 | **Onboarding UI 2**: check transactions (coverage, review queue), your spending.                                                                                                                                                                                          | ONB-5–ONB-7, ONB-10  | Render tests for every state in §5                                                                    |
| ONB-12 | **Onboarding UI 3**: suggested plan (edit, merge, split, remove, income panel, acknowledgment), hand-off to Goals and Review, save.                                                                                                                                       | ONB-8, ONB-9, ONB-11 | Render tests; Review shows the import summary and the D1 choice                                       |
| ONB-13 | **End-to-end**: statement path, network assertion, delete import, manual-path regression.                                                                                                                                                                                 | ONB-12               | Passes in the CI `e2e` job; Journey 6 checked off                                                     |
| ONB-14 | **Imports page**: list imports (label, accounts, coverage, row count) and delete one. It reuses the pipeline for imports after onboarding.                                                                                                                                | ONB-9                | Playwright: importing the same file twice adds 0 (criterion 2.5)                                      |

The transaction ledger, manual recategorization with audit, and the remaining Phase 2 rows build on ONB-1 to ONB-9 and are tracked in Phase 2 as before.

---

## 11. Review against the updated brief (2026-10-20)

**Status: D8–D10 approved 2026-10-20 as recommended.** ONB-15 to ONB-18 are implemented.

The updated brief asks for the design already approved on 2026-10-15 (§0–§10), and ONB-0 to ONB-14 have shipped and are tested end to end, behind `NEXT_PUBLIC_STATEMENT_ONBOARDING`. What changed since approval is Phase 3: pay schedules (`/paychecks`) and recurring bills (`/bills`) now exist. D2 deferred both to Phase 3 ("the same input creates the paycheck schedule"), so this review adds the hand-off and leaves the approved design as it is.

### 11.1 The brief, step by step

| #   | Brief                                         | Where it lives                                                              | Status                                                                                                                                      |
| --- | --------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Choose import-based or manual setup           | `path-choice-step.tsx` (ONB-10); manual setup unchanged                     | Tested end-to-end                                                                                                                           |
| 2   | Import transactions, CSV first                | `src/lib/csv`, `statement-draft.ts`, statements step (ONB-2, ONB-3, ONB-10) | Tested end-to-end                                                                                                                           |
| 3   | Normalize and deduplicate                     | `src/domain/ingestion` (ONB-4); ledger dedup index (ONB-1)                  | Tested end-to-end                                                                                                                           |
| 4   | Detect transfers and card payments            | `classify-movements.ts` (ONB-5)                                             | Tested end-to-end                                                                                                                           |
| 5   | Categorize; find recurring obligations        | `src/domain/categorization` (ONB-6); recurring detection §6.4 (ONB-7)       | Tested end-to-end                                                                                                                           |
| 6   | Observed monthly spending by category         | §6.5 (ONB-7); one definition shared with the ledger                         | Tested end-to-end                                                                                                                           |
| 7   | Explainable suggested buckets                 | `src/domain/plan-suggestions` (ONB-8): months used, rule, confidence        | Tested end-to-end                                                                                                                           |
| 8   | History shown apart from proposals            | Plan step: observed and suggested columns (ONB-12; criterion 2.21)          | Tested end-to-end                                                                                                                           |
| 9   | Edit, recategorize, merge, split, remove      | §6.8 overrides; `mergeSuggestions`, `splitSuggestion`, `removeSuggestion`   | Tested end-to-end                                                                                                                           |
| 10  | Validate against known income and obligations | §6.7 V1–V7; income panel (ONB-12, ONB-15); bill suggestions (ONB-16)        | Take-home pay can be saved as a pay schedule when the user asks (ONB-15). An approved essential bill replaces that category in V2 (ONB-16). |
| 11  | Save through existing persistence services    | `complete_statement_onboarding` runs `save_setup_plan` (ONB-9)              | Tested end-to-end                                                                                                                           |
| 12  | Continue to goals and the dashboard           | Goals, Review, and Completion steps reused                                  | Tested end-to-end                                                                                                                           |

Privacy, correctness, and architecture items in the brief:

| Brief                                                        | Where                                                                              | Status            |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ----------------- |
| Statements never stored; parsed locally; never sent to AI    | `privacy-architecture.md` §3; D3                                                   | In place          |
| No financial records or file contents in logs                | ONB-0 logger and lint                                                              | In place          |
| Only normalized data, only after approval; imports deletable | D3, D7; `delete_import_batch`                                                      | Tested end-to-end |
| Temporary processing, backups, failure cleanup documented    | `privacy-architecture.md` §3, §7                                                   | Documented        |
| Transfers, card payments, savings moves are not spending     | ONB-5; criteria 2.12–2.16                                                          | Tested end-to-end |
| Refunds and reimbursements                                   | ONB-5, ONB-7                                                                       | Tested end-to-end |
| Incomplete months detected                                   | §6.3; criterion 2.20                                                               | Tested end-to-end |
| History is not presented as a safe future budget             | §6.6 wording; "Spending relied on credit" (V5)                                     | Tested end-to-end |
| Assumptions and confidence shown                             | Every suggestion (criterion 2.21)                                                  | Tested end-to-end |
| Explicit approval before persisting                          | Approval step; D4 acknowledgment                                                   | Tested end-to-end |
| One ingestion pipeline that Plaid can feed later             | §2; canonical `source`, `external_id`                                              | In place          |
| Recommendation logic apart from ingestion, persistence, UI   | `src/domain/plan-suggestions` is pure                                              | In place          |
| Reuse setup services and the bucket → goal model             | No new planning model (§0)                                                         | In place          |
| Recommended setup experience                                 | Flag is off in production; turning it on is the last task before the private alpha | Scheduled         |

### 11.2 Gaps and proposed decisions

| #   | Question                                                                | Recommendation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D8  | Is the take-home pay entered during onboarding saved as a pay schedule? | **Yes, when the user ticks "Save as my pay schedule"** (off by default). The income panel gains the payday fields `/paychecks` uses, validated by the same `payScheduleFormSchema`. It is saved through `PaySchedulesService` right after the plan commits. If that save fails, the plan stands and Completion says to add the schedule on Paychecks: the two are independent, so this needs no change to the atomic RPC.                                                                                                                                                                                                                                                               |
| D9  | Are recurring charges found in the statements offered as bills?         | **Yes, as suggestions the user ticks one by one**, all off by default, saved through `BillsService` after the commit, as in D8. Only monthly, quarterly, and annual series with a stable amount or a clear range are offered.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| D10 | Does Safe to Spend reserve a bill paid from a credit card?              | **No.** A card-paid bill is cash only when the card is paid, and the card's payment is already an obligation, so reserving both would count the money twice (`rules.md` Safe to spend and Bills #3). Safe to Spend reserves only bills paid from checking or cash. Implemented as ONB-18. **Amended 2026-10-22:** debts cannot be created until Phase 5, so no card's payment was reserved and card-paid bills were reserved nowhere. A card-paid bill is now reserved until an active debt on that card reserves its minimum payment; only then does the D10 rule apply. The amount is still withheld, so no user sees the line items yet. ONB-16 only labels the bill "Paid by card". |

### 11.3 Bills from recurring charges (D9)

Input: the recurring series from §6.4, each with its merchant, category, account, cadence, dates, and amounts.

1. **Offer** a series §6.4 detects whose cadence is monthly, quarterly, or annual; its occurrence and coverage rules apply unchanged. Weekly, biweekly, and semimonthly series are not offered as bills.
   - §6.4 holds amounts to ±5% (or $2) of the median, which leaves out utilities. For bill suggestions only, a **variable series** is also accepted: intervals that fit the cadence and amounts within ±40% of the median. It never feeds §6.6's fixed-amount rule.
2. **Name:** the merchant's display name.
3. **Due day:** the most recent occurrence's day of the month, labeled "Charged around the Nth — check your bill's due date". A posting date is not a due date.
4. **Amount:** fixed when every occurrence is the same to the cent. Otherwise variable, with the **largest** observed amount as the conservative estimate (`rules.md` Bills #5), and the range shown.
5. **Paid from:** the account the charges appeared on. A card-paid bill is labeled "Paid by card" (D10).
6. **Essential:** housing, utilities, insurance, debt, and childcare categories; everything else optional. The user can change it.
7. **Approval:** nothing is saved unless ticked. An approved bill is also an obligation in validation V2, replacing the essentials estimate for its category.

Test cases (unit, `src/domain/plan-suggestions`):

| #   | Case                                                     | Expected                                             |
| --- | -------------------------------------------------------- | ---------------------------------------------------- |
| B1  | Rent: $1,450.00 on the 1st, three months                 | Fixed monthly, due the 1st, essential                |
| B2  | Electric: $96.12, $131.40, $118.05 around the 20th       | A variable series: estimate $131.40, range shown     |
| B3  | A streaming charge on a credit card                      | Optional, paid from the card, labeled "Paid by card" |
| B4  | Two charges a year apart, within 13 months of statements | Annual, due month from the latest charge             |
| B5  | A weekly coffee habit                                    | Not offered                                          |
| B6  | Charges on the 31st, 30th, and 28th                      | Due day 31: the last day of shorter months           |
| B7  | One month of data                                        | Nothing offered (§6.4 needs 3 occurrences)           |
| B8  | A series the user excluded as a transfer or refund       | Not offered                                          |
| B9  | Nothing ticked                                           | No bill saved; the plan saves as before              |
| B10 | Amounts $40, $90, $41 (outside ±40%)                     | Not offered                                          |

### 11.4 Risks added by this review

- **Privacy:** none new. Bill names come from merchant names that the ledger already keeps; payday dates live in `paycheck_schedules` (Restricted). Nothing leaves the browser before approval.
- **Correctness:** a posting date read as a due date (labeled, editable); a seasonal bill underestimated by three months of history (labeled an estimate, with confidence); a card-paid bill counted twice (D10).
- **Security:** pay schedules and bills are written under RLS, and a bill's account is held to the user by a composite key. `paychecks` and `paycheck_allocations` get composite keys before the app writes them (`privacy-architecture.md` G17).

### 11.5 Tickets

| #      | Ticket                                                                                                                           | Depends on   | Done when                                                                                    |
| ------ | -------------------------------------------------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------- |
| ONB-15 | **Income → pay schedule** (D8): payday fields in the income panel; optional save after the commit.                               | D8           | Unit tests; the statement-onboarding e2e saves a schedule and `/paychecks` shows its paydays |
| ONB-16 | **Recurring charges → bills** (D9): `suggestBills`, a "Bills we found" panel, optional save; approved bills feed V2.             | D9, D10      | B1–B9; e2e: a ticked bill appears on `/bills`, an unticked one does not                      |
| ONB-17 | **Manual path next steps:** Completion links to Paychecks and Bills when neither exists.                                         | —            | Render test for both paths                                                                   |
| ONB-18 | **Card-paid bills in Safe to Spend** (D10): reserve a card-paid bill only until a debt reserves the card's payment. Implemented. | D10; Phase 4 | Unit test: a card-paid bill is reserved until a debt covers the card                         |

The statement path stays behind its flag until the last task before the private alpha. ONB-15 to ONB-17 follow marking paychecks received and assigning bills to paychecks in Phase 3. ONB-18 is implemented: Safe to Spend reserves a bill paid from checking or cash, and a card-paid bill until an active debt on that card reserves its payment.
