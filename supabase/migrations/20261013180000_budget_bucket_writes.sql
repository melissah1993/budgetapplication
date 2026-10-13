-- Budgets tab writes (Sprint 1B ticket 8).
--
-- Each of these changes more than one row, and no intermediate state may be
-- observed: a bucket with no target row contributes zero and instantly marks
-- its goal off track; an archive without its audit row is unaccounted for.
-- A plpgsql function body runs in the calling statement's transaction.
--
-- Both are SECURITY INVOKER: RLS applies to every statement and the owner is
-- auth.uid(), never an argument.

-- Creates a bucket (p_bucket_id omitted) or edits one, and makes the monthly
-- amount take effect now and from now on: it becomes the bucket's recurring
-- default and the current month's target. Earlier months are not touched.
CREATE OR REPLACE FUNCTION public.save_budget_bucket(
  p_name text,
  p_bucket_type public.bucket_type,
  p_monthly_target_cents bigint,
  p_cap_type public.cap_type,
  p_year integer,
  p_month integer,
  p_bucket_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_bucket_id uuid := p_bucket_id;
  v_period_id uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'save_budget_bucket requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  IF v_bucket_id IS NULL THEN
    INSERT INTO public.budget_buckets (
      user_id, name, bucket_type,
      default_monthly_target_cents, default_cap_type, sort_order
    )
    VALUES (
      v_user, p_name, p_bucket_type,
      p_monthly_target_cents, p_cap_type,
      -- New buckets go to the end of the user's list.
      COALESCE(
        (SELECT max(sort_order) + 1
         FROM public.budget_buckets
         WHERE user_id = v_user AND archived_at IS NULL),
        0
      )
    )
    RETURNING id INTO v_bucket_id;
  ELSE
    UPDATE public.budget_buckets
    SET
      name = p_name,
      bucket_type = p_bucket_type,
      default_monthly_target_cents = p_monthly_target_cents,
      default_cap_type = p_cap_type
    WHERE id = v_bucket_id
      AND user_id = v_user
      AND archived_at IS NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'budget bucket not found'
        USING ERRCODE = 'no_data_found';
    END IF;
  END IF;

  v_period_id := public.ensure_monthly_period(v_user, p_year, p_month);

  INSERT INTO public.budget_bucket_targets (
    user_id, period_id, bucket_id, planned_cents, cap_type
  )
  VALUES (
    v_user, v_period_id, v_bucket_id, p_monthly_target_cents, p_cap_type
  )
  ON CONFLICT (period_id, bucket_id) DO UPDATE
  SET
    planned_cents = EXCLUDED.planned_cents,
    cap_type = EXCLUDED.cap_type;

  RETURN v_bucket_id;
END;
$$;

-- Archives or restores a bucket and records it. There is no delete:
-- transactions, categorization rules, and recurring bills reference buckets
-- ON DELETE SET NULL, so a delete would silently strip history.
--
-- Archiving removes the funding, not the intention: the link to a funded goal
-- is cleared and the goal itself is left exactly as it was. Returns the id of
-- the goal that lost its funding, or null. Restoring does not re-link.
CREATE OR REPLACE FUNCTION public.set_budget_bucket_archived(
  p_bucket_id uuid,
  p_archived boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_unlinked_goal_id uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'set_budget_bucket_archived requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  IF p_archived THEN
    SELECT funded_goal_id
    INTO v_unlinked_goal_id
    FROM public.budget_buckets
    WHERE id = p_bucket_id
      AND user_id = v_user
      AND archived_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'budget bucket not found'
        USING ERRCODE = 'no_data_found';
    END IF;

    UPDATE public.budget_buckets
    SET
      is_active = false,
      archived_at = now(),
      funded_goal_id = NULL
    WHERE id = p_bucket_id;

    -- Opaque ids only: no names or amounts in the audit trail.
    INSERT INTO public.audit_events (
      user_id, event_type, entity_type, entity_id, metadata
    )
    VALUES (
      v_user, 'bucket_archived', 'budget_bucket', p_bucket_id,
      jsonb_build_object('unlinked_goal_id', v_unlinked_goal_id)
    );
  ELSE
    UPDATE public.budget_buckets
    SET
      is_active = true,
      archived_at = NULL
    WHERE id = p_bucket_id
      AND user_id = v_user
      AND archived_at IS NOT NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'budget bucket not found'
        USING ERRCODE = 'no_data_found';
    END IF;

    INSERT INTO public.audit_events (
      user_id, event_type, entity_type, entity_id
    )
    VALUES (v_user, 'bucket_restored', 'budget_bucket', p_bucket_id);
  END IF;

  RETURN v_unlinked_goal_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_budget_bucket(
  text, public.bucket_type, bigint, public.cap_type, integer, integer, uuid
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_budget_bucket(
  text, public.bucket_type, bigint, public.cap_type, integer, integer, uuid
) TO authenticated;

REVOKE ALL ON FUNCTION public.set_budget_bucket_archived(uuid, boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_budget_bucket_archived(uuid, boolean)
  TO authenticated;
