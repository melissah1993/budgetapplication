-- F5: first-run setup as one transaction.
--
-- The setup action used to issue six dependent PostgREST writes (clear starter
-- buckets, create period, insert goals, insert buckets, insert targets, stamp
-- onboarded_at). A failure between any two left a broken plan, and a retry
-- after the goals insert duplicated every goal. A plpgsql function body runs
-- inside the calling statement's transaction, so any error here rolls back
-- every write below.
--
-- SECURITY INVOKER: RLS still applies to every statement, and identity comes
-- from auth.uid() rather than from the payload. A definer-rights function
-- taking a user-supplied jsonb plan would be a privilege-escalation surface.
--
-- Payload shape (built and validated by the server action; ids are UUIDs
-- generated server-side so buckets can reference goals without relying on
-- RETURNING order):
--   {
--     "goals":   [{ id, name, goal_type, target_cents, current_cents,
--                   target_date, priority }],
--     "buckets": [{ id, name, bucket_type, funded_goal_id,
--                   monthly_target_cents, cap_type, sort_order }]
--   }

CREATE OR REPLACE FUNCTION public.save_setup_plan(
  p_plan jsonb,
  p_year integer,
  p_month integer
)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_onboarded_at timestamptz;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'save_setup_plan requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  -- The row lock serializes concurrent submissions (double click, two tabs):
  -- the second caller waits here, then reads onboarded_at as set and writes
  -- nothing.
  SELECT onboarded_at
  INTO v_onboarded_at
  FROM public.profiles
  WHERE id = v_user
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile not found for the current user';
  END IF;

  IF v_onboarded_at IS NOT NULL THEN
    RETURN 'already_onboarded';
  END IF;

  -- Retire the signup starter buckets. Archive rather than delete: the FKs
  -- from transactions, categorization_rules, and recurring_bills are
  -- ON DELETE SET NULL, so a delete would silently strip categorization from
  -- anything that already points at them. Archiving also frees their names
  -- (budget_buckets_user_name_active_key covers unarchived rows only).
  UPDATE public.budget_buckets
  SET
    is_active = false,
    archived_at = now(),
    funded_goal_id = NULL
  WHERE user_id = v_user
    AND archived_at IS NULL;

  -- is_emergency is not written: it is derived from goal_type.
  INSERT INTO public.goals (
    id, user_id, name, goal_type, target_cents, current_cents,
    target_date, priority, status
  )
  SELECT
    goal.id,
    v_user,
    goal.name,
    goal.goal_type,
    goal.target_cents,
    goal.current_cents,
    goal.target_date,
    goal.priority,
    'active'
  FROM jsonb_to_recordset(COALESCE(p_plan -> 'goals', '[]'::jsonb)) AS goal(
    id uuid,
    name text,
    goal_type public.goal_type,
    target_cents bigint,
    current_cents bigint,
    target_date date,
    priority integer
  );

  -- The monthly amount is stored on the bucket itself, so a bucket and its
  -- target can never be paired by position.
  INSERT INTO public.budget_buckets (
    id, user_id, name, bucket_type, funded_goal_id,
    default_monthly_target_cents, default_cap_type, sort_order
  )
  SELECT
    bucket.id,
    v_user,
    bucket.name,
    bucket.bucket_type,
    bucket.funded_goal_id,
    bucket.monthly_target_cents,
    bucket.cap_type,
    bucket.sort_order
  FROM jsonb_to_recordset(COALESCE(p_plan -> 'buckets', '[]'::jsonb)) AS bucket(
    id uuid,
    name text,
    bucket_type public.bucket_type,
    funded_goal_id uuid,
    monthly_target_cents bigint,
    cap_type public.cap_type,
    sort_order integer
  );

  -- One code path creates period target rows: the same snapshot that
  -- materializes every later month.
  PERFORM public.ensure_monthly_period(v_user, p_year, p_month);

  -- Stamped in the same transaction, so a plan without the flag or a flag
  -- without a plan is unrepresentable.
  UPDATE public.profiles
  SET onboarded_at = now()
  WHERE id = v_user;

  RETURN 'saved';
END;
$$;

REVOKE ALL ON FUNCTION public.save_setup_plan(jsonb, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_setup_plan(jsonb, integer, integer) TO authenticated;
