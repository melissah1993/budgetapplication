-- Pay schedules (Phase 3, US-070): the days each cadence needs, the weekend
-- rule, and tenant isolation. Synthetic users and amounts only. Run with
-- psql as postgres against a migrated local database.

DELETE FROM auth.users WHERE email LIKE 'paychecks.it.%@example.test';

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

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
SELECT
  '00000000-0000-0000-0000-000000000000', gen_random_uuid(),
  'authenticated', 'authenticated', label || '@example.test',
  crypt('not-a-real-password', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
  now(), now()
FROM (VALUES ('paychecks.it.a'), ('paychecks.it.b')) AS labels(label);

SELECT id AS user_a FROM auth.users WHERE email = 'paychecks.it.a@example.test' \gset
SELECT id AS user_b FROM auth.users WHERE email = 'paychecks.it.b@example.test' \gset
SELECT set_config('test.user_a', :'user_a', false);
SELECT set_config('test.user_b', :'user_b', false);

SELECT pg_temp.expect_true(
  (SELECT relrowsecurity FROM pg_class
   WHERE oid = 'public.paycheck_schedules'::regclass),
  'pay schedules are protected by row-level security'
);

-- ---------------------------------------------------------------------------
-- Each cadence saves with the days it needs, as the signed-in user.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
INSERT INTO public.paycheck_schedules (user_id, name, cadence, anchor_date, amount_cents)
VALUES (:'user_a', 'Main job', 'biweekly', '2026-10-02', 185075)
RETURNING id AS biweekly \gset
INSERT INTO public.paycheck_schedules
  (user_id, name, cadence, anchor_date, pay_day, second_pay_day, weekend_rule, amount_cents)
VALUES (:'user_a', 'Side work', 'semimonthly', '2026-10-19', 15, 31, 'previous_business_day', 40000)
RETURNING id AS semimonthly \gset
INSERT INTO public.paycheck_schedules
  (user_id, name, cadence, anchor_date, pay_day, weekend_rule, amount_cents)
VALUES (:'user_a', 'Rental income', 'monthly', '2026-10-19', 1, 'next_business_day', 90000);
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.paycheck_schedules WHERE user_id = :'user_a') = 3,
  'user A saved one schedule of each cadence'
);

SELECT pg_temp.expect_true(
  (SELECT weekend_rule = 'none' AND pay_day IS NULL AND is_active
   FROM public.paycheck_schedules WHERE id = :'biweekly'),
  'a biweekly schedule defaults to no weekend rule and no days'
);

-- ---------------------------------------------------------------------------
-- Days that don't fit the cadence are refused by the database too.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_user uuid := current_setting('test.user_a')::uuid;
  v_case record;
BEGIN
  FOR v_case IN
    SELECT * FROM (VALUES
      ('biweekly with a day', 'biweekly'::public.paycheck_cadence, 15, NULL::int, 'none', 'Pay'),
      ('semimonthly without a second day', 'semimonthly', 1, NULL, 'none', 'Pay'),
      ('semimonthly second day not after the first', 'semimonthly', 15, 15, 'none', 'Pay'),
      ('semimonthly first day after the 28th', 'semimonthly', 29, 31, 'none', 'Pay'),
      ('monthly without a day', 'monthly', NULL, NULL, 'none', 'Pay'),
      ('monthly with a second day', 'monthly', 1, 15, 'none', 'Pay'),
      ('a day past 31', 'monthly', 32, NULL, 'none', 'Pay'),
      ('an unknown weekend rule', 'monthly', 1, NULL, 'sometimes', 'Pay'),
      ('a blank name', 'monthly', 1, NULL, 'none', '   ')
    ) AS cases(label, cadence, pay_day, second_pay_day, weekend_rule, name)
  LOOP
    BEGIN
      INSERT INTO public.paycheck_schedules
        (user_id, name, cadence, anchor_date, pay_day, second_pay_day, weekend_rule, amount_cents)
      VALUES (v_user, v_case.name, v_case.cadence, '2026-10-19',
              v_case.pay_day, v_case.second_pay_day, v_case.weekend_rule, 100000);
      RAISE EXCEPTION 'expected % to be refused', v_case.label;
    EXCEPTION
      WHEN check_violation THEN
        NULL;
    END;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- Another user can't see, change, or delete user A's schedules.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_b', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.paycheck_schedules) = 0,
  'user B sees none of user A''s schedules'
);
UPDATE public.paycheck_schedules SET amount_cents = 1 WHERE id = :'biweekly';
DELETE FROM public.paycheck_schedules WHERE id = :'semimonthly';
DO $$
BEGIN
  INSERT INTO public.paycheck_schedules (user_id, name, cadence, anchor_date, amount_cents)
  VALUES (current_setting('test.user_a')::uuid, 'Planted', 'biweekly', '2026-10-02', 1);
  RAISE EXCEPTION 'expected a schedule for another user to be refused';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END $$;
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT amount_cents = 185075 FROM public.paycheck_schedules WHERE id = :'biweekly')
  AND (SELECT count(*) FROM public.paycheck_schedules WHERE user_id = :'user_a') = 3,
  'user B changed nothing of user A''s'
);

-- ---------------------------------------------------------------------------
-- Paychecks marked received or skipped (criterion 3.3): one record per
-- payday, a shape that fits its status, and only on the user's own schedule.
-- ---------------------------------------------------------------------------
INSERT INTO public.paycheck_schedules (user_id, name, cadence, anchor_date, amount_cents)
VALUES (:'user_b', 'Other job', 'biweekly', '2026-10-02', 100000)
RETURNING id AS schedule_b \gset
SELECT set_config('test.schedule_b', :'schedule_b', false);
SELECT set_config('test.biweekly', :'biweekly', false);
SELECT set_config('test.semimonthly', :'semimonthly', false);

BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
INSERT INTO public.paychecks
  (user_id, schedule_id, expected_on, expected_amount_cents, amount_cents,
   status, received_on, actual_amount_cents)
VALUES (:'user_a', :'biweekly', '2026-10-16', 185075, 185075,
        'received', '2026-10-15', 184250);
INSERT INTO public.paychecks
  (user_id, schedule_id, expected_on, expected_amount_cents, amount_cents, status)
VALUES (:'user_a', :'semimonthly', '2026-10-15', 40000, 40000, 'skipped');
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.paychecks WHERE user_id = :'user_a') = 2,
  'user A recorded one received and one skipped payday'
);

DO $$
DECLARE
  v_user uuid := current_setting('test.user_a')::uuid;
  v_schedule uuid := current_setting('test.biweekly')::uuid;
  v_case record;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text,
    true
  );
  SET LOCAL ROLE authenticated;

  FOR v_case IN
    SELECT * FROM (VALUES
      ('received with no date', 'received'::public.paycheck_status, NULL::date, 1000::bigint),
      ('received with no amount', 'received', DATE '2026-10-30', NULL),
      ('received with a zero amount', 'received', DATE '2026-10-30', 0),
      ('skipped with an amount', 'skipped', NULL, 1000),
      ('expected with a date', 'expected', DATE '2026-10-30', NULL),
      ('received more than a week early', 'received', DATE '2026-10-22', 1000)
    ) AS cases(label, status, received_on, actual)
  LOOP
    BEGIN
      INSERT INTO public.paychecks
        (user_id, schedule_id, expected_on, expected_amount_cents, amount_cents,
         status, received_on, actual_amount_cents)
      VALUES (v_user, v_schedule, '2026-10-30', 185075, 185075,
              v_case.status, v_case.received_on, v_case.actual);
      RAISE EXCEPTION 'expected % to be refused', v_case.label;
    EXCEPTION
      WHEN check_violation THEN
        NULL;
    END;
  END LOOP;

  BEGIN
    INSERT INTO public.paychecks
      (user_id, schedule_id, expected_on, expected_amount_cents, amount_cents, status)
    VALUES (v_user, v_schedule, '2026-10-16', 185075, 185075, 'skipped');
    RAISE EXCEPTION 'expected a second record for one payday to be refused';
  EXCEPTION
    WHEN unique_violation THEN
      NULL;
  END;

  BEGIN
    INSERT INTO public.paychecks
      (user_id, schedule_id, expected_on, expected_amount_cents, amount_cents, status)
    VALUES (v_user, current_setting('test.schedule_b')::uuid, '2026-10-16',
            100000, 100000, 'skipped');
    RAISE EXCEPTION 'expected a record on another user''s schedule to be refused';
  EXCEPTION
    WHEN foreign_key_violation THEN
      NULL;
  END;

  RESET ROLE;
END $$;

BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_b', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.paychecks) = 0,
  'user B sees none of user A''s paychecks'
);
UPDATE public.paychecks SET actual_amount_cents = 1 WHERE user_id = :'user_a';
DELETE FROM public.paychecks WHERE user_id = :'user_a';
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT actual_amount_cents = 184250 FROM public.paychecks
   WHERE schedule_id = :'biweekly' AND expected_on = '2026-10-16')
  AND (SELECT count(*) FROM public.paychecks WHERE user_id = :'user_a') = 2,
  'user B changed none of user A''s paychecks'
);

-- ---------------------------------------------------------------------------
-- The owner can pause and delete a schedule.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
UPDATE public.paycheck_schedules SET is_active = false WHERE id = :'biweekly';
DELETE FROM public.paycheck_schedules WHERE id = :'semimonthly';
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT NOT is_active FROM public.paycheck_schedules WHERE id = :'biweekly')
  AND NOT EXISTS (SELECT 1 FROM public.paycheck_schedules WHERE id = :'semimonthly'),
  'the owner paused one schedule and deleted another'
);

SELECT pg_temp.expect_true(
  NOT EXISTS (SELECT 1 FROM public.paychecks WHERE schedule_id = :'semimonthly')
  AND EXISTS (SELECT 1 FROM public.paychecks WHERE schedule_id = :'biweekly'),
  'deleting a schedule removes its paychecks; pausing one keeps them'
);

DELETE FROM auth.users WHERE email LIKE 'paychecks.it.%@example.test';
