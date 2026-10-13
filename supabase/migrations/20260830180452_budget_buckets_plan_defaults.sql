-- F4: the recurring plan lives on the bucket, not only on one month's
-- target rows. A new month with no period must still have an amount to
-- snapshot. Backfill from each bucket's most recent period target so
-- existing plans survive the first rollover.

ALTER TABLE public.budget_buckets
  ADD COLUMN default_monthly_target_cents BIGINT NOT NULL DEFAULT 0
    CHECK (default_monthly_target_cents >= 0),
  ADD COLUMN default_cap_type public.cap_type NOT NULL DEFAULT 'none',
  ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN archived_at TIMESTAMPTZ;

UPDATE public.budget_buckets AS bucket
SET
  default_monthly_target_cents = latest.planned_cents,
  default_cap_type = latest.cap_type
FROM (
  SELECT DISTINCT ON (target.bucket_id)
    target.bucket_id,
    target.planned_cents,
    target.cap_type
  FROM public.budget_bucket_targets AS target
  INNER JOIN public.budget_periods AS period
    ON period.id = target.period_id
  -- Monthly periods only: a paycheck-scoped target is not a monthly plan.
  WHERE period.period_type = 'monthly'
  ORDER BY target.bucket_id, period.starts_on DESC, period.created_at DESC
) AS latest
WHERE bucket.id = latest.bucket_id;

-- Upsert the monthly period on Ticket 2's partial unique key and snapshot
-- missing target rows from bucket defaults. SECURITY INVOKER so RLS still
-- applies to the inserts.
CREATE OR REPLACE FUNCTION public.ensure_monthly_period(
  p_user_id uuid,
  p_year integer,
  p_month integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_period_id uuid;
  v_starts date;
  v_ends date;
BEGIN
  IF p_month < 1 OR p_month > 12 THEN
    RAISE EXCEPTION 'month must be between 1 and 12';
  END IF;

  v_starts := make_date(p_year, p_month, 1);
  v_ends := (v_starts + INTERVAL '1 month' - INTERVAL '1 day')::date;

  INSERT INTO public.budget_periods (
    user_id, period_type, year, month, starts_on, ends_on
  ) VALUES (
    p_user_id, 'monthly', p_year, p_month, v_starts, v_ends
  )
  ON CONFLICT (user_id, year, month) WHERE period_type = 'monthly'
  DO NOTHING
  RETURNING id INTO v_period_id;

  IF v_period_id IS NULL THEN
    SELECT id INTO STRICT v_period_id
    FROM public.budget_periods
    WHERE user_id = p_user_id
      AND period_type = 'monthly'
      AND year = p_year
      AND month = p_month;
  END IF;

  INSERT INTO public.budget_bucket_targets (
    user_id, period_id, bucket_id, planned_cents, cap_type
  )
  SELECT
    bucket.user_id,
    v_period_id,
    bucket.id,
    bucket.default_monthly_target_cents,
    bucket.default_cap_type
  FROM public.budget_buckets AS bucket
  WHERE bucket.user_id = p_user_id
    AND bucket.is_active
    AND bucket.archived_at IS NULL
  ON CONFLICT (period_id, bucket_id) DO NOTHING;

  RETURN v_period_id;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_monthly_period(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_monthly_period(uuid, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_monthly_period(uuid, integer, integer) TO service_role;
