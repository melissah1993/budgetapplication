-- A debt-payoff goal can point at the user's own debt (rules.md Savings #14).
-- The key is composite now that the app writes goals.linked_debt_id
-- (privacy-architecture.md G17). The goal does not copy the debt's balance.

ALTER TABLE public.goals
  DROP CONSTRAINT goals_linked_debt_id_fkey;

ALTER TABLE public.goals
  ADD CONSTRAINT goals_linked_debt_fkey
    FOREIGN KEY (user_id, linked_debt_id)
    REFERENCES public.debts (user_id, id)
    ON DELETE SET NULL (linked_debt_id);

DROP FUNCTION public.save_goal(
  text, public.goal_type, bigint, bigint, integer, date, uuid, uuid
);

CREATE FUNCTION public.save_goal(
  p_name text,
  p_goal_type public.goal_type,
  p_target_cents bigint,
  p_current_cents bigint,
  p_priority integer,
  p_target_date date DEFAULT NULL,
  p_funding_bucket_id uuid DEFAULT NULL,
  p_goal_id uuid DEFAULT NULL,
  p_linked_debt_id uuid DEFAULT NULL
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
  v_linked_debt uuid := CASE
    WHEN p_goal_type IN ('debt_payoff', 'promo_payoff') THEN p_linked_debt_id
    ELSE NULL
  END;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'save_goal requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  IF v_goal_id IS NULL THEN
    INSERT INTO public.goals (
      user_id, name, goal_type, target_cents, current_cents,
      target_date, priority, status, linked_debt_id
    )
    VALUES (
      v_user, p_name, p_goal_type, p_target_cents, p_current_cents,
      p_target_date, p_priority, 'active', v_linked_debt
    )
    RETURNING id INTO v_goal_id;
  ELSE
    UPDATE public.goals
    SET
      name = p_name,
      goal_type = p_goal_type,
      target_cents = p_target_cents,
      current_cents = p_current_cents,
      target_date = p_target_date,
      priority = p_priority,
      linked_debt_id = v_linked_debt
    WHERE id = v_goal_id
      AND user_id = v_user
      AND status IN ('active', 'paused');

    IF NOT FOUND THEN
      RAISE EXCEPTION 'goal not found'
        USING ERRCODE = 'no_data_found';
    END IF;
  END IF;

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

REVOKE ALL ON FUNCTION public.save_goal(
  text, public.goal_type, bigint, bigint, integer, date, uuid, uuid, uuid
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_goal(
  text, public.goal_type, bigint, bigint, integer, date, uuid, uuid, uuid
) TO authenticated;
