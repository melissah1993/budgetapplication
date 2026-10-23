-- Criteria 6.6 and 6.14. Deleting an account leaves a hash, a time, and a
-- reason, and no other row for that user. Synthetic users only.

DELETE FROM auth.users WHERE email LIKE 'deletion.it.%@example.test';
DELETE FROM public.account_deletions;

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

CREATE FUNCTION pg_temp.expect_error(sql text, message text)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  BEGIN
    EXECUTE sql;
  EXCEPTION
    WHEN OTHERS THEN
      RETURN;
  END;
  RAISE EXCEPTION 'expected an error: %', message;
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
FROM (VALUES ('deletion.it.a'), ('deletion.it.b')) AS labels(label);

SELECT id AS user_a FROM auth.users WHERE email = 'deletion.it.a@example.test' \gset
SELECT id AS user_b FROM auth.users WHERE email = 'deletion.it.b@example.test' \gset

INSERT INTO public.financial_accounts (user_id, name, account_type, role, current_balance_cents)
VALUES
  (:'user_a', 'Everyday checking', 'checking', 'spending', 2500),
  (:'user_b', 'Other checking', 'checking', 'spending', 100);

SELECT set_config('test.user_a', :'user_a', false);

-- A wrong password and an unknown reason leave the account in place.
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_true(
  public.delete_own_account('wrong-password', 'user_requested')
    = 'password_mismatch',
  'a wrong password returns password_mismatch'
);
SELECT pg_temp.expect_error(
  $$SELECT public.delete_own_account('not-a-real-password', 'other')$$,
  'unknown reason'
);
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  EXISTS (SELECT 1 FROM auth.users WHERE id = :'user_a'),
  'failed attempts keep the auth user'
);
SELECT pg_temp.expect_true(
  (SELECT count(*) = 0 FROM public.account_deletions),
  'failed attempts write no deletion record'
);
SELECT pg_temp.expect_true(
  (
    SELECT p.proconfig = ARRAY['search_path=""']
    FROM pg_proc p
    WHERE p.oid = 'public.delete_own_account(text, text)'::regprocedure
  ),
  'the definer function resolves no unqualified name'
);
SELECT pg_temp.expect_true(
  EXISTS (
    SELECT 1 FROM public.financial_accounts
    WHERE user_id = :'user_a' AND name = 'Everyday checking'
  ),
  'failed attempts keep the account row'
);

-- The signed-in role cannot write or read the record directly.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SELECT pg_temp.expect_error(
  $$INSERT INTO public.account_deletions (user_id_hash, reason_code)
    VALUES ('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'user_requested')$$,
  'authenticated cannot insert a deletion record'
);
RESET ROLE;
COMMIT;

BEGIN;
SET LOCAL ROLE anon;
SELECT pg_temp.expect_error(
  $$SELECT public.delete_own_account('not-a-real-password', 'user_requested')$$,
  'anon cannot delete an account'
);
RESET ROLE;
COMMIT;

-- The wrong password above is recorded, and the signed-in role cannot see
-- or reset that count.
SELECT pg_temp.expect_true(
  (
    SELECT failed_count = 1
    FROM public.account_deletion_attempts
    WHERE user_id = :'user_a'
  ),
  'a wrong password is counted'
);

BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_true(
  (SELECT count(*) = 0 FROM public.account_deletion_attempts),
  'a signed-in user cannot read the attempt count'
);
DELETE FROM public.account_deletion_attempts;
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  EXISTS (
    SELECT 1 FROM public.account_deletion_attempts WHERE user_id = :'user_a'
  ),
  'a signed-in user cannot delete the attempt count'
);

-- Five failures in the window lock deletion, even with the right password.
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.delete_own_account('wrong-password', 'user_requested')
FROM generate_series(1, 4);
SELECT pg_temp.expect_true(
  public.delete_own_account('not-a-real-password', 'user_requested')
    = 'too_many_attempts',
  'the right password is refused while locked'
);
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  EXISTS (SELECT 1 FROM auth.users WHERE id = :'user_a'),
  'a locked attempt keeps the auth user'
);

-- The window passes, so the next attempt is checked again.
UPDATE public.account_deletion_attempts
SET window_started_at = now() - interval '16 minutes'
WHERE user_id = :'user_a';

-- The password matches, so the user and every owned row go away.
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_true(
  public.delete_own_account('not-a-real-password', 'user_requested')
    = 'deleted',
  'the right password returns deleted'
);
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  NOT EXISTS (
    SELECT 1 FROM public.account_deletion_attempts WHERE user_id = :'user_a'
  ),
  'the attempt count goes with the user'
);

SELECT pg_temp.expect_true(
  NOT EXISTS (SELECT 1 FROM auth.users WHERE id = :'user_a'),
  'the auth user is gone'
);
SELECT pg_temp.expect_true(
  EXISTS (SELECT 1 FROM auth.users WHERE id = :'user_b'),
  'the other user stays'
);
SELECT pg_temp.expect_true(
  EXISTS (
    SELECT 1 FROM public.financial_accounts
    WHERE user_id = :'user_b' AND name = 'Other checking'
  ),
  'the other user''s account stays'
);

SELECT pg_temp.expect_true(
  (
    SELECT user_id_hash = encode(extensions.digest(:'user_a'::text, 'sha256'), 'hex')
      AND reason_code = 'user_requested'
      AND deleted_at IS NOT NULL
    FROM public.account_deletions
  ),
  'the record is the hash, the time, and the reason'
);
SELECT pg_temp.expect_true(
  (SELECT count(*) = 1 FROM public.account_deletions),
  'one deletion record'
);

SELECT pg_temp.expect_true(
  (
    SELECT array_agg(attname::text ORDER BY attname)
      = ARRAY['deleted_at', 'id', 'reason_code', 'user_id_hash']
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'account_deletions'
      AND a.attnum > 0
      AND NOT a.attisdropped
  ),
  'the record has no other columns'
);
SELECT pg_temp.expect_true(
  NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.account_deletions'::regclass
      AND contype = 'f'
  ),
  'the record has no foreign key'
);

DO $$
DECLARE
  table_name text;
  remaining bigint;
  user_a uuid := current_setting('test.user_a')::uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = user_a) THEN
    RAISE EXCEPTION 'profile row remains';
  END IF;

  FOR table_name IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND a.attname = 'user_id'
      AND NOT a.attisdropped
  LOOP
    EXECUTE format(
      'SELECT count(*) FROM public.%I WHERE user_id = $1',
      table_name
    )
    INTO remaining
    USING user_a;
    IF remaining <> 0 THEN
      RAISE EXCEPTION 'rows remain in %', table_name;
    END IF;
  END LOOP;
END $$;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_b', 'role', 'authenticated')::text,
  true
);
SELECT pg_temp.expect_true(
  (SELECT count(*) = 0 FROM public.account_deletions),
  'a signed-in user cannot read deletion records'
);
RESET ROLE;
COMMIT;

DELETE FROM auth.users WHERE email = 'deletion.it.b@example.test';
DELETE FROM public.account_deletions;
