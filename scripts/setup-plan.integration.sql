-- Setup plan, recurring plan, and bucket write acceptance (F4, F5, F13, F16).
-- Synthetic users and amounts only. Run with psql as postgres against a
-- migrated local database; the script switches to the `authenticated` role
-- with a JWT subject wherever RLS and auth.uid() must apply.

DELETE FROM auth.users
WHERE email LIKE 'setup.plan.%@example.test';

CREATE FUNCTION pg_temp.expect_true(ok boolean, message text)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  IF ok IS NOT TRUE THEN
    RAISE EXCEPTION 'assertion failed: %', message;
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- Two confirmed users. handle_new_user seeds a profile and 14 starter buckets.
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
SELECT
  '00000000-0000-0000-0000-000000000000',
  gen_random_uuid(),
  'authenticated',
  'authenticated',
  label || '@example.test',
  crypt('not-a-real-password', gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
FROM (
  VALUES
    ('setup.plan.a'),
    ('setup.plan.b')
) AS labels(label);

SELECT id AS user_a FROM auth.users WHERE email = 'setup.plan.a@example.test' \gset
SELECT id AS user_b FROM auth.users WHERE email = 'setup.plan.b@example.test' \gset

SELECT
  gen_random_uuid() AS goal_trip,
  gen_random_uuid() AS goal_card,
  gen_random_uuid() AS bucket_housing,
  gen_random_uuid() AS bucket_savings,
  gen_random_uuid() AS bucket_debt
\gset

-- "Housing" and "Savings" deliberately reuse starter-bucket names: archiving
-- the starters must free those names (F16).
SELECT jsonb_build_object(
  'goals', jsonb_build_array(
    jsonb_build_object(
      'id', :'goal_trip', 'name', 'Trip', 'goal_type', 'travel',
      'target_cents', 200000, 'current_cents', 30000,
      'target_date', '2027-06-01', 'priority', 2
    ),
    jsonb_build_object(
      'id', :'goal_card', 'name', 'Pay Off Card', 'goal_type', 'debt_payoff',
      'target_cents', 340000, 'current_cents', 0,
      'target_date', NULL, 'priority', 1
    )
  ),
  'buckets', jsonb_build_array(
    jsonb_build_object(
      'id', :'bucket_housing', 'name', 'Housing', 'bucket_type', 'essential',
      'funded_goal_id', NULL, 'monthly_target_cents', 120000,
      'cap_type', 'hard', 'sort_order', 0
    ),
    jsonb_build_object(
      'id', :'bucket_savings', 'name', 'Savings', 'bucket_type', 'savings',
      'funded_goal_id', :'goal_trip', 'monthly_target_cents', 20000,
      'cap_type', 'none', 'sort_order', 1
    ),
    jsonb_build_object(
      'id', :'bucket_debt', 'name', 'Debt Payments', 'bucket_type', 'debt',
      'funded_goal_id', :'goal_card', 'monthly_target_cents', 25000,
      'cap_type', 'none', 'sort_order', 2
    )
  )
)::text AS plan_a
\gset

-- ---------------------------------------------------------------------------
-- Both functions run with the caller's rights, and anon cannot call setup.
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect_true(
  (SELECT bool_and(NOT prosecdef)
   FROM pg_proc
   WHERE pronamespace = 'public'::regnamespace
     AND proname IN ('save_setup_plan', 'ensure_monthly_period')),
  'save_setup_plan and ensure_monthly_period are SECURITY INVOKER'
);

SELECT pg_temp.expect_true(
  NOT has_function_privilege(
    'anon', 'public.save_setup_plan(jsonb, integer, integer)', 'EXECUTE'
  ),
  'anon cannot execute save_setup_plan'
);

-- ---------------------------------------------------------------------------
-- F5: without an authenticated subject the function refuses to run.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  BEGIN
    PERFORM public.save_setup_plan('{}'::jsonb, 2026, 10);
    RAISE EXCEPTION 'expected save_setup_plan to reject a call with no user';
  EXCEPTION
    WHEN invalid_authorization_specification THEN
      NULL;
  END;
END $$;

-- ---------------------------------------------------------------------------
-- F5: the happy path writes the whole plan as user A.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.save_setup_plan(:'plan_a'::jsonb, 2026, 10) AS outcome_first \gset
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(:'outcome_first' = 'saved', 'first save returns saved');

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.budget_buckets
   WHERE user_id = :'user_a' AND archived_at IS NULL AND is_active) = 3,
  'user A has exactly the three planned buckets active'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.budget_buckets
   WHERE user_id = :'user_a' AND archived_at IS NOT NULL AND NOT is_active
     AND is_system) = 14,
  'the 14 starter buckets are archived, not deleted'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.goals WHERE user_id = :'user_a') = 2,
  'user A has two goals'
);

SELECT pg_temp.expect_true(
  (SELECT funded_goal_id FROM public.budget_buckets
   WHERE id = :'bucket_savings') = :'goal_trip'::uuid,
  'the Savings bucket funds the Trip goal'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.budget_periods
   WHERE user_id = :'user_a' AND period_type = 'monthly'
     AND year = 2026 AND month = 10) = 1,
  'one monthly period exists for October 2026'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) = 3
      AND bool_and(target.planned_cents = bucket.default_monthly_target_cents)
      AND bool_and(target.cap_type = bucket.default_cap_type)
      AND sum(target.planned_cents) = 165000
   FROM public.budget_bucket_targets AS target
   JOIN public.budget_buckets AS bucket ON bucket.id = target.bucket_id
   JOIN public.budget_periods AS period ON period.id = target.period_id
   WHERE period.user_id = :'user_a' AND period.year = 2026
     AND period.month = 10),
  'October has one target per planned bucket, equal to that bucket''s amount'
);

SELECT pg_temp.expect_true(
  (SELECT onboarded_at IS NOT NULL FROM public.profiles WHERE id = :'user_a'),
  'user A is marked onboarded'
);

-- ---------------------------------------------------------------------------
-- F5: a repeat submission is a no-op, not a duplicate plan.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.save_setup_plan(:'plan_a'::jsonb, 2026, 10) AS outcome_second \gset
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  :'outcome_second' = 'already_onboarded',
  'second save returns already_onboarded'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.goals WHERE user_id = :'user_a') = 2
  AND (SELECT count(*) FROM public.budget_buckets
       WHERE user_id = :'user_a') = 17,
  'the repeat submission wrote no goals or buckets'
);

-- ---------------------------------------------------------------------------
-- F5: a failure partway through leaves nothing behind (user B).
-- The second bucket violates the non-negative check after the goal and the
-- first bucket would already have been written.
-- ---------------------------------------------------------------------------
SELECT set_config('test.user_b', :'user_b', false);

SELECT set_config(
  'test.plan_b_bad',
  jsonb_build_object(
    'goals', jsonb_build_array(
      jsonb_build_object(
        'id', gen_random_uuid(), 'name', 'Rainy Day',
        'goal_type', 'emergency_fund', 'target_cents', 500000,
        'current_cents', 0, 'target_date', NULL, 'priority', 1
      )
    ),
    'buckets', jsonb_build_array(
      jsonb_build_object(
        'id', gen_random_uuid(), 'name', 'Groceries',
        'bucket_type', 'essential', 'funded_goal_id', NULL,
        'monthly_target_cents', 65000, 'cap_type', 'soft', 'sort_order', 0
      ),
      jsonb_build_object(
        'id', gen_random_uuid(), 'name', 'Broken',
        'bucket_type', 'discretionary', 'funded_goal_id', NULL,
        'monthly_target_cents', -1, 'cap_type', 'none', 'sort_order', 1
      )
    )
  )::text,
  false
);

DO $$
DECLARE
  v_user uuid := current_setting('test.user_b')::uuid;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text,
    true
  );
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.save_setup_plan(
      current_setting('test.plan_b_bad')::jsonb, 2026, 10
    );
    RAISE EXCEPTION 'expected save_setup_plan to fail on a negative amount';
  EXCEPTION
    WHEN check_violation THEN
      NULL;
  END;
  RESET ROLE;
END $$;

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.goals WHERE user_id = :'user_b') = 0,
  'a failed save leaves no goals'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.budget_buckets
   WHERE user_id = :'user_b' AND archived_at IS NULL AND is_active) = 14
  AND (SELECT count(*) FROM public.budget_buckets
       WHERE user_id = :'user_b') = 14,
  'a failed save leaves the starter buckets untouched'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.budget_periods WHERE user_id = :'user_b') = 0,
  'a failed save leaves no budget period'
);

SELECT pg_temp.expect_true(
  (SELECT onboarded_at IS NULL FROM public.profiles WHERE id = :'user_b'),
  'a failed save leaves the user not onboarded'
);

-- ---------------------------------------------------------------------------
-- Tenant isolation: user B cannot link a bucket to user A's goal.
-- The goal is one nothing funds yet, so the composite foreign key is what
-- rejects the link rather than the one-funder-per-goal index.
-- ---------------------------------------------------------------------------
INSERT INTO public.goals (user_id, name, target_cents)
VALUES (:'user_a', 'Unfunded goal', 1000)
RETURNING id AS goal_unfunded \gset

SELECT set_config(
  'test.plan_b_cross',
  jsonb_build_object(
    'goals', '[]'::jsonb,
    'buckets', jsonb_build_array(
      jsonb_build_object(
        'id', gen_random_uuid(), 'name', 'Borrowed link',
        'bucket_type', 'savings', 'funded_goal_id', :'goal_unfunded',
        'monthly_target_cents', 1000, 'cap_type', 'none', 'sort_order', 0
      )
    )
  )::text,
  false
);

DO $$
DECLARE
  v_user uuid := current_setting('test.user_b')::uuid;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text,
    true
  );
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.save_setup_plan(
      current_setting('test.plan_b_cross')::jsonb, 2026, 10
    );
    RAISE EXCEPTION 'expected a cross-tenant funding link to be rejected';
  EXCEPTION
    WHEN foreign_key_violation THEN
      NULL;
  END;
  RESET ROLE;
END $$;

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.budget_buckets
   WHERE user_id = :'user_b' AND name = 'Borrowed link') = 0
  AND (SELECT onboarded_at IS NULL FROM public.profiles WHERE id = :'user_b'),
  'the rejected cross-tenant plan wrote nothing'
);

-- ---------------------------------------------------------------------------
-- Tenant isolation: user B cannot open a period for user A.
-- ---------------------------------------------------------------------------
SELECT set_config('test.user_a', :'user_a', false);

DO $$
DECLARE
  v_user uuid := current_setting('test.user_b')::uuid;
  v_other uuid := current_setting('test.user_a')::uuid;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text,
    true
  );
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.ensure_monthly_period(v_other, 2027, 1);
    RAISE EXCEPTION 'expected RLS to reject a period for another user';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;
  RESET ROLE;
END $$;

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.budget_periods
   WHERE user_id = :'user_a' AND year = 2027 AND month = 1) = 0,
  'no period was created for user A by user B'
);

-- ---------------------------------------------------------------------------
-- F4: a new month is materialized from the recurring plan, exactly once.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.ensure_monthly_period(:'user_a', 2026, 11) AS period_nov \gset
SELECT public.ensure_monthly_period(:'user_a', 2026, 11) AS period_nov_again \gset
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  :'period_nov' = :'period_nov_again',
  'ensuring the same month twice returns the same period'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) = 3 AND sum(planned_cents) = 165000
   FROM public.budget_bucket_targets
   WHERE period_id = :'period_nov'),
  'November carries the plan forward: three targets totalling the plan'
);

-- ---------------------------------------------------------------------------
-- F4: an explicit monthly override — including zero — survives, a changed
-- plan applies only to months not yet opened, and history is not rewritten.
-- ---------------------------------------------------------------------------
UPDATE public.budget_bucket_targets
SET planned_cents = 0
WHERE period_id = :'period_nov'
  AND bucket_id = :'bucket_savings';

UPDATE public.budget_buckets
SET default_monthly_target_cents = 30000
WHERE id = :'bucket_savings';

BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.ensure_monthly_period(:'user_a', 2026, 11) AS period_nov_third \gset
SELECT public.ensure_monthly_period(:'user_a', 2026, 12) AS period_dec \gset
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT planned_cents FROM public.budget_bucket_targets
   WHERE period_id = :'period_nov' AND bucket_id = :'bucket_savings') = 0,
  'November''s explicit zero override is preserved'
);

SELECT pg_temp.expect_true(
  (SELECT planned_cents FROM public.budget_bucket_targets
   WHERE period_id = :'period_dec' AND bucket_id = :'bucket_savings') = 30000,
  'December picks up the changed plan'
);

SELECT pg_temp.expect_true(
  (SELECT target.planned_cents
   FROM public.budget_bucket_targets AS target
   JOIN public.budget_periods AS period ON period.id = target.period_id
   WHERE period.user_id = :'user_a' AND period.year = 2026
     AND period.month = 10 AND target.bucket_id = :'bucket_savings') = 20000,
  'October keeps the amount it was planned with'
);

-- ---------------------------------------------------------------------------
-- F4: an archived bucket is not carried into a new month.
-- ---------------------------------------------------------------------------
UPDATE public.budget_buckets
SET is_active = false, archived_at = now(), funded_goal_id = NULL
WHERE id = :'bucket_debt';

BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.ensure_monthly_period(:'user_a', 2027, 2) AS period_feb \gset
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.budget_bucket_targets
   WHERE period_id = :'period_feb') = 2,
  'February has targets for the two remaining active buckets only'
);

-- ===========================================================================
-- Budgets tab writes (ticket 8): save_budget_bucket, set_budget_bucket_archived
-- State here: user A has Housing and Savings active (Savings funds the Trip
-- goal) and Debt Payments archived. February 2027 is the open month.
-- ===========================================================================

SELECT pg_temp.expect_true(
  (SELECT bool_and(NOT prosecdef)
   FROM pg_proc
   WHERE pronamespace = 'public'::regnamespace
     AND proname IN ('save_budget_bucket', 'set_budget_bucket_archived')),
  'bucket write functions are SECURITY INVOKER'
);

SELECT set_config('test.bucket_housing', :'bucket_housing', false);
SELECT set_config('test.bucket_savings', :'bucket_savings', false);

-- ---------------------------------------------------------------------------
-- Creating a bucket always produces its target row for the open month.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.save_budget_bucket(
  'Dining', 'discretionary', 30000, 'soft', 2027, 2
) AS bucket_dining \gset
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT default_monthly_target_cents = 30000
      AND default_cap_type = 'soft'
      AND sort_order = 2
      AND user_id = :'user_a'
   FROM public.budget_buckets WHERE id = :'bucket_dining'),
  'the new bucket stores its amount and limit and goes last in the list'
);

SELECT pg_temp.expect_true(
  (SELECT planned_cents = 30000 AND cap_type = 'soft'
   FROM public.budget_bucket_targets
   WHERE period_id = :'period_feb' AND bucket_id = :'bucket_dining'),
  'the new bucket has a target row for the open month'
);

-- ---------------------------------------------------------------------------
-- Editing updates the same bucket; the amount applies to the open month and
-- the recurring default, and earlier months keep what they were planned with.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.save_budget_bucket(
  'Dining out', 'discretionary', 35000, 'hard', 2027, 2, :'bucket_dining'
) AS bucket_dining_again \gset
SELECT public.save_budget_bucket(
  'Housing', 'essential', 130000, 'hard', 2027, 2, :'bucket_housing'
) AS bucket_housing_again \gset
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  :'bucket_dining_again' = :'bucket_dining'
  AND (SELECT count(*) FROM public.budget_buckets
       WHERE user_id = :'user_a' AND name IN ('Dining', 'Dining out')) = 1,
  'editing a bucket updates the same row and creates no duplicate'
);

SELECT pg_temp.expect_true(
  (SELECT name = 'Dining out'
      AND default_monthly_target_cents = 35000
      AND default_cap_type = 'hard'
   FROM public.budget_buckets WHERE id = :'bucket_dining')
  AND (SELECT planned_cents = 35000 AND cap_type = 'hard'
       FROM public.budget_bucket_targets
       WHERE period_id = :'period_feb' AND bucket_id = :'bucket_dining'),
  'the edited amount is both the recurring default and the open month target'
);

SELECT pg_temp.expect_true(
  (SELECT planned_cents FROM public.budget_bucket_targets
   WHERE period_id = :'period_feb' AND bucket_id = :'bucket_housing') = 130000
  AND (SELECT bool_and(target.planned_cents = 120000) AND count(*) = 3
       FROM public.budget_bucket_targets AS target
       JOIN public.budget_periods AS period ON period.id = target.period_id
       WHERE target.bucket_id = :'bucket_housing'
         AND period.year = 2026),
  'changing an amount leaves every earlier month as it was planned'
);

-- ---------------------------------------------------------------------------
-- A second active bucket cannot take a name already in use.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_user uuid := current_setting('test.user_a')::uuid;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text,
    true
  );
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.save_budget_bucket(
      'Housing', 'essential', 100, 'none', 2027, 2
    );
    RAISE EXCEPTION 'expected a duplicate active bucket name to be rejected';
  EXCEPTION
    WHEN unique_violation THEN
      NULL;
  END;
  RESET ROLE;
END $$;

-- Two rows carry the name: the active bucket and the archived signup starter.
SELECT pg_temp.expect_true(
  (SELECT count(*) FILTER (WHERE archived_at IS NULL) = 1 AND count(*) = 2
   FROM public.budget_buckets
   WHERE user_id = :'user_a' AND name = 'Housing'),
  'the rejected duplicate wrote nothing'
);

-- ---------------------------------------------------------------------------
-- Tenant isolation: user B can neither edit nor archive user A's bucket.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_user uuid := current_setting('test.user_b')::uuid;
  v_bucket uuid := current_setting('test.bucket_housing')::uuid;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text,
    true
  );
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.save_budget_bucket(
      'Hijacked', 'essential', 1, 'none', 2027, 2, v_bucket
    );
    RAISE EXCEPTION 'expected an edit of another user''s bucket to be rejected';
  EXCEPTION
    WHEN no_data_found THEN
      NULL;
  END;
  BEGIN
    PERFORM public.set_budget_bucket_archived(v_bucket, true);
    RAISE EXCEPTION 'expected an archive of another user''s bucket to be rejected';
  EXCEPTION
    WHEN no_data_found THEN
      NULL;
  END;
  RESET ROLE;
END $$;

SELECT pg_temp.expect_true(
  (SELECT name = 'Housing' AND archived_at IS NULL AND is_active
      AND default_monthly_target_cents = 130000
   FROM public.budget_buckets WHERE id = :'bucket_housing'),
  'user A''s bucket is untouched by user B'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.budget_periods WHERE user_id = :'user_b') = 0,
  'user B''s rejected write opened no period'
);

-- ---------------------------------------------------------------------------
-- Archiving a funding bucket clears the link, leaves the goal active, and
-- writes an audit event that names no one and no amount.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.set_budget_bucket_archived(:'bucket_savings', true)
  AS unlinked_goal \gset
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  :'unlinked_goal' = :'goal_trip',
  'archiving reports the goal that lost its funding'
);

SELECT pg_temp.expect_true(
  (SELECT archived_at IS NOT NULL AND NOT is_active AND funded_goal_id IS NULL
   FROM public.budget_buckets WHERE id = :'bucket_savings'),
  'the archived bucket is inactive and no longer linked to a goal'
);

SELECT pg_temp.expect_true(
  (SELECT status = 'active' FROM public.goals WHERE id = :'goal_trip'),
  'the goal that lost its funding stays active'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) = 1
      AND bool_and(user_id = :'user_a')
      AND bool_and(entity_type = 'budget_bucket')
      AND bool_and(metadata = jsonb_build_object('unlinked_goal_id', :'goal_trip'))
   FROM public.audit_events
   WHERE entity_id = :'bucket_savings' AND event_type = 'bucket_archived'),
  'one audit event records the archive, with ids only'
);

-- ---------------------------------------------------------------------------
-- Restoring brings the bucket back without restoring its goal link.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.set_budget_bucket_archived(:'bucket_savings', false);
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT archived_at IS NULL AND is_active AND funded_goal_id IS NULL
   FROM public.budget_buckets WHERE id = :'bucket_savings'),
  'the restored bucket is active and still unlinked'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.audit_events
   WHERE entity_id = :'bucket_savings' AND event_type = 'bucket_restored') = 1,
  'one audit event records the restore'
);

-- ---------------------------------------------------------------------------
-- An archived bucket cannot be restored over a name now in use.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.set_budget_bucket_archived(:'bucket_dining', true);
SELECT public.save_budget_bucket(
  'Dining out', 'discretionary', 10000, 'none', 2027, 2
) AS bucket_dining_new \gset
RESET ROLE;
COMMIT;

SELECT set_config('test.bucket_dining', :'bucket_dining', false);

DO $$
DECLARE
  v_user uuid := current_setting('test.user_a')::uuid;
  v_bucket uuid := current_setting('test.bucket_dining')::uuid;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text,
    true
  );
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.set_budget_bucket_archived(v_bucket, false);
    RAISE EXCEPTION 'expected a restore over a name in use to be rejected';
  EXCEPTION
    WHEN unique_violation THEN
      NULL;
  END;
  RESET ROLE;
END $$;

SELECT pg_temp.expect_true(
  (SELECT archived_at IS NOT NULL FROM public.budget_buckets
   WHERE id = :'bucket_dining')
  AND (SELECT archived_at IS NULL FROM public.budget_buckets
       WHERE id = :'bucket_dining_new'),
  'the rejected restore left both buckets as they were'
);

-- ===========================================================================
-- Goals tab writes (ticket 10): save_goal, set_goal_status
-- State here: user A has Housing and Savings active and unlinked, a new active
-- "Dining out" bucket, and goals Trip, Pay Off Card, and Unfunded goal, none of
-- them funded.
-- ===========================================================================

SELECT pg_temp.expect_true(
  (SELECT bool_and(NOT prosecdef)
   FROM pg_proc
   WHERE pronamespace = 'public'::regnamespace
     AND proname IN ('save_goal', 'set_goal_status')),
  'goal write functions are SECURITY INVOKER'
);

SELECT set_config('test.goal_trip', :'goal_trip', false);

-- A debt bucket and a second savings bucket to link against.
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.save_budget_bucket(
  'Rainy day', 'savings', 15000, 'none', 2027, 2
) AS bucket_rainy \gset
RESET ROLE;
COMMIT;

-- ---------------------------------------------------------------------------
-- Creating a goal with a funding bucket links them in one write.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.save_goal(
  'House deposit', 'future_purchase', 5000000, 250000, 1,
  DATE '2029-01-01', :'bucket_savings'
) AS goal_house \gset
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT user_id = :'user_a'
      AND name = 'House deposit'
      AND goal_type = 'future_purchase'
      AND target_cents = 5000000
      AND current_cents = 250000
      AND priority = 1
      AND target_date = DATE '2029-01-01'
      AND status = 'active'
      AND NOT is_emergency
   FROM public.goals WHERE id = :'goal_house'),
  'the new goal stores what was entered and starts active'
);

SELECT pg_temp.expect_true(
  (SELECT funded_goal_id FROM public.budget_buckets
   WHERE id = :'bucket_savings') = :'goal_house'::uuid,
  'the chosen bucket funds the new goal'
);

-- ---------------------------------------------------------------------------
-- Editing a goal updates the same row and never changes the bucket's amount.
-- Omitting the target date clears it.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.save_goal(
  p_name => 'House deposit',
  p_goal_type => 'future_purchase',
  p_target_cents => 9000000,
  p_current_cents => 250000,
  p_priority => 2,
  p_funding_bucket_id => :'bucket_savings',
  p_goal_id => :'goal_house'
) AS goal_house_again \gset
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  :'goal_house_again' = :'goal_house'
  AND (SELECT count(*) FROM public.goals
       WHERE user_id = :'user_a' AND name = 'House deposit') = 1,
  'editing a goal updates the same row and creates no duplicate'
);

SELECT pg_temp.expect_true(
  (SELECT target_cents = 9000000 AND priority = 2 AND target_date IS NULL
   FROM public.goals WHERE id = :'goal_house'),
  'the edit is stored, and an omitted target date is cleared'
);

SELECT pg_temp.expect_true(
  (SELECT default_monthly_target_cents = 30000
      AND funded_goal_id = :'goal_house'::uuid
   FROM public.budget_buckets WHERE id = :'bucket_savings'),
  'changing the goal target left the bucket amount exactly as it was'
);

-- ---------------------------------------------------------------------------
-- Relinking moves the goal to another bucket atomically: the old bucket is
-- released and the new one linked, never both and never neither.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.save_goal(
  p_name => 'House deposit',
  p_goal_type => 'future_purchase',
  p_target_cents => 9000000,
  p_current_cents => 250000,
  p_priority => 2,
  p_funding_bucket_id => :'bucket_rainy',
  p_goal_id => :'goal_house'
);
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT funded_goal_id IS NULL FROM public.budget_buckets
   WHERE id = :'bucket_savings')
  AND (SELECT funded_goal_id FROM public.budget_buckets
       WHERE id = :'bucket_rainy') = :'goal_house'::uuid
  AND (SELECT count(*) FROM public.budget_buckets
       WHERE funded_goal_id = :'goal_house') = 1,
  'relinking released the old bucket and linked the new one'
);

-- ---------------------------------------------------------------------------
-- A bucket that funds one goal cannot be taken by another, and the failed
-- save changes nothing — including the goal fields sent with it.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_user uuid := current_setting('test.user_a')::uuid;
  v_goal uuid := current_setting('test.goal_trip')::uuid;
  v_bucket uuid;
BEGIN
  SELECT id INTO v_bucket FROM public.budget_buckets
  WHERE user_id = v_user AND name = 'Rainy day';

  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text,
    true
  );
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.save_goal(
      p_name => 'Trip renamed',
      p_goal_type => 'travel',
      p_target_cents => 1,
      p_current_cents => 0,
      p_priority => 3,
      p_funding_bucket_id => v_bucket,
      p_goal_id => v_goal
    );
    RAISE EXCEPTION 'expected a bucket that funds another goal to be refused';
  EXCEPTION
    WHEN unique_violation THEN
      NULL;
  END;
  RESET ROLE;
END $$;

SELECT pg_temp.expect_true(
  (SELECT name = 'Trip' AND target_cents = 200000
   FROM public.goals WHERE id = :'goal_trip')
  AND (SELECT funded_goal_id FROM public.budget_buckets
       WHERE id = :'bucket_rainy') = :'goal_house'::uuid,
  'the refused save changed neither the goal nor the existing link'
);

-- ---------------------------------------------------------------------------
-- Tenant isolation: user B can neither edit user A's goal, nor change its
-- status, nor fund a goal of their own from user A's bucket.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_user uuid := current_setting('test.user_b')::uuid;
  v_goal uuid := current_setting('test.goal_trip')::uuid;
  v_bucket uuid := current_setting('test.bucket_housing')::uuid;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text,
    true
  );
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.save_goal(
      p_name => 'Hijacked',
      p_goal_type => 'travel',
      p_target_cents => 1,
      p_current_cents => 0,
      p_priority => 1,
      p_goal_id => v_goal
    );
    RAISE EXCEPTION 'expected an edit of another user''s goal to be rejected';
  EXCEPTION
    WHEN no_data_found THEN
      NULL;
  END;
  BEGIN
    PERFORM public.set_goal_status(v_goal, 'cancelled');
    RAISE EXCEPTION 'expected a status change on another user''s goal to be rejected';
  EXCEPTION
    WHEN no_data_found THEN
      NULL;
  END;
  BEGIN
    PERFORM public.save_goal(
      p_name => 'Free rider',
      p_goal_type => 'travel',
      p_target_cents => 1000,
      p_current_cents => 0,
      p_priority => 1,
      p_funding_bucket_id => v_bucket
    );
    RAISE EXCEPTION 'expected funding from another user''s bucket to be rejected';
  EXCEPTION
    WHEN no_data_found THEN
      NULL;
  END;
  RESET ROLE;
END $$;

SELECT pg_temp.expect_true(
  (SELECT name = 'Trip' AND status = 'active'
   FROM public.goals WHERE id = :'goal_trip')
  AND (SELECT count(*) FROM public.goals WHERE user_id = :'user_b') = 0
  AND (SELECT funded_goal_id IS NULL FROM public.budget_buckets
       WHERE id = :'bucket_housing'),
  'user B changed nothing of user A''s and created nothing of their own'
);

-- ---------------------------------------------------------------------------
-- Pausing keeps the funding link; completing releases it, leaves the bucket
-- and its amount in the plan, and both changes are audited with ids only.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.set_goal_status(:'goal_house', 'paused');
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT status = 'paused' FROM public.goals WHERE id = :'goal_house')
  AND (SELECT funded_goal_id FROM public.budget_buckets
       WHERE id = :'bucket_rainy') = :'goal_house'::uuid,
  'a paused goal keeps its funding bucket'
);

BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.set_goal_status(:'goal_house', 'completed')
  AS released_bucket \gset
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  :'released_bucket' = :'bucket_rainy',
  'completing reports the bucket it released'
);

SELECT pg_temp.expect_true(
  (SELECT status = 'completed' FROM public.goals WHERE id = :'goal_house')
  AND (SELECT funded_goal_id IS NULL
          AND archived_at IS NULL
          AND is_active
          AND default_monthly_target_cents = 15000
       FROM public.budget_buckets WHERE id = :'bucket_rainy'),
  'the released bucket stays in the plan with its amount, unassigned'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) = 2
      AND bool_and(user_id = :'user_a')
      AND bool_and(entity_type = 'goal')
   FROM public.audit_events
   WHERE entity_id = :'goal_house' AND event_type = 'goal_status_changed')
  AND (SELECT metadata = jsonb_build_object(
                'from', 'paused',
                'to', 'completed',
                'released_bucket_id', :'bucket_rainy'
              )
       FROM public.audit_events
       WHERE entity_id = :'goal_house'
         AND event_type = 'goal_status_changed'
         AND metadata ->> 'to' = 'completed'),
  'each status change is audited once, with ids and status names only'
);

-- ---------------------------------------------------------------------------
-- Setting the status a goal already has is a no-op, not a second audit row.
-- A completed goal cannot be edited until it is reactivated, and
-- reactivating does not restore the released link.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.set_goal_status(:'goal_house', 'completed');
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.audit_events
   WHERE entity_id = :'goal_house'
     AND event_type = 'goal_status_changed') = 2,
  'repeating a status wrote no further audit row'
);

SELECT set_config('test.goal_house', :'goal_house', false);

DO $$
DECLARE
  v_user uuid := current_setting('test.user_a')::uuid;
  v_goal uuid := current_setting('test.goal_house')::uuid;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text,
    true
  );
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.save_goal(
      p_name => 'Edited while completed',
      p_goal_type => 'future_purchase',
      p_target_cents => 1,
      p_current_cents => 0,
      p_priority => 1,
      p_goal_id => v_goal
    );
    RAISE EXCEPTION 'expected an edit of a completed goal to be rejected';
  EXCEPTION
    WHEN no_data_found THEN
      NULL;
  END;
  RESET ROLE;
END $$;

BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.set_goal_status(:'goal_house', 'active');
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT status = 'active' AND name = 'House deposit'
   FROM public.goals WHERE id = :'goal_house')
  AND (SELECT count(*) FROM public.budget_buckets
       WHERE funded_goal_id = :'goal_house') = 0,
  'the reactivated goal is unchanged and its old funding link is not restored'
);

DELETE FROM auth.users
WHERE email LIKE 'setup.plan.%@example.test';
