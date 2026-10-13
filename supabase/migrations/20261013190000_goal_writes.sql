-- Goals tab writes (Sprint 1B ticket 10).
--
-- Both functions are SECURITY INVOKER: RLS applies to every statement and the
-- owner is auth.uid(), never an argument.

-- Creates a goal (p_goal_id omitted) or edits one, and sets which bucket funds
-- it, in one transaction.
--
-- The funding link lives on the bucket (budget_buckets.funded_goal_id) and a
-- goal has at most one funder. Moving a goal to a different bucket is
-- therefore two row updates: clear the old link, set the new one. Done
-- separately, a failure between them strands the goal unfunded, and done in
-- the wrong order the one-funder-per-goal index rejects the second write.
--
-- Changing a goal never changes a bucket's amount. Only the link moves.
CREATE OR REPLACE FUNCTION public.save_goal(
  p_name text,
  p_goal_type public.goal_type,
  p_target_cents bigint,
  p_current_cents bigint,
  p_priority integer,
  p_target_date date DEFAULT NULL,
  p_funding_bucket_id uuid DEFAULT NULL,
  p_goal_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_goal_id uuid := p_goal_id;
  v_current_link uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'save_goal requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  IF v_goal_id IS NULL THEN
    INSERT INTO public.goals (
      user_id, name, goal_type, target_cents, current_cents,
      target_date, priority, status
    )
    VALUES (
      v_user, p_name, p_goal_type, p_target_cents, p_current_cents,
      p_target_date, p_priority, 'active'
    )
    RETURNING id INTO v_goal_id;
  ELSE
    -- Completed and archived goals are reactivated before they are edited.
    UPDATE public.goals
    SET
      name = p_name,
      goal_type = p_goal_type,
      target_cents = p_target_cents,
      current_cents = p_current_cents,
      target_date = p_target_date,
      priority = p_priority
    WHERE id = v_goal_id
      AND user_id = v_user
      AND status IN ('active', 'paused');

    IF NOT FOUND THEN
      RAISE EXCEPTION 'goal not found'
        USING ERRCODE = 'no_data_found';
    END IF;
  END IF;

  -- Release any bucket that funds this goal but is not the requested one.
  UPDATE public.budget_buckets
  SET funded_goal_id = NULL
  WHERE user_id = v_user
    AND funded_goal_id = v_goal_id
    AND id IS DISTINCT FROM p_funding_bucket_id;

  IF p_funding_bucket_id IS NOT NULL THEN
    SELECT funded_goal_id
    INTO v_current_link
    FROM public.budget_buckets
    WHERE id = p_funding_bucket_id
      AND user_id = v_user
      AND archived_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'funding bucket not found'
        USING ERRCODE = 'no_data_found';
    END IF;

    -- A bucket funds at most one goal; taking one from another goal is never
    -- implicit.
    IF v_current_link IS NOT NULL AND v_current_link <> v_goal_id THEN
      RAISE EXCEPTION 'funding bucket already funds another goal'
        USING ERRCODE = 'unique_violation';
    END IF;

    UPDATE public.budget_buckets
    SET funded_goal_id = v_goal_id
    WHERE id = p_funding_bucket_id;
  END IF;

  RETURN v_goal_id;
END;
$$;

-- Changes a goal's status and records it.
--
-- Completing or archiving ('cancelled') a goal releases its funding bucket:
-- the bucket stays in the plan with its amount, no longer assigned to a goal.
-- Pausing keeps the link — the money is still budgeted. Reactivating does not
-- restore a released link. Returns the id of the bucket that was released, or
-- null. There is no delete.
CREATE OR REPLACE FUNCTION public.set_goal_status(
  p_goal_id uuid,
  p_status public.goal_status
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_from public.goal_status;
  v_released_bucket_id uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'set_goal_status requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  SELECT status
  INTO v_from
  FROM public.goals
  WHERE id = p_goal_id
    AND user_id = v_user
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'goal not found'
      USING ERRCODE = 'no_data_found';
  END IF;

  IF v_from = p_status THEN
    RETURN NULL;
  END IF;

  UPDATE public.goals
  SET status = p_status
  WHERE id = p_goal_id;

  IF p_status IN ('completed', 'cancelled') THEN
    UPDATE public.budget_buckets
    SET funded_goal_id = NULL
    WHERE user_id = v_user
      AND funded_goal_id = p_goal_id
    RETURNING id INTO v_released_bucket_id;
  END IF;

  -- Opaque ids and status names only: no goal names or amounts.
  INSERT INTO public.audit_events (
    user_id, event_type, entity_type, entity_id, metadata
  )
  VALUES (
    v_user, 'goal_status_changed', 'goal', p_goal_id,
    jsonb_build_object(
      'from', v_from,
      'to', p_status,
      'released_bucket_id', v_released_bucket_id
    )
  );

  RETURN v_released_bucket_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_goal(
  text, public.goal_type, bigint, bigint, integer, date, uuid, uuid
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_goal(
  text, public.goal_type, bigint, bigint, integer, date, uuid, uuid
) TO authenticated;

REVOKE ALL ON FUNCTION public.set_goal_status(uuid, public.goal_status)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_goal_status(uuid, public.goal_status)
  TO authenticated;
