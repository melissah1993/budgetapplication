# Sprint 1B — Implementation Plan

Execution plan for the findings in [sprint-1b-review.md](sprint-1b-review.md). Every open finding — Blocker through Low — is assigned to a ticket below.

> **Status (2026-10-14).** All thirteen tickets are implemented. Ticket 13's end-to-end flow runs in CI against local Supabase. Per-ticket status is in [mission-control-mvp-sprint-tracker.md](mission-control-mvp-sprint-tracker.md). Seven things differ from the text below:
>
> - Tickets 4, 5, and 12 landed together in one pull request at the owner's direction, not one PR each.
> - Ticket 5's function is `save_setup_plan(p_plan jsonb, p_year integer, p_month integer)`. The month is passed in so that setup and every read share one definition of "current month" (the user's timezone). Setup archives the signup starter buckets instead of deleting them, which is the change Ticket 8 asked for.
> - Ticket 6 goes one step past documenting the convention: goal amounts are a tagged type in application code, so a debt balance cannot be read as a savings target. `is_emergency` is derived by a trigger rather than a generated column, so that code deployed before the migration keeps working.
> - Tickets 7–8 add a Restore action for archived buckets, which the text below does not mention; without it an archive could not be undone and there is no delete. Editing a bucket's monthly amount sets both the recurring default and the current month.
> - Tickets 9–10 add "Mark complete" and "Reactivate" beside pause and archive, and completing or archiving a goal releases its funding bucket (the bucket stays in the plan). A goal's kind — savings or debt — cannot be changed on edit. Status badges keep the app's existing "On track" / "Off track" wording.
> - Ticket 11's result has explicit states for a target date that has passed or is less than a month away, rather than a monthly amount.
> - Ticket 12 gates Safe to Spend on three inputs — a spendable account, an upcoming paycheck, and a recurring bill — rather than the two listed below. This is recorded as `rules.md` Safe to spend #8.

Read [sprint-1b-review.md](sprint-1b-review.md) first. This document gives the sequence, the acceptance criteria, and the boundaries; the review gives the reasoning. Do not re-derive a decision the review already made.

---

## Before you start

Read all files in `docs/`, per `CLAUDE.md`. In particular: `rules.md`, `financial-domain.md`, `architecture.md`, `data-model.md`, `ui-tracking.md`.

### Source-of-truth ordering

When documents disagree, resolve in this order:

1. `rules.md` and `financial-domain.md` — product and calculation rules
2. `data-model.md` and `architecture.md` — entity catalog and layer boundaries
3. `supabase/migrations/` — the actual Postgres schema
4. `mission-control-mvp-sprint-tracker.md` — working roadmap, **not** authoritative for rules

The tracker is a checklist, not a rulebook. Where it conflicts with `rules.md`, `rules.md` wins and the tracker gets corrected. See Ticket 1.

### Ground rules

- **Do not silently change a documented rule.** If implementation requires a rule change, propose it and update the doc in the same PR.
- **Money is `bigint` cents** in domain code; serialize to string at UI/API boundaries. Never floats.
- **Domain functions are pure**: no imports from `src/app`, `src/features`, `src/server`, or `src/lib/supabase`, and no wall-clock reads — dates come in as explicit inputs.
- **Components never query Supabase.** Route through `src/server/repositories/` then `src/server/services/`.
- **Server actions authenticate, validate with Zod, and delegate.** No Supabase queries in `src/server/actions/`.
- **No real financial data** in fixtures, tests, screenshots, logs, or commit messages.
- **Never log** transaction descriptions, balances, account identifiers, or CSV contents.
- **Projections are labeled.** Use "projected", "planned", "estimated". Never state a derived value as certainty.

### Pre-flight, before calling any ticket done

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm format:check
```

Run `pnpm build` additionally for any ticket touching routing, config, or dependencies. Run `pnpm supabase:start && pnpm db:reset` for any ticket with a migration — a migration that has not been applied to an empty database has not been tested.

If `pnpm format:check` suddenly flags a large fraction of the repo, that is a line-ending mismatch, not real drift. Confirm with `git diff --ignore-space-at-eol` before running `pnpm format` broadly.

### One ticket, one PR

Each ticket below is a separate pull request. Do not batch them. Tickets 1–5 are strictly ordered; 6–13 may be parallelized where noted. State in each PR description which findings it closes.

---

## Ticket 1 — Reconcile scope and documentation

**Closes:** F0 (Blocker), F17 (Medium), F20 (Low)
**Type:** Docs only. No code, no migrations.

This unblocks everything else. Do it first and merge it before writing any code.

### F0 — Remove debt forecasting from Sprint 1B

`mission-control-mvp-sprint-tracker.md` lists four Sprint 1B items that contradict `rules.md`:

- "Add debt-specific goal fields: balance, APR, minimum payment"
- "Account for interest in debt payoff forecasts"
- "Support editable/changing APRs"
- "Show estimated monthly and total remaining interest"

`rules.md` Savings and goals #14 defers debt-goal forecasting until rate history and the debt optimizer ship. `data-model.md` targets `debt_rate_history` at the Sprint 7 debt engine. The tracker's own Sprint 7 already lists "APR and rate history".

**Do:** move those four items from the Sprint 1B section to Sprint 7 in the tracker. Add a one-line note under Sprint 1B: `Debt-goal forecasting deferred to Sprint 7 per rules.md Savings and goals #14 — 1B shows linkage and funded amount only.`

**Do not** implement debt forecasting, add APR/balance/minimum-payment columns to `goals`, or approximate a payoff date without interest. An interest-free payoff date is a wrong number, not a rough one — the tracker's own Product Rule #9 forbids it.

### F17 — Document the `goals` domain subdomain

`src/domain/goals/` exists on `main` but is absent from the permitted subdomain list in `CLAUDE.md` and from the financial-engine module listing in `architecture.md`.

**Do:** add `goals/` to the subdomain list in `CLAUDE.md`, and add the module block to `architecture.md`:

```text
goals/
  bucket-goal-compatibility.ts
  goal-trajectory.ts
  resolve-goal-commitments.ts
  required-monthly-allocation.ts
```

### F20 — Get the docs into source control

- `docs/mission-control-mvp-sprint-tracker.md` is untracked. Commit it.
- `docs/user-stories.md` is cited as authoritative but exists only on branch `v0/mission-control-budget-management-bcb8fe05`. Cherry-pick it onto `main`.
- `docs/sprint_1.md` and `docs/sprints.md` are sitting deleted in a stash. Either apply the stash or drop it — decide, do not leave it.

### Acceptance

- All four debt items appear under Sprint 7, not Sprint 1B.
- `CLAUDE.md` and `architecture.md` both list `goals/`.
- `git status` shows no untracked files under `docs/`.
- `docs/user-stories.md` is reachable from `main`.

---

## Ticket 2 — Schema hardening

**Closes:** F9 (High), F10 (High), F12 (High), F19 (Low)
**Migrations:** four files, forward-only, one concern each.

Order matters: the composite keys must land before anything relies on them.

### Migration A — `budget_periods_unique_monthly` (F10)

```sql
CREATE UNIQUE INDEX budget_periods_user_month_key
  ON public.budget_periods (user_id, year, month)
  WHERE period_type = 'monthly';
```

Without this, two monthly periods for the same month make `getCurrentMonthlyPeriod`'s `.maybeSingle()` throw permanently for that user, with no in-app recovery.

### Migration B — `goals_target_cents_nonnegative` (F12)

Drop the inherited `CHECK (target_cents > 0)` and replace with `>= 0`. A cleared debt and a not-yet-decided target are both legitimate, and the current constraint surfaces as the opaque "Could not save your goals."

### Migration C — `tenant_composite_keys` (F9)

RLS constrains the row you write, not the row it points at. Today a bucket owned by user A can reference user B's goal.

```sql
ALTER TABLE public.goals            ADD CONSTRAINT goals_user_id_id_key            UNIQUE (user_id, id);
ALTER TABLE public.budget_buckets   ADD CONSTRAINT budget_buckets_user_id_id_key   UNIQUE (user_id, id);
ALTER TABLE public.budget_periods   ADD CONSTRAINT budget_periods_user_id_id_key   UNIQUE (user_id, id);
```

Then drop and recreate as composite:

- `budget_buckets.funded_goal_id` → `FOREIGN KEY (user_id, funded_goal_id) REFERENCES goals (user_id, id) ON DELETE SET NULL`
- `budget_bucket_targets.bucket_id` → `FOREIGN KEY (user_id, bucket_id) REFERENCES budget_buckets (user_id, id) ON DELETE CASCADE`
- `budget_bucket_targets.period_id` → `FOREIGN KEY (user_id, period_id) REFERENCES budget_periods (user_id, id) ON DELETE CASCADE`

Preserve the existing `ON DELETE` behavior exactly as listed — do not change cascade semantics while changing the key shape.

### Migration D — `rename_goal_policies` (F19)

The policies survived the `savings_goals → goals` rename but kept the old names. Rename `savings_goals_select` / `_insert` / `_update` / `_delete` to `goals_*`. Cosmetic, but it is what makes RLS coverage auditable at a glance.

### Also in this ticket

Add an integration test asserting every user-owned table has all four policies, so coverage is machine-verified rather than eyeballed.

### Acceptance

- `pnpm db:reset` applies all migrations to an empty database.
- `pnpm db:types` regenerates `src/types/database.ts` with no unrelated diff.
- Integration test: inserting a `budget_buckets` row whose `funded_goal_id` belongs to another user is rejected by the database, not just by application code.
- Integration test: a second `budget_periods` row for the same user/year/month is rejected.
- Integration test: a goal with `target_cents = 0` inserts successfully.
- Integration test: four policies exist per user-owned table.

---

## Ticket 3 — Fix the index-zip in setup

**Closes:** F8 (High)
**Files:** `src/server/actions/setup.ts`

`setup.ts:221` builds target rows as `insertedBuckets.map((row, i) => ({ bucketId: row.id, plannedCents: plan.buckets[i]... }))`. SQL does not guarantee `RETURNING` preserves `VALUES` order. If it ever reorders, the Housing target lands on Dining — silently, no error, wrong money on the wrong category.

The comment at `setup.ts:150` already identifies this hazard and solves it for goals by generating UUIDs client-side. Apply the identical fix to buckets.

**Do:** generate bucket UUIDs with `crypto.randomUUID()` before insert, key the target rows off those ids, and delete the positional `map((row, i) => ...)`.

**Acceptance**

- No `RETURNING` result is zipped to an input array by position anywhere in `setup.ts`.
- Unit or service test with a fake repository that returns inserted buckets in reversed order still produces correctly paired targets. This test is the point of the ticket — write it first and watch it fail.

---

## Ticket 4 — Recurring plan defaults

**Closes:** F4 (Blocker), F16 (Medium)

This is the ticket that stops every user's plan from vanishing on the first of the month. Today the plan exists only in the `budget_periods` row that setup created; the next month has no period, so the Budgets tab is empty and every linked goal's recurring commitment resolves to zero and flips to `off_track`.

### Migration E — `budget_buckets_plan_defaults` (F4)

```sql
ALTER TABLE public.budget_buckets
  ADD COLUMN default_monthly_target_cents BIGINT NOT NULL DEFAULT 0
    CHECK (default_monthly_target_cents >= 0),
  ADD COLUMN default_cap_type public.cap_type NOT NULL DEFAULT 'none',
  ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN archived_at TIMESTAMPTZ;
```

Backfill `default_monthly_target_cents` and `default_cap_type` from each bucket's target row in the most recent period, so existing users keep their plan.

### Migration F — `budget_buckets_name_unique_active` (F16)

Replace `UNIQUE (user_id, name)` with a partial unique index over active rows only. Archiving "Travel" must not permanently reserve the name and produce a raw `23505` when the user re-adds it.

### Domain — `src/domain/budgets/resolve-effective-target.ts`

Pure function. Effective target for a bucket in a period = **the period's target row if one exists, otherwise the bucket default**.

An explicit `0` in a period row is a real user choice and must **not** fall through to the bucket default. Test that case specifically.

### Service — `ensureMonthlyPeriod`

Materializes the period for a given month and snapshots the bucket defaults into target rows on first read. Upsert on the `(user_id, year, month)` key from Ticket 2 rather than select-then-insert.

### Docs

Add the precedence rule to `data-model.md` under the bucket section. An undocumented two-source rule is worse than either source alone.

### Acceptance

- Service test: a bucket with no target row in the current period resolves to its default, not to zero.
- Service test: a bucket with a `planned_cents = 0` target row resolves to zero, not to its default.
- Service test: reading the Budgets tab for a month with no period creates the period and its target rows, once.
- Service test: a goal funded by a bucket with no target row for the current month is **on track**, not `off_track` — the F4 regression test.
- `data-model.md` states the precedence rule.

---

## Ticket 5 — Atomic setup and input validation

**Closes:** F5 (Blocker), F11 (High)

### F5 — One transaction

`saveSetupPlan` performs six dependent writes with no transaction: delete seeded buckets, create period, insert goals, insert buckets, insert targets, set `onboarded_at`. A failure between any two leaves the user with a broken plan, and a retry after the goals insert duplicates every goal permanently. The compensating goal-delete is a hand-rolled rollback that can itself fail and does not cover the deleted buckets.

**Do:** create `public.save_setup_plan(p_plan jsonb)` as a `plpgsql` function declared **`SECURITY INVOKER`**, and call it via `supabase.rpc()`.

`SECURITY DEFINER` is forbidden here — a definer-rights function accepting a user-supplied `jsonb` plan is a privilege-escalation surface. RLS must still apply inside the function.

Set `onboarded_at` inside the same function, so a plan without the flag or a flag without a plan is unrepresentable. Reduce `saveSetupPlan` to: authenticate → validate → call RPC → map errors.

Two other operations need the same atomicity, though they belong to later tickets — note them now so they are not forgotten:

- Creating a bucket together with its first target row (Ticket 8). A bucket with no target contributes zero and instantly marks its goal off-track.
- Relinking a goal's funding bucket (Ticket 10). Clear-then-set must be atomic, or the unique index rejects the second write and strands the goal unfunded.

### F11 — Zod at the boundary

`saveSetupPlan` currently writes client input unvalidated. A server action is a public HTTP endpoint; the wizard's UI constraints are not enforcement.

Define the payload schema in `src/lib/validation/finance.ts` and parse at the top of the action:

- bounded array lengths for buckets and goals
- trimmed names, min 1, max 120
- non-negative integer cents with a sane ceiling
- ISO `YYYY-MM-DD` for `targetDate`, or null
- enum membership for bucket type, goal type, priority, limit mode

Reject with a field-level error. Do not coerce — `dollarsToCents` turning bad input into a real `$0` plan is worse than an error.

### Acceptance

- `saveSetupPlan` contains no direct `supabase.from(...)` calls.
- The function is `SECURITY INVOKER`. Grep the migration to confirm.
- Integration test: two concurrent `save_setup_plan` calls produce one plan and no duplicate goals.
- Integration test: a forced failure mid-plan leaves zero buckets, zero goals, and `onboarded_at` null — nothing partially written.
- Unit test: each invalid payload shape returns a field-level error and writes nothing.

---

## Ticket 6 — Goal amount semantics

**Closes:** F14 (Medium), F15 (Medium), F18 (Medium)
**Type:** Mostly docs plus one small migration. Can run in parallel with Ticket 7.

### F14 — Name the authority for funded amount

`goals.current_cents` is written by setup; `goal_contributions` exists as a parallel ledger with no trigger, no rollup, and no reconciliation. Whichever a future reader picks, the other is silently wrong.

**Do:** record in `data-model.md` that `goals.current_cents` is the authoritative funded amount for Sprint 1B, and that `goal_contributions` is **not yet wired**. Note the migration path: when the ledger activates alongside paycheck allocations, `current_cents` becomes a maintained rollup of opening balance plus contributions, updated only by the service that writes contributions.

**Do not** switch goal progress to derive from `goal_contributions` — every goal created in setup would instantly read `$0` funded.

### F15 — Document the debt-goal convention

Setup writes debt goals as `target_cents = current balance` and `current_cents = 0`. So "target" means _the amount to eliminate_ for debt and _the amount to accumulate_ for savings. Nothing records this.

**Do:**

- Document it in `data-model.md` as an explicit interim, with its expiry stated: when `debts` is populated in Sprint 7, backfill `goals.linked_debt_id` and read the balance from the debt row.
- In the UI, label the debt-goal amount **Starting balance**, not "Target".
- Never add balance, APR, or minimum-payment columns to `goals`.

### F18 — Collapse the duplicated emergency flag

`goals.is_emergency` duplicates `goal_type = 'emergency_fund'`, and setup writes both. Once goals are editable, changing the type updates one and not the other, and safe-to-spend's emergency exclusion reads the stale copy.

**Do:** make `is_emergency` a generated column over `goal_type = 'emergency_fund'`, or stop writing it and mark it deprecated in `data-model.md`. Pick one; do not leave two hand-maintained copies of one fact.

### Acceptance

- `data-model.md` states the funded-amount authority, the debt-goal interim convention with its expiry, and the `is_emergency` decision.
- If generated: changing `goal_type` away from `emergency_fund` flips `is_emergency` automatically. Test it.
- No new columns on `goals` for balance, APR, or minimum payment.

---

## Ticket 7 — Budgets tab, read-only

**Closes:** none directly; delivers the sprint's stated surface.
**Depends on:** Tickets 2 and 4.

Replace the `MissionPanel` placeholder at `src/app/(protected)/budgets/page.tsx` with a real read of persisted buckets.

### Show

- Active buckets, ordered by `sort_order` then name
- Derived **purpose** and **spending classification** (see below)
- Planned monthly amount (the effective target from Ticket 4)
- Cap type
- Funded goal, where linked

### Derive purpose and classification — do not migrate the enum

The tracker asks to "separate bucket purpose from spending classification". Satisfy it in the feature DTO, not in the database. `bucket_type` already encodes both:

| `bucket_type`   | purpose  | spendingClassification |
| --------------- | -------- | ---------------------- |
| `essential`     | spending | essential              |
| `discretionary` | spending | discretionary          |
| `savings`       | savings  | —                      |
| `goal`          | savings  | —                      |
| `debt`          | debt     | —                      |

Put the mapping in `src/features/budgets/`. The enum is referenced by `transactions`, `categorization_rules`, `budget_bucket_targets`, and live domain code — migrating it is a multi-table change with a rules rewrite attached, and it buys nothing the mapping does not.

### Do not

- Invent "spent" or "remaining" values. There are no transactions until Sprint 3. Show **Planned** only.
- Hard-code bucket names anywhere.

### Acceptance

- Buckets created in setup appear on the tab with the same targets. No separate budget model.
- Required states implemented per `ui-tracking.md` Bucket Manager: populated, empty, inactive, loading, error.
- Keyboard navigation, visible focus, semantic headings, labeled controls.
- No component queries Supabase directly.

---

## Ticket 8 — Budgets tab, mutations

**Closes:** F13 (High)
**Depends on:** Ticket 7.

Create, rename, adjust monthly target, change type, archive. Server actions over `BudgetsService`; Zod on every payload.

### F13 — Archive only, no delete

`transactions.bucket_id`, `categorization_rules.bucket_id`, and `recurring_bills.bucket_id` are all `ON DELETE SET NULL`. A delete control would let one click strip the bucket assignment from every historical transaction and every learned rule, with no audit trail and no undo.

**Do:**

- Ship **no destructive delete** in the UI or the service.
- Archive sets `archived_at` and `is_active = false`, and writes an `audit_events` row.
- Change setup to deactivate unchosen seeded buckets rather than `DELETE FROM budget_buckets WHERE user_id = ...`. That statement is safe today only because `onboarded_at` gates it; do not leave it as a trap.

### Archiving a bucket that funds a goal (F11 in the review's semantics table)

Archiving removes the funding, not the intention:

- Warn before completing, naming the goal that will lose its funding.
- Clear `funded_goal_id`.
- Leave the goal `active` — never auto-pause it.
- Write the audit event.

Silently keeping the last-known forecast is the worst option: it looks fine while nothing is being funded.

### Changing bucket type

Re-validate the funding link against the merged next state. `BudgetsService.updateBucket` already does this — keep the pattern. Reject a type change that invalidates an existing link with a message naming the goal, or require an explicit unlink in the same transaction.

### Bucket creation is transactional

Create the bucket and its first target row together (see Ticket 5). A bucket with no target contributes zero and instantly marks its goal off-track.

### Acceptance

- No delete control exists.
- Archiving a funding bucket clears the link, writes an audit event, leaves the goal active, and warned first.
- Changing a `savings` bucket to `discretionary` while it funds a goal is rejected with the goal named.
- Creating a bucket always produces a target row.
- Editing a bucket's monthly target changes the linked goal's forecast on next read, with no cache to invalidate.

---

## Ticket 9 — Goals tab, read-only

**Depends on:** Tickets 4 and 6. May run in parallel with Ticket 7.

Replace the placeholder at `src/app/(protected)/goals/page.tsx`.

### Show

- Goals with name, type, priority, status
- Progress from `current_cents` / `target_cents`
- The linked funding bucket **and its current monthly allocation**
- Trajectory for non-debt goals: projected completion date, on/off trajectory, months remaining
- Assumptions, exposed on demand — every projection states its inputs

### Two service-level guards

Both belong in `GoalsService`, not in the domain:

- Debt-purpose goals short-circuit to `{ status: 'unavailable', reason: 'Debt forecasting requires APR history' }` **without calling the projector**, per `rules.md` Savings #14.
- Goals whose funding bucket is archived or missing return `unavailable` with a _different_ reason, so the UI distinguishes "not yet supported" from "you removed the funding".

### Language

Use `ui-tracking.md`'s plain financial language for numbers and states: "Projected completion", "On trajectory", "Off trajectory", "No funding source". Themed language is for empty states and completion moments, not for financial values.

Never present a projection as certainty.

### Acceptance

- Goals created in setup appear with their linked bucket and that bucket's monthly amount.
- A non-debt goal shows a projected completion date and trajectory status.
- A debt goal shows "Forecast unavailable — debt projections require APR history".
- A goal whose bucket was archived shows "No funding source", not a stale forecast.
- Required states per `ui-tracking.md` Goals Overview: not started, on track, behind, funded, completed, paused, no target date.

---

## Ticket 10 — Goals tab, mutations

**Depends on:** Ticket 9.

Create, edit, pause, archive, change target amount, change current amount, change target date, change priority, change linked funding bucket.

### Relinking is atomic

Clear the old bucket's `funded_goal_id` and set the new one in a single transaction. Otherwise the partial unique index rejects the second write and the goal is left unfunded.

### Compatibility is enforced server-side

The UI filters the funding-bucket picker with `bucketMayFundGoal`, but the UI filter is not enforcement. `BudgetsService` already asserts compatibility and exclusivity — route every mutation through it.

Savings-purpose goals link to `savings` or `goal` buckets. Debt-payoff goals link to `debt` buckets. Essential and discretionary buckets never fund a goal.

### Direction of causality — do not get this backwards

- Changing a **bucket's** monthly target changes every linked goal's forecast, automatically, because the forecast is derived from the target.
- Changing a **goal's** target changes nothing about the bucket. It changes the _required_ monthly allocation reported back to the user.

Because both are derived from the same two stored values, this needs no synchronization code, no events, and no cache invalidation. Do not add any.

### Pausing

A paused goal's funding bucket keeps its target — the money is still budgeted. Do not show a paused goal as on trajectory.

### Acceptance

- Relinking a goal's funding bucket succeeds atomically and never leaves it unfunded.
- Linking a savings goal to a `discretionary` bucket is rejected server-side even if the request bypasses the UI.
- Linking a goal to a bucket that already funds another goal is rejected with both names.
- Changing a goal's target does not change the bucket's target. Assert this.
- Editing a bucket or goal after setup updates the same row — no duplicate created. This is the sprint's core requirement.

---

## Ticket 11 — Required-allocation solver

**Depends on:** Ticket 9.

New pure function `src/domain/goals/required-monthly-allocation.ts`. Given target, current, target date, and `asOfDate`, return the monthly allocation needed to hit the date.

Takes `asOfDate` as an explicit input — no wall-clock reads.

Surface it on the Goals tab as "To hit this date you would need $X per month", alongside the current allocation. This is what makes a target date actionable rather than decorative, and it is the honest answer to a goal whose target moved: the bucket does not change, the requirement does.

**Edge cases to test:** target date in the past; target date within the current month; goal already funded; zero months remaining.

---

## Ticket 12 — Dashboard truthfulness

**Closes:** F6 (Blocker)
**Files:** `src/app/(protected)/dashboard/page.tsx`, `src/components/dashboard/dashboard-view.tsx`

Three untruths are currently live. Fix all three.

### 1. "Budget remaining" is actually the monthly target

`dashboard-view.tsx:182` and `:196` label the panel "Budget remaining" and "Discretionary budget remaining". With no transactions until Sprint 3, `remainingCents = planned − 0 = planned`. The user is shown their target and told it is what is left.

**Do:** relabel to **Monthly Planned Allocation**, per-bucket rows labeled **Planned**. Surface a _Remaining_ figure only once the period has at least one categorized transaction; until then show "Spending data starts after your first import."

### 2. "All systems go" is unconditional

`dashboard-view.tsx:109` renders the success label with no reference to any computed state. It will read "All systems go" beside a negative safe-to-spend.

**Do:** derive it from actual computed state, or delete it. Do not leave a status indicator that indicates nothing.

### 3. Safe to Spend is displayed without inputs

Safe to Spend is the hero metric, computed with `horizonStart === horizonEnd === now` against a database with no accounts, bills, or paychecks — so it shows a confident `$0.00` "until your next paycheck on not set". Safe to Spend is Sprint 5.

**Do:** gate the panel behind a data-readiness check — at least one spendable account and one paycheck schedule. Otherwise render an explicit "Not enough data yet" state naming what is missing.

### Also

Replace the removed sections with a goal-trajectory summary reading from the same persisted goals, so the Dashboard reflects one model with the Goals tab.

### Acceptance

- The word "remaining" does not appear while the period has no transactions. **Write this as a test.**
- No status label renders without a computed state behind it.
- Safe to Spend is hidden or explicitly marked unavailable until its inputs exist.
- No sample or hard-coded budget/goal values anywhere in the dashboard components.

---

## Ticket 13 — End-to-end test and documentation sync

**Depends on:** all of the above.

### The test that proves the sprint

One Playwright flow:

1. Complete setup with a goal linked to a savings bucket.
2. The Budgets tab shows that bucket at that target.
3. Edit the target.
4. The Goals tab forecast moves.
5. Archive the bucket.
6. The goal reads "No funding source".

If that passes, "one object, two surfaces" is real. If any step needs a second data source, the sprint is not done.

Authenticated pages under `src/app/(protected)/` require local Supabase, which requires Docker. If Docker is unavailable, say so explicitly — do not claim a page was verified without an actual authenticated render.

### Documentation

- Update `data-model.md` with every schema change from Tickets 2, 4, 5, and 6.
- Update the Sprint UI Tracker in `ui-tracking.md`: Sprint 1 surfaces move from Planned to Implemented or Verified as appropriate.
- Tick the completed Sprint 1B items in `mission-control-mvp-sprint-tracker.md`.

### Fixtures

Synthetic amounts only. No real balances, account numbers, or merchant names, per `rules.md` Security #1 and #2.

---

## Do not do

Explicitly out of scope. Several already exist in the schema — leave them there, unused and unexposed.

- **Safe to Spend.** Sprint 5. Ticket 12 hides it; do not improve it.
- **Debt forecasting, APR fields, interest estimates.** Sprint 7. See Ticket 1.
- **Goal-Safe Spend.** Later.
- **Migrating the `bucket_type` enum** into separate purpose and classification columns. Derive in the DTO — see Ticket 7.
- **Bucket hierarchy** (`parent_id`). Exists, unused. Nested budgets change every rollup rule. No UI.
- **Rollover configuration UI.** Nothing has been spent, so nothing can roll. Default `expire`; hide the control.
- **Per-paycheck target UI** and paycheck-scoped periods. Schema only until Sprint 4.
- **Drag-to-reorder.** Ship the `sort_order` column and sort by it; defer the interaction.
- **A materialized forecast read model, database view, or any stored projection.** `data-model.md` principle 9. A stored projection becomes authoritative by accident, and then someone edits it.
- **Surfacing `goals.funding_strategy` or `required_minimum_contribution_cents`.** Present, unused. Exposing them invents product rules nobody has defined.
- **A persisted "Review Plan" entity.** The review step is a UI summary of state the wizard already holds.
- **Bucket spend affecting goal progress.** `data-model.md` rules this out. It looks like a natural feature and is not.
- **A `bucket_goal_allocations` split table.** One bucket funding several debts is resolved by the debt optimizer, not by a stored split. `rules.md` Debt #14.

---

## Definition of done

Sprint 1B is complete when:

- Every finding in [sprint-1b-review.md](sprint-1b-review.md) is closed or explicitly deferred with a written reason.
- A user can complete setup, then edit those same buckets and goals from the Budgets and Goals tabs — updating the same rows, never creating parallel ones.
- The Dashboard reads the same persisted buckets and goals, with no label asserting a value the system has not computed.
- Migrations apply cleanly via `supabase db reset`, and CI's empty-database job passes.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm format:check`, and `pnpm build` all pass.
- The end-to-end loop test passes against a real authenticated session.
- `docs/` reflects what was built.

If any ticket surfaces a product question this plan does not answer, stop and ask. Do not invent a financial rule.
