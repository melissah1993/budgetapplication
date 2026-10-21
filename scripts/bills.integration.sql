-- Recurring bills (Phase 3, criteria 3.4–3.8): what each frequency stores,
-- autopay as its own fact, a payment account that must be the user's own,
-- and tenant isolation. Synthetic users and amounts only. Run with psql as
-- postgres against a migrated local database.

DELETE FROM auth.users WHERE email LIKE 'bills.it.%@example.test';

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
FROM (VALUES ('bills.it.a'), ('bills.it.b')) AS labels(label);

SELECT id AS user_a FROM auth.users WHERE email = 'bills.it.a@example.test' \gset
SELECT id AS user_b FROM auth.users WHERE email = 'bills.it.b@example.test' \gset
SELECT set_config('test.user_a', :'user_a', false);
SELECT set_config('test.user_b', :'user_b', false);

INSERT INTO public.financial_accounts (user_id, name, account_type, role, current_balance_cents)
VALUES (:'user_a', 'Everyday checking', 'checking', 'spending', 150000)
RETURNING id AS account_a \gset
INSERT INTO public.financial_accounts (user_id, name, account_type, role, current_balance_cents)
VALUES (:'user_b', 'Other checking', 'checking', 'spending', 50000)
RETURNING id AS account_b \gset
SELECT set_config('test.account_a', :'account_a', false);
SELECT set_config('test.account_b', :'account_b', false);

SELECT pg_temp.expect_true(
  (SELECT relrowsecurity FROM pg_class
   WHERE oid = 'public.recurring_bills'::regclass),
  'recurring bills are protected by row-level security'
);

-- ---------------------------------------------------------------------------
-- Each frequency saves with what it needs, as the signed-in user.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
INSERT INTO public.recurring_bills
  (user_id, name, amount_cents, frequency, due_day_of_month, payment_account_id, is_autopay)
VALUES (:'user_a', 'Rent', 150000, 'monthly', 1, :'account_a', true)
RETURNING id AS rent \gset
INSERT INTO public.recurring_bills
  (user_id, name, amount_cents, amount_kind, frequency, due_day_of_month, due_month, payment_account_id, is_essential)
VALUES (:'user_a', 'Water', 6000, 'variable', 'quarterly', 31, 11, :'account_a', true)
RETURNING id AS water \gset
INSERT INTO public.recurring_bills
  (user_id, name, amount_cents, frequency, due_day_of_month, due_month, payment_account_id, is_essential)
VALUES (:'user_a', 'Car insurance', 90000, 'annual', 15, 3, :'account_a', false);
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.recurring_bills WHERE user_id = :'user_a') = 3,
  'user A saved a monthly, a quarterly, and an annual bill'
);

SELECT pg_temp.expect_true(
  (SELECT is_autopay AND amount_kind = 'fixed' AND is_committed AND is_active
   FROM public.recurring_bills WHERE id = :'rent')
  AND (SELECT NOT is_autopay AND amount_kind = 'variable'
       FROM public.recurring_bills WHERE id = :'water'),
  'autopay and fixed or variable are stored as given, with defaults'
);

-- ---------------------------------------------------------------------------
-- Shapes that don't fit the frequency are refused.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_user uuid := current_setting('test.user_a')::uuid;
  v_account uuid := current_setting('test.account_a')::uuid;
  v_case record;
BEGIN
  FOR v_case IN
    SELECT * FROM (VALUES
      ('a monthly bill with a month', 'monthly', 1, 4, 'fixed', 'Bill'),
      ('a quarterly bill without a month', 'quarterly', 1, NULL::int, 'fixed', 'Bill'),
      ('an annual bill without a month', 'annual', 1, NULL, 'fixed', 'Bill'),
      ('a bill without a due day', 'monthly', NULL, NULL, 'fixed', 'Bill'),
      ('an unknown frequency', 'weekly', 1, NULL, 'fixed', 'Bill'),
      ('a month past 12', 'annual', 1, 13, 'fixed', 'Bill'),
      ('an unknown amount kind', 'monthly', 1, NULL, 'sometimes', 'Bill'),
      ('a blank name', 'monthly', 1, NULL, 'fixed', '  ')
    ) AS cases(label, frequency, due_day, due_month, amount_kind, name)
  LOOP
    BEGIN
      INSERT INTO public.recurring_bills
        (user_id, name, amount_cents, amount_kind, frequency, due_day_of_month, due_month, payment_account_id)
      VALUES (v_user, v_case.name, 1000, v_case.amount_kind, v_case.frequency,
              v_case.due_day, v_case.due_month, v_account);
      RAISE EXCEPTION 'expected % to be refused', v_case.label;
    EXCEPTION
      WHEN check_violation THEN
        NULL;
    END;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- A bill can't be paid from another user's account, even by its owner.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  INSERT INTO public.recurring_bills
    (user_id, name, amount_cents, frequency, due_day_of_month, payment_account_id)
  VALUES (current_setting('test.user_a')::uuid, 'Borrowed', 1000, 'monthly', 1,
          current_setting('test.account_b')::uuid);
  RAISE EXCEPTION 'expected a bill paid from another user''s account to be refused';
EXCEPTION
  WHEN foreign_key_violation THEN
    NULL;
END $$;
DO $$
BEGIN
  UPDATE public.recurring_bills
  SET payment_account_id = current_setting('test.account_b')::uuid
  WHERE name = 'Rent';
  RAISE EXCEPTION 'expected moving a bill to another user''s account to be refused';
EXCEPTION
  WHEN foreign_key_violation THEN
    NULL;
END $$;
RESET ROLE;
COMMIT;

-- ---------------------------------------------------------------------------
-- Another user can't see, change, delete, or plant user A's bills.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_b', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.recurring_bills) = 0,
  'user B sees none of user A''s bills'
);
UPDATE public.recurring_bills SET amount_cents = 1 WHERE id = :'rent';
DELETE FROM public.recurring_bills WHERE id = :'water';
DO $$
BEGIN
  INSERT INTO public.recurring_bills
    (user_id, name, amount_cents, frequency, due_day_of_month)
  VALUES (current_setting('test.user_a')::uuid, 'Planted', 1, 'monthly', 1);
  RAISE EXCEPTION 'expected a bill for another user to be refused';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END $$;
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT amount_cents = 150000 FROM public.recurring_bills WHERE id = :'rent')
  AND (SELECT count(*) FROM public.recurring_bills WHERE user_id = :'user_a') = 3,
  'user B changed nothing of user A''s'
);

-- ---------------------------------------------------------------------------
-- The owner can pause and delete a bill.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
UPDATE public.recurring_bills SET is_active = false WHERE id = :'rent';
DELETE FROM public.recurring_bills WHERE id = :'water';
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT NOT is_active FROM public.recurring_bills WHERE id = :'rent')
  AND NOT EXISTS (SELECT 1 FROM public.recurring_bills WHERE id = :'water'),
  'the owner paused one bill and deleted another'
);

-- ---------------------------------------------------------------------------
-- Funding (US-072, US-073): a strategy the app knows, and a pay schedule that
-- is the user's own; deleting the schedule leaves the bill funded from any.
-- ---------------------------------------------------------------------------
INSERT INTO public.paycheck_schedules (user_id, name, cadence, anchor_date, amount_cents)
VALUES (:'user_a', 'Main job', 'biweekly', '2026-10-02', 200000)
RETURNING id AS schedule_a \gset
INSERT INTO public.paycheck_schedules (user_id, name, cadence, anchor_date, amount_cents)
VALUES (:'user_b', 'Other job', 'biweekly', '2026-10-02', 100000)
RETURNING id AS schedule_b \gset
SELECT set_config('test.schedule_b', :'schedule_b', false);

SELECT pg_temp.expect_true(
  (SELECT assignment_strategy = 'before_due' AND funding_schedule_id IS NULL
   FROM public.recurring_bills WHERE id = :'rent'),
  'a bill is funded from the last payday before it is due, from any schedule, by default'
);

BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
UPDATE public.recurring_bills
SET assignment_strategy = 'split', funding_schedule_id = :'schedule_a'
WHERE id = :'rent';
DO $$
BEGIN
  BEGIN
    UPDATE public.recurring_bills SET assignment_strategy = 'next_paycheck'
    WHERE user_id = current_setting('test.user_a')::uuid;
    RAISE EXCEPTION 'expected an unknown funding strategy to be refused';
  EXCEPTION
    WHEN check_violation THEN
      NULL;
  END;
  BEGIN
    UPDATE public.recurring_bills
    SET funding_schedule_id = current_setting('test.schedule_b')::uuid
    WHERE user_id = current_setting('test.user_a')::uuid;
    RAISE EXCEPTION 'expected funding from another user''s schedule to be refused';
  EXCEPTION
    WHEN foreign_key_violation THEN
      NULL;
  END;
END $$;
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT assignment_strategy = 'split' AND funding_schedule_id = :'schedule_a'
   FROM public.recurring_bills WHERE id = :'rent'),
  'the owner set a split from their own schedule; refused changes left it alone'
);

DELETE FROM public.paycheck_schedules WHERE id = :'schedule_a';
SELECT pg_temp.expect_true(
  (SELECT funding_schedule_id IS NULL AND assignment_strategy = 'split'
   FROM public.recurring_bills WHERE id = :'rent'),
  'deleting the schedule keeps the bill, now funded from any schedule'
);

DELETE FROM auth.users WHERE email LIKE 'bills.it.%@example.test';
