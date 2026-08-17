-- Append-only APR change log. Written from the repository/service layer
-- (apply_debt_apr_change) whenever debts.apr_basis_points changes — not a
-- trigger, matching the rest of the schema. APR history cannot be
-- reconstructed retroactively, so this lands with Sprint 1 goal funding.

CREATE TABLE public.debt_rate_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  debt_id UUID NOT NULL REFERENCES public.debts (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  apr_basis_points INTEGER NOT NULL CHECK (apr_basis_points >= 0),
  effective_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX debt_rate_history_debt_id_effective_at_idx
  ON public.debt_rate_history (debt_id, effective_at);

CREATE INDEX debt_rate_history_user_id_idx
  ON public.debt_rate_history (user_id);

ALTER TABLE public.debt_rate_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY debt_rate_history_select
  ON public.debt_rate_history FOR SELECT USING (user_id = auth.uid());
CREATE POLICY debt_rate_history_insert
  ON public.debt_rate_history FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY debt_rate_history_update
  ON public.debt_rate_history FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY debt_rate_history_delete
  ON public.debt_rate_history FOR DELETE USING (user_id = auth.uid());

-- One contribution ledger row per realized paycheck allocation. Partial unique
-- index so manual contributions (null source) remain free to repeat.
CREATE UNIQUE INDEX goal_contributions_source_allocation_id_uidx
  ON public.goal_contributions (source_allocation_id)
  WHERE source_allocation_id IS NOT NULL;

-- Atomic APR update + history insert so a changed rate never lands without
-- a history row. SECURITY INVOKER keeps RLS in force.
CREATE OR REPLACE FUNCTION public.apply_debt_apr_change(
  p_debt_id uuid,
  p_apr_basis_points integer,
  p_effective_at timestamptz
) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_current_apr integer;
  v_history_id uuid;
BEGIN
  SELECT user_id, apr_basis_points
    INTO v_user_id, v_current_apr
  FROM public.debts
  WHERE id = p_debt_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'debt not found';
  END IF;

  IF v_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  IF v_current_apr IS NOT DISTINCT FROM p_apr_basis_points THEN
    RETURN NULL;
  END IF;

  UPDATE public.debts
  SET apr_basis_points = p_apr_basis_points
  WHERE id = p_debt_id;

  INSERT INTO public.debt_rate_history (
    debt_id, user_id, apr_basis_points, effective_at
  )
  VALUES (p_debt_id, v_user_id, p_apr_basis_points, p_effective_at)
  RETURNING id INTO v_history_id;

  RETURN v_history_id;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_debt_apr_change(uuid, integer, timestamptz)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_debt_apr_change(uuid, integer, timestamptz)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_debt_apr_change(uuid, integer, timestamptz)
  TO service_role;
