-- Accounts acceptance (Phase 2): roles, last-four identifiers, balance
-- history, close and reopen, and tenant isolation. Synthetic users and
-- amounts only. Run with psql as postgres against a migrated local database.

DELETE FROM auth.users WHERE email LIKE 'accounts.it.%@example.test';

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
FROM (VALUES ('accounts.it.a'), ('accounts.it.b')) AS labels(label);

SELECT id AS user_a FROM auth.users WHERE email = 'accounts.it.a@example.test' \gset
SELECT id AS user_b FROM auth.users WHERE email = 'accounts.it.b@example.test' \gset
SELECT set_config('test.user_a', :'user_a', false);
SELECT set_config('test.user_b', :'user_b', false);

SELECT pg_temp.expect_true(
  (SELECT bool_and(NOT prosecdef)
   FROM pg_proc
   WHERE pronamespace = 'public'::regnamespace
     AND proname IN ('save_financial_account', 'set_financial_account_closed')),
  'account write functions are SECURITY INVOKER'
);

SELECT pg_temp.expect_true(
  NOT has_function_privilege(
    'anon',
    'public.save_financial_account(text, public.account_type, public.account_role, text, text, bigint, uuid)',
    'EXECUTE'
  ),
  'anon cannot create accounts'
);

-- ---------------------------------------------------------------------------
-- Creating accounts: the opening balance is dated and kept as history.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.save_financial_account(
  p_name => 'Everyday checking',
  p_account_type => 'checking',
  p_role => 'spending',
  p_institution_name => 'Example Bank',
  p_masked_identifier => '1234',
  p_balance_cents => 150000
) AS checking \gset
SELECT public.save_financial_account(
  p_name => 'Rainy day',
  p_account_type => 'savings',
  p_role => 'emergency',
  p_balance_cents => 900000
) AS rainy \gset
RESET ROLE;
COMMIT;

SELECT set_config('test.checking', :'checking', false);

SELECT pg_temp.expect_true(
  (SELECT user_id = :'user_a'
      AND role = 'spending'
      AND source = 'manual'
      AND current_balance_cents = 150000
      AND balance_as_of IS NOT NULL
      AND masked_identifier = '1234'
      AND institution_name = 'Example Bank'
      AND is_active AND closed_at IS NULL
      AND NOT is_emergency_savings
   FROM public.financial_accounts WHERE id = :'checking'),
  'the new account stores what was entered, dated now'
);

SELECT pg_temp.expect_true(
  (SELECT is_emergency_savings FROM public.financial_accounts WHERE id = :'rainy'),
  'the emergency role makes the account emergency savings'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) = 1 AND bool_and(balance_cents = 150000)
   FROM public.account_balance_snapshots WHERE account_id = :'checking'),
  'the opening balance is kept as a snapshot'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.audit_events
   WHERE entity_id = :'checking'
     AND event_type IN ('account_created', 'account_balance_recorded')
     AND metadata = '{}'::jsonb) = 2,
  'creation and the balance are audited, with no amounts'
);

-- ---------------------------------------------------------------------------
-- Editing without a balance leaves the balance and its date alone; editing
-- with one records a new dated balance and a second snapshot.
-- ---------------------------------------------------------------------------
SELECT balance_as_of AS first_as_of FROM public.financial_accounts WHERE id = :'checking' \gset

BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.save_financial_account(
  p_name => 'Main checking',
  p_account_type => 'checking',
  p_role => 'bills',
  p_institution_name => 'Example Bank',
  p_masked_identifier => '1234',
  p_account_id => :'checking'
);
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT name = 'Main checking' AND role = 'bills'
      AND current_balance_cents = 150000
      AND balance_as_of = :'first_as_of'::timestamptz
   FROM public.financial_accounts WHERE id = :'checking')
  AND (SELECT count(*) FROM public.account_balance_snapshots
       WHERE account_id = :'checking') = 1,
  'an edit without a balance leaves the balance, its date, and history alone'
);

BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.save_financial_account(
  p_name => 'Main checking',
  p_account_type => 'checking',
  p_role => 'bills',
  p_institution_name => 'Example Bank',
  p_masked_identifier => '1234',
  p_balance_cents => -4025,
  p_account_id => :'checking'
);
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT current_balance_cents = -4025 FROM public.financial_accounts
   WHERE id = :'checking')
  AND (SELECT count(*) FROM public.account_balance_snapshots
       WHERE account_id = :'checking') = 2,
  'a new balance (here overdrawn) is recorded with a second snapshot'
);

-- ---------------------------------------------------------------------------
-- Identifiers: never more than the last four digits.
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
    PERFORM public.save_financial_account(
      p_name => 'Full number',
      p_account_type => 'checking',
      p_role => 'spending',
      p_masked_identifier => '123456789012',
      p_balance_cents => 0
    );
    RAISE EXCEPTION 'expected a full account number to be refused';
  EXCEPTION
    WHEN check_violation THEN
      NULL;
  END;
  BEGIN
    INSERT INTO public.financial_accounts (user_id, name, account_type, masked_identifier)
    VALUES (v_user, 'Starred', 'checking', '****1234');
    RAISE EXCEPTION 'expected a non-digit identifier to be refused';
  EXCEPTION
    WHEN check_violation THEN
      NULL;
  END;
  RESET ROLE;
END $$;

-- ---------------------------------------------------------------------------
-- Roles must fit the type; a missing role gets the type's default; the
-- emergency flag cannot be set apart from the role.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_user uuid := current_setting('test.user_a')::uuid;
  v_role public.account_role;
  v_flag boolean;
  v_id uuid;
BEGIN
  BEGIN
    INSERT INTO public.financial_accounts (user_id, name, account_type, role)
    VALUES (v_user, 'Card as spending', 'credit_card', 'spending');
    RAISE EXCEPTION 'expected a credit card with the spending role to be refused';
  EXCEPTION
    WHEN check_violation THEN
      NULL;
  END;

  INSERT INTO public.financial_accounts (user_id, name, account_type)
  VALUES (v_user, 'Default role card', 'credit_card')
  RETURNING id, role INTO v_id, v_role;
  IF v_role <> 'debt' THEN
    RAISE EXCEPTION 'a credit card without a role should default to debt, got %', v_role;
  END IF;
  DELETE FROM public.financial_accounts WHERE id = v_id;

  UPDATE public.financial_accounts
  SET is_emergency_savings = true
  WHERE id = current_setting('test.checking')::uuid
  RETURNING is_emergency_savings INTO v_flag;
  IF v_flag THEN
    RAISE EXCEPTION 'is_emergency_savings must follow the role, not be set directly';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Close and reopen. A closed account is inactive (so Safe to Spend skips it),
-- cannot be edited, and comes back unchanged.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.set_financial_account_closed(:'checking', true);
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT NOT is_active AND closed_at IS NOT NULL
   FROM public.financial_accounts WHERE id = :'checking'),
  'a closed account is inactive and dated'
);

DO $$
DECLARE
  v_user uuid := current_setting('test.user_a')::uuid;
  v_account uuid := current_setting('test.checking')::uuid;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text,
    true
  );
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.save_financial_account(
      p_name => 'Edited while closed',
      p_account_type => 'checking',
      p_role => 'spending',
      p_account_id => v_account
    );
    RAISE EXCEPTION 'expected an edit of a closed account to be refused';
  EXCEPTION
    WHEN no_data_found THEN
      NULL;
  END;
  BEGIN
    PERFORM public.set_financial_account_closed(v_account, true);
    RAISE EXCEPTION 'expected closing a closed account to be refused';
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
SELECT public.set_financial_account_closed(:'checking', false);
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (SELECT is_active AND closed_at IS NULL AND name = 'Main checking'
   FROM public.financial_accounts WHERE id = :'checking')
  AND (SELECT count(*) FROM public.audit_events
       WHERE entity_id = :'checking'
         AND event_type IN ('account_closed', 'account_reopened')) = 2,
  'reopening restores the account unchanged, and both are audited'
);

-- ---------------------------------------------------------------------------
-- Tenant isolation: user B can neither edit nor close user A's account.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_user uuid := current_setting('test.user_b')::uuid;
  v_account uuid := current_setting('test.checking')::uuid;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text,
    true
  );
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.save_financial_account(
      p_name => 'Hijacked',
      p_account_type => 'checking',
      p_role => 'spending',
      p_balance_cents => 1,
      p_account_id => v_account
    );
    RAISE EXCEPTION 'expected an edit of another user''s account to be refused';
  EXCEPTION
    WHEN no_data_found THEN
      NULL;
  END;
  BEGIN
    PERFORM public.set_financial_account_closed(v_account, true);
    RAISE EXCEPTION 'expected closing another user''s account to be refused';
  EXCEPTION
    WHEN no_data_found THEN
      NULL;
  END;
  RESET ROLE;
END $$;

SELECT pg_temp.expect_true(
  (SELECT name = 'Main checking' AND current_balance_cents = -4025 AND is_active
   FROM public.financial_accounts WHERE id = :'checking')
  AND (SELECT count(*) FROM public.account_balance_snapshots
       WHERE account_id = :'checking') = 2
  AND (SELECT count(*) FROM public.financial_accounts WHERE user_id = :'user_b') = 0,
  'user B changed nothing of user A''s'
);

DELETE FROM auth.users WHERE email LIKE 'accounts.it.%@example.test';
