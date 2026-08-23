# Sprint 1B — Staff Architecture Review

Review of the plan to make Financial Setup's persisted objects drive the Budgets tab, the Goals tab, and the Dashboard.

|            |                                               |
| ---------- | --------------------------------------------- |
| Reviewed   | 2026-08-23                                    |
| Repo state | `main` @ 441090f (after PR #6 and PR #7)      |
| Baseline   | `pnpm typecheck` clean; 38/38 unit tests pass |
| Verdict    | **APPROVE WITH REQUIRED CHANGES**             |

**Outcome:** the intended model is right, and more of it is already built than the sprint tracker reflects. Four items block implementation.

---

## Scope of this review

Read in full: `vision.md`, `product.md`, `rules.md`, `architecture.md`, `financial-domain.md`, `data-model.md`, `ui-tracking.md`, `user-stories.md`, `sprint_1.md`, `sprints.md`, `mission-control-mvp-sprint-tracker.md`, both SQL migrations plus the two added by PR #6/#7, the setup wizard and its server action, the budgets/goals/dashboard routes, and every repository and service under `src/server/`.

Two notes on the state of the docs:

- `docs/user-stories.md` is cited as authoritative but exists only on the branch `v0/mission-control-budget-management-bcb8fe05`, not on `main`. It was read from there. Its delivery order defines Sprint 1B as: persisted bucket editing, persisted goal editing, bucket overview, goal overview.
- `docs/mission-control-mvp-sprint-tracker.md` is currently **untracked**. Commit it, or it will keep diverging from the docs that are in source control.

---

## Repo state: the loop is built, the surfaces are not

The bucket–goal funding loop now works end to end in first-run setup. PR #6 and PR #7 landed the pure domain layer (`src/domain/goals/`), server-side compatibility and exclusivity enforcement in `BudgetsService`, the `funded_goal_id` partial unique index, the missing `profiles.onboarded_at` migration, dashboard trajectory display, and migration validation in CI.

What is **not** built is the sprint's stated deliverable: the Budgets tab and the Goals tab. `src/app/(protected)/budgets/page.tsx` and `goals/page.tsx` are still `MissionPanel` placeholders with marketing copy, and `src/features/budgets/` and `src/features/goals/` are near-empty modules. There is no path to edit a bucket or a goal after setup completes.

So the sprint is not greenfield. It is: fix what the merged work got wrong, resolve the four blockers below, then build the two surfaces on top of the domain layer that already exists.

### Resolved since the first pass

| Was                                                                                                    | Status                                                              |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| No migration created `profiles.onboarded_at`, so a clean `db:reset` made setup unrunnable              | **Fixed** — `20260822130000_add_profiles_onboarded_at.sql`          |
| `rules.md` and `data-model.md` stated bucket–goal cardinality in contradictory terms                   | **Fixed** — `data-model.md:117` now matches `rules.md` #10          |
| The funding link's direction was unsettled (`Goal.fundingBucketId` vs `budget_buckets.funded_goal_id`) | **Settled** — implemented bucket-side. Correct call; see note below |
| A large share of the sprint sat unmerged on `cursor/bucket-goal-funding`                               | **Merged** as PR #6 and PR #7                                       |

**On the link direction.** The implementation put the link on the bucket, which is right: it already existed, it is documented, and — decisively — it sits on the same row as the money, since the recurring amount comes from that bucket's target. The wizard's `Goal.fundingBucketId` is a client-side field that resolves to `budget_buckets.funded_goal_id` on write, which is the correct shape. Keep it that way: expose `fundingBucketId` on the goal DTO in `src/features/goals/types.ts` as a **derived** field resolved from the bucket side. Never add a writable column to `goals`.

---

## Finding register

**4 Blocker · 6 High · 5 Medium · 2 Low**

Each finding gives severity, the concrete failure, the recommendation, and whether it blocks implementation.

---

### F0 — The sprint tracker's Sprint 1B scope contradicts `rules.md`

**Severity:** Blocker
**Must fix before implementation:** Yes

**Failure scenario.** `mission-control-mvp-sprint-tracker.md` lists as Sprint 1B work: "Add debt-specific goal fields: balance, APR, minimum payment", "Account for interest in debt payoff forecasts", "Support editable/changing APRs", and "Show estimated monthly and total remaining interest". Three authoritative documents say otherwise. `rules.md` Savings and goals #14: debt-goal forecasting is out of scope until rate history and the debt optimizer ship. `data-model.md` Deferred: `debt_rate_history` is targeted for the Sprint 7 debt engine. And the tracker's own Sprint 7 lists "APR and rate history" as Sprint 7 work — so it contradicts itself as well.

Building it in 1B means either implementing an interest-aware forecast without the rate history the rule requires, or approximating one. An interest-free payoff date is not a rough number; it is a wrong number, and the tracker's own Product Rule #9 forbids it.

**Recommendation.** Cut all four items from Sprint 1B and move them to Sprint 7, where the tracker already schedules the debt engine. For 1B, debt-payoff goals expose linkage and funded amount only, and the Goals tab shows an explicit "Forecast unavailable — debt projections require APR history" state. Update the tracker in the same PR that commits it. If the intent is genuinely to pull debt forecasting forward, that is a product decision that must first change `rules.md` #14 and `data-model.md` — per `CLAUDE.md`, propose the rule change and update the docs in the same PR, rather than letting a tracker checkbox silently override them.

---

### F4 — The recurring target exists only for the month setup ran in

**Severity:** Blocker
**Must fix before implementation:** Yes

**Failure scenario.** `saveSetupPlan` creates one `budget_periods` row for the current month and writes one `budget_bucket_targets` row per bucket into it. On the first day of the following month, `getCurrentMonthlyPeriod` returns `null`. The Budgets tab shows nothing. Every linked goal's recurring commitment resolves to zero, which — per `projectNonDebtGoalTrajectory`'s own logic — flips every goal to `off_track` with "No recurring commitment from a funding bucket." A user who changed nothing watches their entire plan evaporate overnight.

This is the most damaging defect in the current design, and it is invisible until the calendar turns. Nothing in the repo currently addresses it: there is no `ensureMonthlyPeriod` and no bucket-level default target.

**Recommendation.** Separate the recurring _plan_ from the per-period _instance_.

- Add to `budget_buckets`: `default_monthly_target_cents bigint not null default 0 check (>= 0)` and `default_cap_type cap_type not null default 'none'`.
- Define the effective target for a period as _the period's target row if one exists, otherwise the bucket default_, in a pure function `src/domain/budgets/resolve-effective-target.ts`.
- Add an `ensureMonthlyPeriod` service call that materializes the period and snapshots the defaults into target rows on first read of a new month.
- Document the precedence rule in `data-model.md`. An undocumented two-source rule is worse than either source alone.

---

### F5 — `saveSetupPlan` performs six dependent writes with no transaction

**Severity:** Blocker
**Must fix before implementation:** Yes

**Failure scenario.** The action deletes all seeded buckets, creates a period, inserts goals, inserts buckets, inserts targets, then sets `onboarded_at` — each a separate PostgREST round trip. If the bucket insert fails after the delete, the user has no buckets and is not marked onboarded. If the profile update fails after the goals insert, a retry re-inserts every goal: duplicates, permanently. The compensating goal-delete added by PR #7 is a hand-rolled rollback that can itself fail, and it does not cover the deleted starter buckets.

**Recommendation.** Move the whole plan write into one `plpgsql` function, `public.save_setup_plan(p_plan jsonb)`, declared **`SECURITY INVOKER`** so RLS still applies, called through `supabase.rpc()`. One statement, one transaction, no compensations. Set `onboarded_at` inside the same function, so it is impossible to have a plan without the flag or a flag without the plan.

Two other operations need the same treatment:

- Creating a bucket together with its first target row — a bucket with no target contributes zero and instantly marks its goal off-track.
- Relinking a goal's funding bucket — clear-then-set must be atomic, or the unique index rejects the second write and strands the goal unfunded.

---

### F6 — The Dashboard asserts three financial states it has not computed

**Severity:** Blocker
**Must fix before implementation:** Yes

**Failure scenario.** Three separate untruths, all currently live.

1. `dashboard-view.tsx:182` labels the panel "Budget remaining" and `:196` "Discretionary budget remaining". No transactions exist until Sprint 3, so `remainingCents = planned − 0 = planned`. The user is shown their monthly target and told it is what is left.
2. `dashboard-view.tsx:109` renders `All systems go` unconditionally, with no reference to any computed state. It will read "All systems go" beside a negative safe-to-spend.
3. Safe to Spend is the hero metric, computed with `horizonStart === horizonEnd === now` against a database with no accounts, bills, or paychecks — so it displays a confident `$0.00` "until your next paycheck on not set".

This violates `rules.md` General #7 and #8, product principle #2 ("never count uncertain money as available"), and `ui-tracking.md` UX-005 ("dashboard comes after underlying concepts"). The tracker's own Sprint 1B item "Remove remaining hard-coded sample budget/goal data from dashboard" is aimed at a milder version of this problem — the data is real; the labels are not.

**Recommendation.**

- Relabel the budget panel **Monthly Planned Allocation**, with per-bucket rows labelled _Planned_.
- Surface a _Remaining_ figure only once the period has at least one categorized transaction; until then show "Spending data starts after your first import."
- Delete the unconditional status label — derive it from computed state or drop it.
- Gate the Safe to Spend panel behind a data-readiness check (at least one spendable account and one paycheck schedule) and render an explicit "Not enough data yet" state otherwise. Safe to Spend is Sprint 5.
- Add a test asserting the word "remaining" does not appear while the period has no transactions.

---

### F8 — Bucket targets are zipped to inserted rows by array index

**Severity:** High
**Must fix before implementation:** Yes

**Failure scenario.** `src/server/actions/setup.ts:221` builds target rows as `insertedBuckets.map((row, i) => ({ bucketId: row.id, plannedCents: plan.buckets[i].monthlyTarget }))`. SQL does not guarantee that `RETURNING` preserves the order of the `VALUES` list. If it ever reorders, the Housing target lands on Dining and the Dining target lands on Housing — silently, with no error, producing a plan that is wrong in exactly the way a budgeting app must never be wrong.

PR #7 identified this hazard and fixed it for goals by generating UUIDs client-side (see the comment at `setup.ts:150`), then left the identical pattern in place for targets.

**Recommendation.** Generate bucket UUIDs client-side the same way, or return target rows from the `save_setup_plan` RPC where the join happens in SQL. Never zip a `RETURNING` result to an input array by position.

---

### F9 — Nothing at the database level stops a link from crossing tenants

**Severity:** High
**Must fix before implementation:** Yes

**Failure scenario.** `budget_buckets.funded_goal_id` references `goals(id)` with no user scoping. RLS checks `user_id = auth.uid()` on the _bucket row_, not on the row it points at — so a crafted request can persist a bucket owned by user A whose `funded_goal_id` is user B's goal. Any service that later joins bucket → goal without re-scoping by `user_id` reads another user's goal name and amounts. The same hole exists on `budget_bucket_targets.bucket_id` and `.period_id`.

`BudgetsService.assertFundedGoalCompatible` checks ownership in application code today, which means the invariant survives only as long as every future code path remembers to.

**Recommendation.** Add `UNIQUE (user_id, id)` to `goals`, `budget_buckets`, and `budget_periods`, then replace the single-column foreign keys with composite ones — `FOREIGN KEY (user_id, funded_goal_id) REFERENCES goals (user_id, id)`, and likewise for both FKs on `budget_bucket_targets`. This makes cross-tenant references unrepresentable rather than merely unreached, and it costs one migration.

---

### F10 — `budget_periods` has no uniqueness constraint

**Severity:** High
**Must fix before implementation:** Yes

**Failure scenario.** Nothing prevents two monthly periods for the same user, year, and month. A double-submitted setup, a retried action, or two open tabs will create both. `getCurrentMonthlyPeriod` then calls `.maybeSingle()`, which errors on more than one row — so from that moment the Budgets tab and the Dashboard budget panel throw "Failed to load budget period." for that user, forever, with no in-app path to recovery.

**Recommendation.** Add `CREATE UNIQUE INDEX ON budget_periods (user_id, year, month) WHERE period_type = 'monthly'`, and have `ensureMonthlyPeriod` (F4) upsert on that key rather than select-then-insert.

---

### F11 — The setup server action trusts unvalidated client input

**Severity:** High
**Must fix before implementation:** Yes

**Failure scenario.** `saveSetupPlan` takes `SetupPlanInput` straight from the client and writes it; there is no Zod import in the file. A server action is a public HTTP endpoint — the wizard's UI constraints are not enforcement. Nothing bounds the number of buckets or goals, the length of a name, the magnitude of a target, or the format of `targetDate`. `dollarsToCents` coerces bad input rather than rejecting it, so a malformed target becomes a real `$0` plan instead of an error.

`CLAUDE.md` requires Zod validation on inputs. `BudgetsService` validates the bucket shape it receives, but the goal payload and the dollar amounts reach the database unchecked.

**Recommendation.** Define the payload schema in `src/lib/validation/finance.ts` and parse at the top of the action: bounded array lengths, trimmed names with a max length, non-negative integer cents with a sane ceiling, ISO date, and enum membership for type, priority, and limit mode. Return a field-level error rather than coercing. Same treatment for every bucket and goal mutation added this sprint.

---

### F12 — `goals.target_cents > 0` rejects legitimate goals

**Severity:** High
**Must fix before implementation:** Yes

**Failure scenario.** The check dates from `savings_goals` and was never revisited. Setup stores a debt-payoff goal's _current balance_ in `target_cents`, so a user adding a card they have just cleared — or any user who leaves a target at zero while still deciding — trips a constraint violation surfaced as the generic "Could not save your goals." Because the write is not transactional (F5), they may already have lost their starter buckets.

**Recommendation.** Relax to `target_cents >= 0` in its own migration, and validate meaningful minimums in Zod where the product actually requires them, not in a constraint that cannot produce a readable message.

---

### F13 — Deleting a bucket silently decategorizes history

**Severity:** High
**Must fix before implementation:** Yes

**Failure scenario.** `transactions.bucket_id`, `categorization_rules.bucket_id`, and `recurring_bills.bucket_id` are all `ON DELETE SET NULL`. The moment the Budgets tab offers a delete control, one click can strip the bucket assignment from every historical transaction and every learned rule, with no audit trail and no undo. `saveSetupPlan` already contains an unguarded `DELETE FROM budget_buckets WHERE user_id = ...`, safe today only because `onboarded_at` gates it.

**Recommendation.** Sprint 1B ships **archive only** — no destructive delete in the UI or the service.

- Add `archived_at timestamptz` alongside the existing `is_active` so the archive is dated and auditable.
- Write an `audit_events` row on archive.
- Change setup to deactivate unchosen system buckets rather than delete them.
- Revisit hard delete only behind a "no transactions and no rules reference this bucket" precondition.

---

### F14 — Two competing authorities for a goal's funded amount

**Severity:** Medium
**Must fix before implementation:** Yes

**Failure scenario.** `goals.current_cents` is written directly by setup, and `goal_contributions` exists as a parallel ledger with no trigger, no rollup, and no reconciliation between them. Whichever a future reader picks, the other becomes silently wrong. If someone "fixes" this by deriving progress from contributions, every goal created in setup instantly reads `$0` funded.

**Recommendation.** Declare `goals.current_cents` the authoritative funded amount for Sprint 1B — it is what setup writes and what the Goals tab must edit. Record in `data-model.md` that `goal_contributions` is not yet wired. When the ledger is activated alongside paycheck allocations, `current_cents` becomes a maintained rollup of an opening balance plus contributions, updated only by the service that writes contributions. Decide this now; it is cheap today and a data migration later.

---

### F15 — `target_cents` means the opposite thing for debt goals

**Severity:** Medium
**Must fix before implementation:** Yes

**Failure scenario.** Setup writes debt goals as `target_cents = current balance` and `current_cents = 0`, so "target" means _the amount to eliminate_ for debt and _the amount to accumulate_ for savings, and progress means "paid down" versus "saved". Nothing in the schema or the docs records this. Any shared progress component, report, or future migration will read one convention and get the other — and the value drifts from reality the moment the balance changes, because nothing updates it.

**Recommendation.** Keep the convention for 1B — `debts` is not populated until Sprint 7 — but document it in `data-model.md` as an explicit interim with a stated expiry, and label it in the UI as a starting balance rather than a target. `goals.linked_debt_id` already exists and is the designated future authority: when Debt lands, balance, APR, and minimum payment come from the `debts` row and the goal keeps only the outcome. **Never add balance, APR, or minimum-payment columns to `goals`** — this is the same decision as F0, seen from the schema side.

---

### F16 — Archived buckets keep their names reserved

**Severity:** Medium
**Must fix before implementation:** No

**Failure scenario.** `budget_buckets` carries `UNIQUE (user_id, name)` across all rows regardless of state. A user archives "Travel" in March, re-adds "Travel" in June, and gets a raw `23505` surfaced as an opaque failure — with no visible bucket to explain why the name is taken.

**Recommendation.** Replace with a partial unique index over active rows only, and have the service return "You already have an active bucket named Travel." Offer to restore the archived bucket instead of creating a duplicate.

---

### F17 — `src/domain/goals/` is not in the documented subdomain list

**Severity:** Medium
**Must fix before implementation:** Yes

**Failure scenario.** `CLAUDE.md:44` enumerates the permitted domain subdomains — `cash-flow/`, `paychecks/`, `debt/`, `reimbursements/`, `budgets/`, `categorization/`, `reconciliation/`, `scenarios/` — and `goals/` is absent, as is any goals module in `architecture.md`'s financial-engine listing. `src/domain/goals/` now exists on `main` with three modules. `CLAUDE.md` forbids silently changing a documented rule, and this one changed silently.

**Recommendation.** Add `goals/` to both lists, naming its modules: `bucket-goal-compatibility.ts`, `goal-trajectory.ts`, `resolve-goal-commitments.ts`, and the forthcoming `required-monthly-allocation.ts`.

---

### F18 — `goals.is_emergency` duplicates `goal_type`

**Severity:** Medium
**Must fix before implementation:** No

**Failure scenario.** Setup writes both, derived from the same wizard field. Once goals become editable, a user changing the type from Emergency Fund to Savings updates one and not the other unless every write path remembers both — and safe-to-spend's emergency-savings exclusion reads the stale one.

**Recommendation.** `goal_type` is the source of truth. Either make `is_emergency` a generated column over `goal_type = 'emergency_fund'`, or stop writing it and mark it deprecated in `data-model.md`. Do not leave two hand-maintained copies of one fact.

---

### F19 — RLS policy names still say `savings_goals`

**Severity:** Low
**Must fix before implementation:** No

**Failure scenario.** Policies attach to the table OID and survived the `savings_goals → goals` rename, so enforcement is correct. But an auditor reading `pg_policies` sees `savings_goals_select` on a table called `goals` and cannot quickly confirm coverage — the exact review that RLS coverage is meant to make easy.

**Recommendation.** Rename the four policies in a cosmetic migration. Add an integration test asserting four policies exist per user-owned table, so coverage is verified by machine rather than by reading.

---

### F20 — Authoritative product docs are not all in source control

**Severity:** Low
**Must fix before implementation:** No

**Failure scenario.** `docs/user-stories.md` — which defines Sprint 1B scope and the acceptance criteria for US-001 through US-012 — lives only on a v0 branch. `docs/mission-control-mvp-sprint-tracker.md` is untracked. `docs/sprint_1.md` and `docs/sprints.md` are sitting deleted in a stash. Any agent following `CLAUDE.md`'s instruction to "read all files in `docs/`" gets a different picture depending on the day.

**Recommendation.** Cherry-pick `user-stories.md` onto `main`, commit the sprint tracker, and drop or apply the stash deliberately.

---

## Review questions

### Q1 — Is the proposed Bucket/Goal relationship sound?

**Yes.** A bucket is a recurring allocation; a goal is an outcome; the recurring amount belongs to the bucket and the goal reads it. That separation is right, and it is what stops the same commitment being funded twice (`rules.md` Savings #11). It is now correctly implemented bucket-side.

### Q2 — Should Goal → Bucket be many-to-one now?

**No — one-to-at-most-one, both directions.** Many goals sharing one bucket immediately demands a split rule, and `rules.md` #13 explicitly refuses to store one: for debt, the optimizer owns the split; for savings, no allocation policy has been designed. Shipping many-to-one now means shipping an undefined rule. The cost is asymmetric — loosening later is an index drop; tightening later means reconciling live user data. The strict constraint is already in place via `budget_buckets_funded_goal_id_key`. Keep it.

### Q3 — How should future shared funding across multiple goals work?

**A policy on the bucket, not a join table.** When the need is real, add `budget_buckets.goal_funding_policy` (`priority_order` | `proportional_to_remaining` | `optimizer`) and let a pure domain function derive the per-goal split from the bucket's single pooled amount at read time. The split stays derived, which keeps `data-model.md` principle #9 intact and keeps the debt case flowing through the optimizer rather than around it.

A `bucket_goal_allocations` table is the thing to avoid: it would store a number that must then be kept in sync with the bucket target forever.

### Q4 — Should monthly targets be stored on Bucket or periodized separately?

**Both — the bucket holds the plan, the period holds the instance.** Periodization already exists in `budget_bucket_targets` and is correct: it is what lets March differ from April and what makes historical planned-versus-actual meaningful. But a period-only model has no answer for a month nobody has visited yet, which is F4. Add the bucket-level default as the recurring template, resolve _period row, else bucket default_, and materialize on first read.

### Q5 — How should future per-paycheck allocations fit without redesign?

**Already accommodated — do not touch it.** `budget_periods.period_type = 'paycheck'` and `budget_bucket_targets.paycheck_target_cents` exist. The only thing 1B must protect is the seam: the trajectory function must take `recurringCommittedCents` as an _input_ rather than resolving it internally, so Sprint 4 can switch the resolver from "monthly target" to "sum of paycheck targets in the month" without touching the forecast or its tests. `projectNonDebtGoalTrajectory` already has this shape — preserve it.

### Q6 — How should Goal forecasts be exposed?

**Pure domain function, composed by an application service.** No materialized read model, no stored forecast, no database view. `data-model.md` #9 already forbids persisting projections, and a materialized forecast would need invalidation on every bucket-target edit — an invalidation bug here means showing a user a payoff date that is quietly wrong. The service resolves inputs and calls the pure function on every read; these are single-row lookups over indexed columns. Revisit only if a real profile shows a real problem.

### Q7 — What should be persisted versus derived?

| Persisted (authoritative)                                       | Derived at read (never stored)                     |
| --------------------------------------------------------------- | -------------------------------------------------- |
| Bucket name, type, active/archived, sort order                  | Effective monthly target for a period              |
| Bucket default monthly target and cap                           | Budget remaining, committed spend, overage         |
| Per-period planned amount, cap, rollover policy                 | Goal projected completion date                     |
| Goal name, type, target, current, target date, priority, status | Goal on/off trajectory status                      |
| The funding link itself                                         | Required monthly allocation to hit the target date |
| Goal contributions (once wired)                                 | Safe to spend; goal-safe spend; months funded      |

The dividing line is simple enough to hold in review: **if the user typed it, store it; if the system concluded it, recompute it and label it a projection.** The one genuinely ambiguous case today is `goals.current_cents` versus `goal_contributions` — F14 resolves it.

### Q8 — How should debt-specific fields relate to the future Debt entity?

**They belong on `debts`, and only there.** Balance, APR, minimum payment, and rate history are properties of a debt, not of a goal — a user can hold one card and two goals about it. `goals.linked_debt_id` already exists as the join. Sprint 1B adds no debt columns to `goals`; the debt-payoff goal carries name, type, priority, status, target date, and a documented interim amount. See F0 and F15.

### Q9 — Should debt goal fields be temporary, or reference a proper Debt record later?

**Temporary, and labelled as such today.** The migration path is: populate `debts` in Sprint 7, backfill `goals.linked_debt_id`, then make the goal's balance a read from the debt. The risk is not the interim — it is an _undocumented_ interim that quietly becomes permanent because nobody remembers it was a compromise.

### Q10 — What constraints should enforce compatible funding-bucket purpose?

**Three layers, each catching a different class of caller.**

1. The pure predicate `bucketMayFundGoal` drives the UI filter and is unit-testable across the full 5 × 10 matrix. _(built)_
2. `BudgetsService` asserts it server-side, because a UI filter is not enforcement. _(built)_
3. The database needs its own guard. A compatibility rule spanning two tables cannot be a `CHECK`, so use a `BEFORE INSERT OR UPDATE` trigger on `budget_buckets` validating `bucket_type` against the referenced goal's `goal_type` — plus the existing partial unique index for exclusivity, plus the composite FK for tenancy (F9). _(missing)_

### Q11 — How should archiving buckets affect linked goals?

**Unlink, tell the truth, never auto-pause the goal.** Archiving a bucket removes the funding, not the intention. Clear `funded_goal_id`, write an `audit_events` row, leave the goal `active`, and have the Goals tab render "No funding source — forecast unavailable" instead of a stale trajectory. Warn before the archive completes, naming the goal that will lose its funding.

Silently keeping the last-known forecast would be the worst option: it looks like everything is fine while nothing is being funded.

### Q12 — How should deleting or changing buckets behave when goals depend on them?

**No deletes this sprint; every edit re-validates.** Hard delete is out (F13). For edits: changing `bucket_type` away from `savings`/`goal`/`debt` while a link exists must be rejected with a message naming the goal, or accepted only together with an explicit unlink in the same transaction. `BudgetsService.updateBucket` correctly re-runs compatibility on the merged next state — that is the pattern to keep.

Changing the monthly target needs no invalidation at all: the forecast is derived, so it simply recomputes. That property is the main argument for keeping forecasts out of storage.

### Q13 — What RLS policies are required?

**No new policies; close the FK tenancy hole.** All four verbs are already scoped to `auth.uid()` on every table this sprint touches, and the omitted `WITH CHECK` on the `UPDATE` policies is fine — Postgres reuses `USING` when it is absent. What is missing is not a policy: it is the composite foreign keys of F9, because RLS constrains the row you write, not the row it points at.

Two further rules for this sprint: the `save_setup_plan` RPC must be `SECURITY INVOKER`, since a `SECURITY DEFINER` function taking a user-supplied `jsonb` plan is a privilege-escalation surface; and every service keeps deriving `userId` from the session, never trusting a client-supplied owner.

### Q14 — What must be transactional?

**Setup, bucket-plus-target, and funding relink.** Three operations have an intermediate state a user must never observe or be left in — see F5. All three become `SECURITY INVOKER` RPCs, because the JS client cannot open a transaction. Single-row edits (rename, retarget, change priority) need no transaction.

### Q15 — Which decisions are expensive to reverse?

1. **Link direction** — rewrites services, DTOs, UI, and needs a data migration. _(now settled bucket-side)_
2. **Cardinality** — asymmetric cost: loosening later is an index drop, tightening later means reconciling live user data. _(now settled strict)_
3. **Splitting `bucket_type` into purpose + classification** — the enum is referenced by `transactions`, `categorization_rules`, `budget_bucket_targets`, and live domain code. Changing it is a multi-table migration with a rules rewrite attached. See Q16.
4. **Where the recurring amount lives** — every downstream reader depends on it, including the forecast. (F4)
5. **The meaning of `target_cents` for debt goals** — cheap to document now, a data migration once real goals exist. (F15)
6. **Which of `current_cents` / `goal_contributions` is authoritative** — picking late means backfilling one from the other. (F14)
7. **Persisting any forecast** — a stored projection becomes authoritative by accident, and then someone edits it.

### Q16 — What is overengineered for Sprint 1B?

**On bucket purpose versus spending classification.** The tracker lists "Separate bucket purpose from spending classification" as 1B work, and the product concept is right — but satisfy it _without_ migrating the enum. `bucket_type` already encodes both facts, and the mapping is clean:

| `bucket_type`   | purpose  | spendingClassification |
| --------------- | -------- | ---------------------- |
| `essential`     | spending | essential              |
| `discretionary` | spending | discretionary          |
| `savings`       | savings  | —                      |
| `goal`          | savings  | —                      |
| `debt`          | debt     | —                      |

Derive `purpose` and `spendingClassification` in the feature DTO for the UI's benefit, and leave the column alone. The UI gets the model the tracker asks for; the schema does not take a migration it cannot afford.

**Cut entirely.** Several of these already exist in the schema — leave them there, unused and unexposed:

- Bucket hierarchy (`parent_id`) — exists, unused, and nested budgets change every rollup rule. No UI.
- Rollover configuration UI — nothing has been spent, so nothing can roll. Default `expire`; hide the control.
- Per-paycheck target UI and paycheck-scoped periods — schema only until Sprint 4.
- Drag-to-reorder — ship the `sort_order` column and sort by it; defer the interaction.
- Debt-payoff forecasting, APR fields, and interest estimates — see F0.
- Goal-Safe Spend, and Safe to Spend on the dashboard — later sprints; F6 argues the latter should be hidden until then.
- A materialized forecast read model — see Q6.
- Surfacing `funding_strategy` / `required_minimum_contribution_cents` — present, unused; exposing them invents product rules nobody has defined.
- A persisted "Review Plan" entity — the review step is a UI summary of state the wizard already holds.
- Bucket spend affecting goal progress — `data-model.md` already rules this out. Worth restating, because it looks like a natural feature and is not.

---

## Proposed schema changes

Ten changes. None re-models an existing enum; none adds a table.

| Table                                       | Change                                                                  | Why                                                        |
| ------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------- |
| `budget_buckets`                            | `+ default_monthly_target_cents bigint not null default 0 check (>= 0)` | The recurring plan, so a new month is not empty (F4)       |
| `budget_buckets`                            | `+ default_cap_type cap_type not null default 'none'`                   | Cap belongs to the plan, not to one period                 |
| `budget_buckets`                            | `+ sort_order integer not null default 0`                               | Stable user-defined ordering; column now, reorder UI later |
| `budget_buckets`                            | `+ archived_at timestamptz`                                             | Dated, auditable archive alongside `is_active` (F13)       |
| `budget_buckets`                            | `UNIQUE (user_id, name)` → partial, active rows only                    | Archived buckets should not reserve names (F16)            |
| `budget_buckets`                            | `+ BEFORE INSERT/UPDATE` compatibility trigger                          | Bucket type × goal type cannot be a `CHECK` (Q10)          |
| `budget_periods`                            | `+ unique index (user_id, year, month) where monthly`                   | Stops the permanent `maybeSingle()` failure (F10)          |
| `goals`                                     | `target_cents` check `> 0` → `>= 0`                                     | Zero targets and cleared debts are legitimate (F12)        |
| `goals`, `budget_buckets`, `budget_periods` | `+ UNIQUE (user_id, id)`; composite FKs on links                        | Makes cross-tenant references unrepresentable (F9)         |
| —                                           | `save_setup_plan(jsonb)` `SECURITY INVOKER` function                    | Atomic first-run write (F5)                                |

**Explicitly not changing:** the `bucket_type` enum, `parent_id`, `rollover_policy`, `paycheck_target_cents`, `goals.funding_strategy`, `goals.required_minimum_contribution_cents`, or anything under `debts`.

---

## Relationships and constraints

```text
budget_buckets 1 ──0..1─→ goals            budget_buckets.funded_goal_id
                                           unique where not null   (one funder per goal)
                                           trigger: bucket_type × goal_type compatible
                                           FK (user_id, funded_goal_id) → goals (user_id, id)

budget_buckets 1 ──0..n─→ budget_bucket_targets ─n..1─→ budget_periods
                                           unique (period_id, bucket_id)
                                           effective target = period row ?? bucket default

goals          1 ──0..n─→ goal_contributions        (not wired in 1B — see F14)
goals          0..1 ─────→ debts                    goals.linked_debt_id (Sprint 7 authority)
```

---

## Service boundaries

| Layer                                        | Owns                                                                                                  | Must not                                                             |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `src/domain/goals/`                          | Compatibility predicate, trajectory projection, required-allocation solver                            | Import `app`/`features`/`server`/`lib/supabase`; read the wall clock |
| `src/domain/budgets/`                        | Budget remaining; effective-target resolution                                                         | Know that periods are rows in a table                                |
| `src/server/repositories/`                   | Bucket CRUD, target CRUD, period read/materialize, goal CRUD; DB-type → domain-type mapping           | Contain financial rules or compose calculations                      |
| `src/server/services/`                       | Authorization, Zod parsing, transaction boundaries, composing repos with domain functions             | Return raw DB rows to the UI                                         |
| `src/features/goals`, `src/features/budgets` | UI-facing DTOs, money serialized to string, status → label mapping, purpose/classification derivation | Perform arithmetic on money                                          |
| `src/app/(protected)/…`                      | Rendering; server actions that authenticate, validate, delegate                                       | Query Supabase directly — `setup.ts` does today and should stop      |

---

## Forecast calculation boundary

The service assembles: goal target, current, target date, type, status; the funding bucket's id, type, and active state; the effective recurring cents for the active period; and `asOfDate`, converted from the user's timezone at the boundary. The domain function returns status, projected completion date, months remaining, remaining cents, recurring committed cents, required monthly cents, and an `assumptions[]` array — fresh on every read, never persisted.

Two guards belong in the service, not the domain:

- Debt-purpose goals short-circuit to `{ status: 'unavailable', reason: 'Debt forecasting requires APR history' }` without ever calling the projector, per `rules.md` Savings #14.
- Goals whose funding bucket is archived or missing return `unavailable` with a different reason, so the UI can distinguish "not yet supported" from "you removed the funding".

**On the direction of causality.** Changing a bucket's monthly target changes every linked goal's forecast, automatically, because the forecast is a function of the target. Changing a goal's target changes nothing about the bucket — it changes the _required_ monthly allocation the UI reports back to the user. Because both numbers are derived from the same two stored values, this asymmetry needs no synchronization code, no events, and no cache invalidation. It falls out of the model.

---

## RLS approach

Existing policies are correct and complete for the tables this sprint touches; no new policies are needed. Three additions:

1. Composite foreign keys (F9) — RLS constrains the row you write, not the row it points at.
2. `save_setup_plan` declared `SECURITY INVOKER`, never `SECURITY DEFINER`.
3. An integration test asserting four policies per user-owned table, so coverage is machine-verified (F19).

---

## Edit and archive semantics

| Action                                       | Behavior                                                                                                                                                 |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edit bucket monthly target                   | Forecast for any linked goal recomputes on next read. No invalidation needed.                                                                            |
| Rename bucket                                | Free. Blocked only by the active-name uniqueness rule (F16).                                                                                             |
| Change bucket type                           | Re-validate the funding link on the merged next state. Reject with the goal's name, or require an explicit unlink in the same transaction.               |
| Archive bucket                               | Clear `funded_goal_id`, set `archived_at`, write an audit event, warn first naming the affected goal. Goal stays `active` and reads "No funding source". |
| Delete bucket                                | **Not available in 1B.** (F13)                                                                                                                           |
| Edit goal target / current / date / priority | Free. Recomputes the derived trajectory and required allocation. Never changes the bucket.                                                               |
| Pause goal                                   | Bucket keeps its target — the money is still budgeted. Trajectory is not shown as on-track while paused.                                                 |
| Relink goal funding                          | Atomic clear-then-set, or the unique index strands the goal unfunded. (F5)                                                                               |
| Delete goal                                  | `ON DELETE SET NULL` unlinks the bucket. Surface that the bucket's allocation is now unassigned.                                                         |

---

## Migration sequence

Forward-only, one concern per file. The composite keys of step 3 must precede the trigger in step 4, and step 5 must precede any Budgets tab work.

1. `budget_periods_unique_monthly` — partial unique index on `(user_id, year, month)`.
2. `goals_target_cents_nonnegative` — drop `> 0`, add `>= 0`.
3. `tenant_composite_keys` — `UNIQUE (user_id, id)` on goals, buckets, periods; swap the three link FKs to composite.
4. `bucket_goal_compatibility_trigger` — validates bucket type against goal type on insert and update.
5. `budget_buckets_plan_defaults` — default target, default cap, sort order, `archived_at`; backfill defaults from the current period's target rows.
6. `budget_buckets_name_unique_active` — replace the table-wide unique with a partial one.
7. `save_setup_plan_rpc` — `SECURITY INVOKER` plpgsql function taking the validated plan as `jsonb`.
8. `rename_goal_policies` — cosmetic; `savings_goals_*` → `goals_*`.

**Deployment risk.** `db-migrate.yml` applies migrations to the real database automatically on merge to `main`, with no manual gate (documented as an accepted pre-launch tradeoff in `architecture.md`). The empty-database CI job landed in PR #6 is therefore the only thing standing between a bad migration and the production schema — treat a failure there as a hard stop.

---

## Test strategy

### Domain unit tests — Vitest, no database

- Compatibility across the full matrix: five bucket types × ten goal types, asserting the exact rejection message for each invalid pair.
- Trajectory: fully funded; zero recurring commitment; exact division; remainder rounding up; projected date equal to the target date (on track, not off); projected date one day after; the fifty-year cap; and month-end arithmetic — `2026-01-31` plus one month must land on `2026-02-28`.
- Required monthly allocation: target date in the past; target date this month; already funded.
- Effective target resolution: period override present, absent, and explicitly zero — zero is a real user choice and must not fall through to the bucket default.

### Service tests — fake repositories

- Compatibility rejection on create and on update, including the type-change path that invalidates an existing link.
- Second funder rejected with a message naming the existing bucket.
- Bucket with no target row resolves to zero recurring and produces the "no recurring commitment" assumption — the F4 regression test.
- Debt goals return `unavailable` without invoking the projector.
- Archived funding bucket yields `unavailable` with the archive reason, and the goal remains `active`.

### Integration — local Supabase, Docker required

- Migrations apply cleanly to an empty database, and generated types match.
- RLS: user B cannot select or update user A's buckets, goals, or targets.
- Composite FK rejects a bucket linked to another user's goal (F9).
- Unique index rejects a second funder; trigger rejects an essential bucket linking to a goal.
- `save_setup_plan` invoked twice concurrently yields one plan and no duplicate goals.

### End-to-end — Playwright

One test proves the sprint: complete setup with a goal linked to a savings bucket → the Budgets tab shows that bucket at that target → edit the target → the Goals tab forecast moves → archive the bucket → the goal reads "No funding source". If that passes, "one object, two surfaces" is real.

Add a second assertion that the Dashboard does not use the word "remaining" while the period has no transactions (F6).

**Fixtures use synthetic amounts only** — no real balances, account numbers, or merchant names, per `rules.md` Security #1 and #2.

---

## Implementation tickets, in dependency order

1. **Reconcile scope and docs.** Resolve F0 by moving debt forecasting to Sprint 7; commit the sprint tracker; add `goals/` to the subdomain lists in `CLAUDE.md` and `architecture.md`; bring `user-stories.md` onto `main`. Docs-only; unblocks everything. _(F0, F17, F20)_
2. **Schema hardening.** Migrations 1–4: period uniqueness, target check, composite keys, compatibility trigger. _(F9, F10, F12)_
3. **Fix the index-zip in setup.** Generate bucket UUIDs client-side. _(F8)_
4. **Recurring plan defaults.** Migrations 5–6, `resolve-effective-target`, `ensureMonthlyPeriod`. This is the ticket that stops the plan vanishing on the first of the month. _(F4, F16)_
5. **Atomic setup.** The `save_setup_plan` RPC, the Zod payload schema, and `saveSetupPlan` reduced to authenticate → validate → call. _(F5, F11)_
6. **Budgets tab, read-only.** Active buckets with derived purpose and classification, planned monthly amount, cap, and funded goal; empty and loading states; no invented spend figures.
7. **Budgets tab, mutations.** Create, rename, retarget, change type, archive — server actions over `BudgetsService`, archive semantics and audit events, no delete control. _(F13)_
8. **Goals tab, read-only.** List with priority and status, progress from current versus target, the linked bucket and its monthly allocation, trajectory for non-debt goals, explicit unavailable state for debt goals.
9. **Goals tab, mutations.** Create, edit, pause, archive, change target/current/date/priority, relink funding bucket atomically. _(F14, F15)_
10. **Required-allocation solver.** Domain function plus the "to hit this date you would need $X per month" readout — what makes a target date actionable rather than decorative.
11. **Dashboard truthfulness.** Monthly Planned Allocation, goal-trajectory summary, unconditional status label removed, Safe to Spend gated behind data readiness. _(F6)_
12. **End-to-end loop test and doc sync.** The Playwright flow above, plus `data-model.md` and the `ui-tracking.md` sprint status.

Tickets 1–3 are roughly a day of work and unblock everything. Tickets 6 and 8 are independently demoable, which makes this a good sprint to review at the midpoint.

---

## Verdict

**APPROVE WITH REQUIRED CHANGES**

The intended model is right, and more of it is already built than the sprint tracker reflects. The bucket-as-recurring-allocation / goal-as-outcome split is the correct decomposition, keeping forecasts derived is the correct call, and the existing schema supports the whole loop with additive changes only — no table is wrong, no enum needs re-modelling.

What blocks implementation is not the design but four unresolved facts: a sprint scope that contradicts the debt-forecasting rule in three other documents, a recurring target that silently disappears at the start of every month, a six-write setup path with no transaction, and a Dashboard presenting three financial states it has not actually computed. Each is cheap now and expensive once real user data exists. Resolve tickets 1 through 3, then build.
