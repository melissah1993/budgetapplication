-- F9: RLS constrains the row you write, not the row it points at.
-- Composite unique keys + composite FKs make a cross-tenant link
-- unrepresentable. ON DELETE behavior is preserved exactly.

ALTER TABLE public.goals
  ADD CONSTRAINT goals_user_id_id_key UNIQUE (user_id, id);

ALTER TABLE public.budget_buckets
  ADD CONSTRAINT budget_buckets_user_id_id_key UNIQUE (user_id, id);

ALTER TABLE public.budget_periods
  ADD CONSTRAINT budget_periods_user_id_id_key UNIQUE (user_id, id);

ALTER TABLE public.budget_buckets
  DROP CONSTRAINT budget_buckets_funded_goal_id_fkey;

ALTER TABLE public.budget_buckets
  ADD CONSTRAINT budget_buckets_funded_goal_id_fkey
  FOREIGN KEY (user_id, funded_goal_id)
  REFERENCES public.goals (user_id, id)
  ON DELETE SET NULL;

ALTER TABLE public.budget_bucket_targets
  DROP CONSTRAINT budget_bucket_targets_bucket_id_fkey;

ALTER TABLE public.budget_bucket_targets
  ADD CONSTRAINT budget_bucket_targets_bucket_id_fkey
  FOREIGN KEY (user_id, bucket_id)
  REFERENCES public.budget_buckets (user_id, id)
  ON DELETE CASCADE;

ALTER TABLE public.budget_bucket_targets
  DROP CONSTRAINT budget_bucket_targets_period_id_fkey;

ALTER TABLE public.budget_bucket_targets
  ADD CONSTRAINT budget_bucket_targets_period_id_fkey
  FOREIGN KEY (user_id, period_id)
  REFERENCES public.budget_periods (user_id, id)
  ON DELETE CASCADE;
