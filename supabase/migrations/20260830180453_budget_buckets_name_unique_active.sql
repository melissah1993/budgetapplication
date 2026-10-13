-- F16: archived buckets must not permanently reserve their names.
-- Replace the table-wide UNIQUE (user_id, name) with a partial unique
-- index over rows that have not been archived.

DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT c.conname
  INTO constraint_name
  FROM pg_constraint c
  WHERE c.conrelid = 'public.budget_buckets'::regclass
    AND c.contype = 'u'
    AND pg_get_constraintdef(c.oid) LIKE '%(user_id, name)%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format(
      'ALTER TABLE public.budget_buckets DROP CONSTRAINT %I',
      constraint_name
    );
  END IF;
END $$;

CREATE UNIQUE INDEX budget_buckets_user_name_active_key
  ON public.budget_buckets (user_id, name)
  WHERE archived_at IS NULL;
