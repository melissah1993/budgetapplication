# Mission Control — Privacy-First Financial Data Architecture

Mission Control holds some of the most sensitive data a person has. This document sets how that data is collected, stored, processed, retained, and deleted, and draws the line between what the $2/month beta must have and what comes later.

Principle: **collect the least data that still gives a correct answer, keep it the shortest time that still lets the user verify it, and never let it leave the system by accident.**

`rules.md` (Security and privacy) holds the binding rules; this document explains them and records the design. Status per item lives in [mission-control-mvp-sprint-tracker.md](mission-control-mvp-sprint-tracker.md); acceptance criteria are in [beta-release-criteria.md](beta-release-criteria.md).

**Scope of this change:** documentation only. Nothing here implements Plaid, changes a schema, or changes a financial calculation.

---

## 0. Current state and gaps

First reviewed 2026-10-15. Reviewed again on 2026-10-20 against `main` plus PR #47 (recurring bills), after Phase 2 and pay schedules shipped; §10 traces each requirement in the brief to where it is met.

### Already in place

| Area                | What exists                                                                                                                                                                                                                                                                                                                         |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenant isolation    | RLS on every `public` table, four policies each, `SECURITY INVOKER` write functions. Composite tenant foreign keys on plan tables, transactions, imports, and a bill's payment account. CI fails if a table lacks RLS or grants (`scripts/schema-hardening.integration.sql`); every feature's SQL test includes cross-tenant cases. |
| Least privilege     | `anon` has no table privileges; `authenticated` has row DML on RLS tables only; the service-role key is server-only.                                                                                                                                                                                                                |
| Account identifiers | `financial_accounts.masked_identifier` is the only identifier column; there is no full account-number column.                                                                                                                                                                                                                       |
| Bank credentials    | None collected or stored anywhere.                                                                                                                                                                                                                                                                                                  |
| Statement files     | Never sent or stored. Files are read, mapped, deduplicated, and classified in the browser; only normalized rows reach the server, at approval, under a neutral label. `import_rows` is closed and `filename` must be null.                                                                                                          |
| Audit trail         | `audit_events` records archive, restore, goal status changes, imports, and every transaction correction (field names, ids, type and status names) — never amounts or descriptions.                                                                                                                                                  |
| Log redaction       | `src/lib/logger.ts` redacts by default in every environment; `console` is a lint error in application code; validation errors never echo values.                                                                                                                                                                                    |
| Import consent      | A "What we keep" consent step before any file is chosen during onboarding, and the same notice on the Imports page.                                                                                                                                                                                                                 |
| Imported data       | Duplicate detection, transfer and card-payment matching, audited corrections, and deleting a whole import (with an audit row that holds no amounts or descriptions).                                                                                                                                                                |
| Third parties       | No analytics, error-monitoring, or AI SDKs are installed. Unhandled errors are written to the app log as a route and an error name. No financial data leaves Supabase and Vercel.                                                                                                                                                   |
| User deletion       | Every user-owned table references `auth.users` with `ON DELETE CASCADE`, so deleting the auth user removes their rows.                                                                                                                                                                                                              |

### Gaps

| #   | Gap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Severity | Fixed in                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | `import_rows.raw_data` keeps every parsed CSV row (all columns, including any account numbers or names in the file) forever, committed or not.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | High     | Fixed (ONB-1): rows purged; the table accepts none                                                                                                                                       |
| G2  | The existing import service (`src/server/services/import-service.ts`) takes the whole file's text on the server and writes raw rows **before** the user confirms anything.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | High     | Fixed (ONB-1): the service is removed                                                                                                                                                    |
| G3  | `imported_files.filename` is stored verbatim; bank file names often contain names or account digits.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Medium   | Fixed (ONB-1): `filename` must be null                                                                                                                                                   |
| G4  | No cleanup of abandoned or failed imports.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Medium   | Fixed (ONB-1): nothing is staged                                                                                                                                                         |
| G5  | `safeLog` redacts by key name only, only in production, and misses email, name, token, password, and account fields. Nothing calls it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Medium   | Fixed (ONB-0)                                                                                                                                                                            |
| G6  | Export and account deletion are on Settings (2026-10-23).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | High     | Export: `rules.md` Security #8. Deletion: `rules.md` Security #10.                                                                                                                       |
| G7  | `account_deletions` keeps a hash, the time, and a reason after `audit_events` cascade (2026-10-23).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Medium   | Closed. `rules.md` Security #10.                                                                                                                                                         |
| G8  | Unhandled errors are reported as a route and an error name (2026-10-24). The message and the page contents are not included. A path the app does not serve is reported as `other`, and the browser reports only from a signed-in session.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Medium   | Closed. `rules.md` Security #17.                                                                                                                                                         |
| G9  | No consent step or plain-language notice for imports; no privacy policy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | High     | Partly fixed (ONB-10): consent and notice; policy and terms are published                                                                                                                |
| G10 | The canonical model has no `source` or external-id fields, so manual, CSV, and future Plaid records cannot be told apart or deduplicated against a provider's ids.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Medium   | Fixed (accounts, ONB-1)                                                                                                                                                                  |
| G11 | Responses carry a per-request content security policy (`frame-ancestors 'none'`, a script nonce) and `Referrer-Policy: no-referrer` (2026-10-24). Styles allow inline rules because Primer injects them. `rules.md` Security #20.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Medium   | Closed.                                                                                                                                                                                  |
| G12 | The developer `.env.local` holds the hosted project's service-role key, database password, and access token. A leaked laptop is a production breach.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | High     | Open. Staging and guards in place (2026-10-26); production keys still to rotate                                                                                                          |
| G13 | Backup retention and what deletion means for backups is undocumented.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Low      | This document (§7)                                                                                                                                                                       |
| G14 | The generic CSV parser imports Node's `crypto`, so it cannot run in the browser as §3 assumes; it also parses money with `parseFloat`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | High     | Fixed (ONB-2–4): browser-safe parser and hash; `parseFloat` is a lint error                                                                                                              |
| G15 | `transactions.account_id` and `bucket_id` are single-column foreign keys; a crafted insert can reference another tenant's id (foreign-key checks bypass RLS).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Medium   | Fixed (ONB-1)                                                                                                                                                                            |
| G16 | `categorization_rules.bucket_id` and `merchant_id` are single-column foreign keys, and neither `correct_transactions` nor `commit_import_batch` checks that a remembered rule's bucket is the caller's. A direct RPC call can save a rule that points at another user's bucket. Imports ignore such a rule (the server only applies the user's active buckets), so nothing is disclosed beyond whether an id exists.                                                                                                                                                                                                                                                                                                                                         | Medium   | Fixed (SEC-1): composite keys and a trigger                                                                                                                                              |
| G17 | Tables the app doesn't write yet still have single-column foreign keys to user-owned rows: ~~`paychecks.schedule_id`~~ (made composite when paychecks became writable, 2026-10-21); `paycheck_allocations` (paycheck, bill, bucket, goal, debt); `recurring_bills.bucket_id`; `budget_periods.paycheck_id`; ~~`debts.account_id`~~ (made composite when debts became writable, 2026-10-22); ~~`goals.linked_debt_id`~~ (made composite when debt-payoff goals began writing it, 2026-10-22); `goals.linked_account_id`; ~~`debt_promotions`~~ (made composite when promotional balances became writable, 2026-10-22); `debt_payments`, `goal_contributions`, `reimbursements`, and ~~`merchant_aliases`~~ (made composite with categorization rules, SEC-1). | Medium   | Rule: the migration that first lets the app write a table makes its keys composite. SEC-2 checks `scripts/tenant-fk-allowlist.integration.sql` (2026-10-23). That list may only shrink.  |
| G18 | A signed-in user can make 60 changes and send 10 error reports a minute (2026-10-24), counted in `rate_limit_windows` so every server instance shares the count. `rules.md` Security #21.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Low      | Closed.                                                                                                                                                                                  |
| G19 | Next.js 15.5.22 had published remote-code-execution advisories (image optimization, Windows hosts) and a server-action denial of service, and locked an image library (sharp) with known flaws (2026-10-29).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Critical | Fixed: Next 15.5.28, sharp 0.35.5 (override), image optimizer off; CI fails on a critical advisory. Next still pins postcss 8.4.31, which only processes the app's own CSS at build time |
| G20 | Zod 3 checks every entry of an over-long array and keeps an issue for each failure, so a crafted request could run the server out of memory (GHSA-mrhx-c7xc-m3w5).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | High     | Fixed: `boundedArray` refuses the length first. Upgrading to Zod 4.6.6 or later clears the advisory                                                                                      |
| G21 | Session cookies were readable by page scripts, so a script that got past the CSP could take the session.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Medium   | Fixed: http-only, Secure on Vercel (`rules.md` Security #22)                                                                                                                             |
| G22 | Sign-in runs on the server, so Supabase counts attempts against the server's address rather than the visitor's, and its per-address limit does not slow password guessing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Medium   | Open (operational): a Vercel firewall rate-limit rule on `POST /login`. Supabase's `Sb-Forwarded-For` header would also work, but needs a secret API key on the server                   |
| G23 | A direct sign-up request could set a 6-character password; the form asks for 8.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Low      | Fixed in code and `config.toml`; the hosted Auth minimum is set to 8 by hand                                                                                                             |

G12 needs no code: point local development at local Supabase, keep production secrets only in Vercel and GitHub environments, and rotate the service-role key and database password once they are off the laptop.

---

## 1. Financial data inventory and classification

**Classes**

- **Secret**: grants access to money or accounts. Never readable by the user's own session, never logged, encrypted at rest beyond the database's own encryption.
- **Restricted**: financial records about one person. User-scoped by RLS, never in logs, telemetry, or error reports, never sent to a third party except a contracted processor needed to run the service.
- **Confidential**: identity and account metadata. User-scoped; may appear in operational systems only as opaque ids.
- **Internal**: derived, non-identifying operational data.

| Data                                                     | Class          | Where                                             | Needed for                          |
| -------------------------------------------------------- | -------------- | ------------------------------------------------- | ----------------------------------- |
| Plaid access tokens, item ids (future)                   | Secret         | `private.plaid_items`, encrypted (§6)             | Fetching transactions               |
| Supabase service-role key, DB password, access tokens    | Secret         | Vercel / GitHub environment secrets only          | Server operations, migrations       |
| Bank login credentials                                   | **Never held** | —                                                 | —                                   |
| Full account and routing numbers                         | **Never held** | —                                                 | —                                   |
| Transactions: amount, date, description, raw description | Restricted     | `transactions`                                    | Every calculation; audit of imports |
| Account balances and snapshots                           | Restricted     | `financial_accounts`, `account_balance_snapshots` | Safe to Spend                       |
| Budgets, goals, debts, pay schedules, bills              | Restricted     | Plan and obligation tables                        | Planning and projections            |
| Merchant names and remembered rules (text patterns)      | Restricted     | `merchants`, `categorization_rules`               | Categorizing later imports          |
| Staged import rows                                       | Restricted     | Not written; legacy rows purged (§3)              | —                                   |
| Statement files (CSV or PDF)                             | Restricted     | **Not retained** (§3)                             | Parsing only                        |
| Email address                                            | Confidential   | `auth.users`                                      | Sign-in, required notices           |
| Account display name, institution, last four digits      | Confidential   | `financial_accounts`                              | Recognising accounts                |
| Display name, timezone                                   | Confidential   | `profiles`                                        | Greeting, month boundaries          |
| Audit events (ids and status names only)                 | Internal       | `audit_events`                                    | Accountability                      |
| Aggregate operational metrics with no user data          | Internal       | Hosting dashboards                                | Operating the service               |

---

## 2. Data minimization policy

1. **Never collect credentials.** Bank access goes through Plaid Link, which the user completes with Plaid directly. Mission Control receives only a public token, exchanges it server-side, and never sees a bank password.
2. **Keep the last four digits at most.** Store `masked_identifier` (last four) only, never a full account or routing number, from any source.
3. **Store records, not documents.** A statement is parsed into normalized transactions; the file is not kept (§3).
4. **Keep the original description, not the original row.** `rules.md` Transactions #11 requires a transaction's original imported description, so `transactions.raw_description` stays. The rest of the source row (other columns, balances, the file's account numbers, names) is not kept once the import is committed.
5. **Request the narrowest Plaid products.** `transactions` only for the beta proof of concept; never `auth` (account and routing numbers), `identity`, `assets`, or `investments` unless a later feature needs one and the user consents to it specifically.
6. **No financial data in operational systems.** Logs, error reports, analytics, and support tooling carry opaque ids, event names, and counts only.
7. **No third-party AI.** Statements, transactions, and balances are never sent to an AI service. A future AI feature needs its own design review, explicit consent, and a processor agreement.
8. **Derived over stored.** Projections and forecasts are computed on read and never persisted (`data-model.md` principle 9), which also means there is nothing extra to delete.
9. **Delete on request, and on schedule.** Staged imports, revoked tokens, and closed connections are purged on a timetable (§7), not kept "just in case".

---

## 3. Statement import lifecycle

### Beta: CSV

```text
Select file → parse in the browser → preview in the browser → user confirms
→ send normalized rows → validate → commit
```

1. **Select.** The user chooses a CSV in the browser. A short notice says what is kept: the transactions, not the file.
2. **Parse client-side.** The file is read and parsed in the browser. The file never leaves the device. (The existing generic parser cannot do this yet; it imports Node's `crypto` — G14.)
3. **Send normalized rows only.** The browser sends date, amount, description, and the columns the user mapped — not the file, not unmapped columns, and not the file name (a neutral label such as "Import of 14 Oct 2026" is stored instead; closes G3).
4. **Validate.** The server validates every row with Zod: real dates, integer cents within bounds, length-limited text. Invalid rows are reported, never coerced.
5. **No server staging.** The preview is computed in the browser, and the server receives rows once, at approval (`statement-onboarding.md` D3). Duplicate checks against the ledger before approval send dedup hashes only. `import_rows` is not written (closes G1 for new imports).
6. **Preview.** Duplicates, likely internal transfers, likely card payments, and category suggestions are shown for review. Nothing is in the ledger yet (`rules.md` Transactions #7).
7. **Confirm and commit.** The user approves. Transactions are created with `raw_description`, an import id, and `source = 'csv'`. An audit event records the import (ids and counts only).
8. **Nothing to purge.** No staged rows exist, and an abandoned preview never reached the server. Rows already in `import_rows` from before this change are purged by migration (closes G4).
9. **Correct.** Committed transactions stay editable; each correction writes an audit event (`rules.md` Transactions #12). A whole import can be deleted, with an audit record (`rules.md` Transactions #13); undo or restore is a later enhancement.

Statement-first onboarding uses this lifecycle and adds the plan to the same atomic commit: [statement-onboarding.md](statement-onboarding.md).

If client-side parsing proves impractical for a format, server-side parsing follows the PDF rules below.

### PDF (2026-10-25)

Built on the CSV lifecycle above, with the same "send normalized rows only" contract (`rules.md` Transactions #15):

- **Read in the browser.** pdf.js (Mozilla, `pdfjs-dist`) is loaded from this site only when a PDF is chosen, and parses in a worker this site serves (`worker-src 'self'`). It reads text only: no fonts are installed, no scripts or forms run, and nothing is fetched.
- **Into the CSV path.** The positioned text becomes a header and rows (`src/features/imports/pdf-statement-table.ts`), then the same column mapping, sample check, duplicate check, preview, and commit as a CSV. Rows are stored with `source = 'csv'`, which means "from a statement file" (`data-model.md`).
- **Refused, not uploaded.** A password-protected PDF, a scan with no text, more than 60 pages, or more than 10 MB gets a plain message. There is no server-side or OCR fallback.

If server-side processing ever becomes unavoidable: process in memory in the request; if a temporary file is unavoidable, write it to an ephemeral directory and remove it in a `finally` block on every path, including errors and timeouts. No object storage bucket holds statements, even briefly.

- Never send a statement to an AI or OCR service that is not a contracted processor; a third-party OCR provider needs its own review and explicit consent.
- PDF files and their text are never logged, and are never attached to error reports.

### Duplicates, transfers, corrections

Unchanged from the import pipeline in `architecture.md`. Dedup uses a hash of account, date, direction, amount, normalized description, and an occurrence ordinal within the statement, unique per user and account among rows that are not void (`data-model.md`, Imports). Plaid records dedup on the provider's transaction id instead (§5).

---

## 4. Plaid connection lifecycle

**Not in the beta.** The beta ships with manual accounts and CSV import. A Plaid **Sandbox** proof of concept is built only after the Phase 1 foundation is stable and the Phase 2 canonical schema exists, and live Plaid is never a dependency of the $2 beta.

```text
Consent screen → Plaid Link (user ↔ Plaid) → public token → server exchange
→ encrypted access token stored → accounts mapped → transactions synced
→ re-auth when needed → disconnect: /item/remove + token deleted
```

1. **Consent.** Before Plaid Link opens, a screen says which data is fetched (accounts, balances, transactions), how it is used, how long it is kept, and how to disconnect. Consent is recorded on the connection (`consented_products`, `consent_granted_at`).
2. **Link.** Plaid Link runs in the browser with a short-lived `link_token` created server-side for the signed-in user, scoped to `transactions` only. Credentials go to Plaid, never to Mission Control.
3. **Exchange.** The browser sends the `public_token` to a server action. The server exchanges it for an `access_token` and `item_id`, encrypts the token (§6), and writes it to `private.plaid_items`. The token is never returned to the browser, logged, or put in an error report.
4. **Map accounts.** Plaid accounts become `financial_accounts` rows with `source = 'plaid'`, the Plaid account id as `external_account_id`, and the last four digits only. The user chooses which accounts to include and assigns roles.
5. **Sync.** Server-side `/transactions/sync` with a stored cursor. Records land in the same `transactions` table as manual and CSV records (§5), deduplicated on the provider's transaction id; pending transactions are marked `pending` and replaced when they post.
6. **Webhooks.** A webhook route verifies Plaid's signature, then queues a sync for the item. It never echoes the payload into logs.
7. **Re-auth.** Login-required errors set the connection to `needs_reauth`; the user re-links through Plaid Link update mode. Old data stays.
8. **Disconnect.** The user disconnects; the server calls `/item/remove`, deletes the encrypted token and the `private.plaid_items` row in the same request, and marks the connection `revoked`. The user chooses whether to keep the imported transactions (default: keep, now as plain records) or delete them.
9. **Account deletion** runs disconnect for every connection first (§7).

**Least privilege in Plaid:** separate Sandbox, Development, and Production keys; the Production secret only in the production environment; webhook verification on; `transactions` as the only product requested.

---

## 5. Canonical transaction and account schema

Manual, CSV, and Plaid records share one model. The source of a record changes how it arrived, never how it is calculated. Planned additions (Phase 2), all additive:

### `financial_accounts`

| Column                | Type                  | Notes                                                                         |
| --------------------- | --------------------- | ----------------------------------------------------------------------------- |
| `source`              | `record_source` enum  | `manual`, `csv`, `plaid`. Default `manual`.                                   |
| `institution_name`    | text, nullable        | Display only.                                                                 |
| `connection_id`       | uuid, nullable        | → `bank_connections`; null for manual and CSV accounts.                       |
| `external_account_id` | text, nullable        | Provider's account id; unique per connection.                                 |
| `masked_identifier`   | text (exists)         | Last four digits at most. Validated on write.                                 |
| `balance_as_of`       | timestamptz, nullable | When `current_balance_cents` was last confirmed; feeds staleness.             |
| `role`                | enum                  | Spending, bills, reserve, savings, debt, external bill-pay (Phase 2 roadmap). |

### `transactions`

| Column            | Type                 | Notes                                                           |
| ----------------- | -------------------- | --------------------------------------------------------------- |
| `source`          | `record_source` enum | As above.                                                       |
| `external_id`     | text, nullable       | Provider's transaction id; unique per account. Plaid dedup key. |
| `import_id`       | uuid, nullable       | The CSV import it came from.                                    |
| `raw_description` | text (exists)        | Original description, kept per `rules.md` Transactions #11.     |
| `status`          | enum (exists)        | `pending` / `settled` / `void` / `pending_categorization`.      |
| `posted_on`       | date, nullable       | Bank posting date when it differs from `occurred_at`.           |

### `bank_connections` (new, user-visible, RLS)

`id`, `user_id`, `provider` (`plaid`), `institution_name`, `status` (`active`, `needs_reauth`, `revoked`), `consented_products text[]`, `consent_granted_at`, `last_synced_at`, `revoked_at`. No secrets.

### `private.plaid_items` (new, not user-visible)

`connection_id`, `item_id`, `access_token_ciphertext`, `key_id`, `sync_cursor`, `created_at`. In a schema not exposed through the Data API, with no grants to `anon` or `authenticated`. Only server code using the service role touches it.

---

## 6. Token storage and encryption strategy

**Decision for the proof of concept: application-level envelope encryption, key outside the database.**

- **Cipher:** AES-256-GCM with a random 96-bit nonce per token, through Node's `crypto`. The stored value is `version || key_id || nonce || ciphertext || tag`.
- **Key:** a 256-bit data-encryption key held only in the server environment (Vercel production env var, or a KMS-held key when available), never in the database, never `NEXT_PUBLIC_`.
- **Why not database-only encryption:** a database dump or backup alone must not yield usable tokens. With the key held elsewhere, a leaked backup holds only ciphertext. Supabase Vault is an acceptable alternative if a managed KMS is not available, since it also keeps the root key out of dumps.
- **Rotation:** `key_id` lets a new key encrypt new tokens while old ones still decrypt; a background job re-encrypts, then the old key is retired.
- **Access path:** one server module (`src/server/plaid/`) decrypts in memory just before a Plaid call. Nothing else imports it. Decrypted tokens are never cached, logged, serialized to the client, or attached to errors.
- **Revocation:** call `/item/remove`, then delete the row; a failed Plaid call still deletes the local token and retries the remote removal.
- **Other secrets** (service-role key, DB password, access tokens, the encryption key) live only in Vercel and GitHub environment secrets, are rotated on a calendar and after any suspected exposure, and are never in a developer's `.env.local` for production (G12).

---

## 7. Data deletion and retention strategy

| Data                                | Retention                                                                 |
| ----------------------------------- | ------------------------------------------------------------------------- |
| Statement files                     | Not retained. Parsed in the browser or in memory only.                    |
| Staged import rows                  | None: the preview stays in the browser, and legacy rows are purged.       |
| Transactions, accounts, plan, goals | Until the user deletes them or their account.                             |
| Plaid tokens                        | Until disconnect, re-link, or account deletion; deleted immediately then. |
| Revoked `bank_connections` metadata | 90 days, then deleted.                                                    |
| Audit events                        | Until account deletion (see below).                                       |
| Application logs                    | Hosting provider default (no financial data in them by policy).           |
| Database backups                    | Provider schedule (see limitations).                                      |

**Export.** A user-initiated zip, `mission-control-export.zip`, generated on request and sent on the response. It is not stored (`rules.md` Security #8). `export.json` is the complete copy: `format` `mission-control-export`, `version` 1, `exportedOn` in UTC, `money` set to `integer cents`, and `tables` with one array per user-owned table. `csv/<table>.csv` is the same rows for a spreadsheet. An empty table is `[]` in JSON and an empty CSV. Cells that start with `=`, `+`, `-`, `@`, a tab, or a carriage return are prefixed with a single quote. Reading uses the signed-in client, paged past the 1,000-row API cap. More than 100,000 rows in one table fails the download rather than sending a partial file.

**Account deletion.** The user confirms by re-entering their password (`rules.md` Security #9 and #10).

1. The password is checked inside `delete_own_account`. A wrong password deletes nothing and adds one to a failed-attempt count in `account_deletion_attempts`. Five failures in 15 minutes refuse deletion, even with the right password, until the window ends. The function runs with an empty `search_path` and qualifies every name.
2. There is no bank connection to disconnect yet. A future connection row has to reference `auth.users` with `ON DELETE CASCADE`. Revoking a provider token is the Plaid step, which is not built.
3. A row is written to `account_deletions` with no foreign key to the user: the SHA-256 hex of the user id, the time, and the reason code `user_requested`. The table has no other columns (closes G7).
4. The auth user is deleted in the same transaction. `ON DELETE CASCADE` removes every user-owned row, including `audit_events`.
5. The user is signed out and shown a confirmation on the sign-in page. No email is sent: the app has no mail sender of its own, and the confirmation needs none.

**Backup limitations** (to state plainly in the privacy policy). Supabase keeps database backups on its own schedule: daily backups for a set number of days on paid plans, or point-in-time recovery if enabled. Deleted data stays in those backups until they age out, and cannot be removed from them selectively. Backups are encrypted, access-controlled by the provider, and used only for disaster recovery. A restore from backup re-applies pending deletions before the service reopens. Check the exact retention window on the project's plan and keep this document and the policy in step with it.

---

## 8. Security threat model

| Threat                                                         | Mitigation                                                                                                                                                               | Status           |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| One user reads or edits another's data                         | RLS on every table, composite tenant keys, `SECURITY INVOKER` functions, cross-tenant tests in CI and end-to-end                                                         | In place         |
| A signed-in user calls the Data API directly to bypass the app | RLS and grants are the boundary, not the UI; table constraints and function checks repeat the rules                                                                      | In place         |
| Plaid token theft from a database dump or backup               | Envelope encryption with the key outside the database (§6)                                                                                                               | Designed         |
| Token or financial data leaks through logs or error reports    | Redact by default; scrub before monitoring; `console` is a lint error                                                                                                    | In place         |
| Leaked service-role key                                        | Server-only, environment secrets only, rotation; never on developer machines for production                                                                              | Gap (G12)        |
| Statement retained or exposed after import                     | Client-side parsing, no file storage, nothing staged, legacy rows purged                                                                                                 | In place (ONB-1) |
| A row references another user's row through a foreign key      | Composite tenant keys; ownership checks in write functions; cross-tenant cases in every SQL test                                                                         | Partly (G17)     |
| Malicious CSV (formula injection, oversized, malformed)        | Size and row limits, Zod validation, text never evaluated; exports prefix cells that start with `=`, `+`, `-`, `@`, a tab, or a carriage return                          | In place         |
| Open redirect after sign-in or email confirmation              | Same-site path check on every redirect                                                                                                                                   | In place         |
| Account takeover                                               | Supabase Auth, email confirmation, an 8-character minimum, a recent sign-in to change a password; MFA post-beta. Per-visitor sign-in limits need the firewall rule (G22) | Partly           |
| Forged Plaid webhooks                                          | Verify Plaid's signature and the item belongs to a connection; idempotent sync                                                                                           | Designed         |
| Cross-site scripting stealing session data                     | React escaping, no `dangerouslySetInnerHTML`, a nonce CSP with `strict-dynamic`, http-only session cookies (G21)                                                         | In place         |
| Clickjacking                                                   | `frame-ancestors 'none'`                                                                                                                                                 | In place         |
| Supply-chain compromise                                        | Lockfile, pinned CI tool versions, dependency review before adding SDKs; CI fails on a critical advisory (G19)                                                           | Partly           |
| Resource abuse by a signed-in user                             | Body-size and row limits on imports; arrays refused by length first (G20); rate limits on write actions and the export                                                   | In place         |
| Insider or support access                                      | No support tooling reads financial tables; production access limited to the owner; audit of admin actions                                                                | Policy           |
| Data sent to third parties (AI, analytics)                     | None installed; rules forbid it without review and consent                                                                                                               | In place         |

---

## 9. Beta versus post-beta boundaries

| Capability                                                   | Beta ($2/month)                                                 | Post-beta                             |
| ------------------------------------------------------------ | --------------------------------------------------------------- | ------------------------------------- |
| Manual accounts and transactions                             | Yes                                                             |                                       |
| CSV import with client-side parsing, preview, confirm, purge | Yes                                                             |                                       |
| Canonical schema with `source` / `external_id` fields        | Yes                                                             |                                       |
| Import consent notice                                        | Yes                                                             |                                       |
| Log redaction and scrubbed error monitoring                  | Yes                                                             |                                       |
| Data export and account deletion                             | Yes                                                             |                                       |
| Privacy policy with backup limitations                       | Yes                                                             |                                       |
| Security headers                                             | Yes                                                             |                                       |
| Plaid Sandbox proof of concept                               | Optional, off the critical path, after the foundation is stable |                                       |
| Live Plaid connectivity                                      |                                                                 | Yes                                   |
| PDF statement import, read in the browser                    | Yes (behind the statement onboarding switch, like CSV)          |                                       |
| Delete an entire import                                      | Yes                                                             |                                       |
| Undo or restore a deleted import                             |                                                                 | Yes                                   |
| MFA                                                          |                                                                 | Yes                                   |
| Any AI processing of financial data                          |                                                                 | Only after its own review and consent |

---

## 10. Requirements traceability (2026-10-20)

The privacy-first brief, item by item. "Beta" items are on the beta's critical path; "Post-beta" items are designed here and built later.

### Bank connectivity

| Requirement                                                      | Where                             | Status                           |
| ---------------------------------------------------------------- | --------------------------------- | -------------------------------- |
| Plan for Plaid through Plaid Link                                | §4                                | Designed; post-beta              |
| Never collect or store bank credentials                          | §2.1, §4.2                        | In place (nothing collects them) |
| Access tokens encrypted, server-side, apart from user tables     | §5 `private.plaid_items`, §6      | Designed                         |
| Least-privilege products                                         | §2.5, §4                          | Designed (`transactions` only)   |
| Revoke connections and remove tokens                             | §4.8, §6, §7                      | Designed                         |
| Tokens never in logs, client responses, or analytics             | §4.3, §6                          | Designed; logger redacts tokens  |
| Manual and Plaid records share one canonical model               | §5; `source`, `external_id` exist | In place                         |
| Sandbox proof of concept only once the plan foundation is stable | §4; tracker, Post-beta            | Not started (by design)          |
| Live Plaid is not a beta dependency                              | §4, §9; tracker                   | Decided                          |

### Statement imports

| Requirement                                                    | Where                                                    | Status                                                  |
| -------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------- |
| CSV import in the beta                                         | §3; ONB-2 to ONB-14                                      | Tested end-to-end (behind a flag)                       |
| PDF import                                                     | §3 "PDF"                                                 | Built and unit-tested; end-to-end in CI (behind a flag) |
| Never retain original statements                               | §3, §7                                                   | In place                                                |
| Parse on the client where feasible                             | §3; `src/lib/csv`, `src/lib/pdf`, `src/domain/ingestion` | In place                                                |
| Ephemeral server processing with guaranteed cleanup, if needed | §3 "PDF"                                                 | Designed (neither CSV nor PDF needs it)                 |
| No file contents in logs; no statements to AI                  | §2.6, §2.7; lint and logger                              | In place                                                |
| Validate, and require confirmation before committing           | §3.4–3.7; ONB-9                                          | In place                                                |
| Store only normalized records                                  | §2.3, §2.4                                               | In place                                                |
| Duplicates, transfer matching, corrections                     | §3; ONB-4, ONB-5; ledger corrections                     | Tested end-to-end                                       |

### Data security

| Requirement                                            | Where                       | Status                                             |
| ------------------------------------------------------ | --------------------------- | -------------------------------------------------- |
| Row-level security and tenant isolation                | §0, §8                      | In place; G17 open                                 |
| Encrypt credentials and secrets                        | §6                          | Designed; G12 is operational                       |
| Retention and deletion policies                        | §7                          | Designed; deletion is Phase 6                      |
| Minimize identifiers and personal data                 | §2.2; last four digits only | In place                                           |
| Disconnect, export, and account deletion               | §4.8, §7                    | Phase 6 (export, deletion); post-beta (disconnect) |
| No financial data in telemetry, logs, or error reports | §2.6, §8                    | In place (G8)                                      |
| Document backup retention and deletion limits          | §7 "Backup limitations"     | Documented; goes in the Phase 6 privacy policy     |
| Clear consent for bank connections and imports         | §4.1; ONB-10 consent step   | Imports in place; bank consent designed            |

### Required deliverables

| Deliverable                                 | Section |
| ------------------------------------------- | ------- |
| Financial data inventory and classification | §1      |
| Data minimization policy                    | §2      |
| Statement import lifecycle                  | §3      |
| Plaid connection lifecycle                  | §4      |
| Canonical transaction and account schema    | §5      |
| Token storage and encryption strategy       | §6      |
| Data deletion and retention strategy        | §7      |
| Security threat model                       | §8      |
| Beta versus post-beta boundaries            | §9      |
