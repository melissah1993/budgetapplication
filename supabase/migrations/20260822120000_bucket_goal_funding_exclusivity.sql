-- Bucket-goal funding exclusivity
--
-- rules.md Savings and goals #10: "A goal may be funded by at most one
-- compatible bucket." BudgetsService checks this before writing, but two
-- concurrent writers can both pass that check; only a constraint settles it.
--
-- Partial so the many buckets with no funding link are unaffected — NULLs are
-- distinct in a unique index, but stating the predicate keeps the index small
-- and its intent explicit.

CREATE UNIQUE INDEX IF NOT EXISTS budget_buckets_funded_goal_id_key
  ON public.budget_buckets (funded_goal_id)
  WHERE funded_goal_id IS NOT NULL;
