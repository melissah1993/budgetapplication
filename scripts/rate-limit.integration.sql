-- G18 and rules.md Security #21. A signed-in user may make 60 changes and
-- send 10 error reports a minute, counted in Postgres so every server
-- instance shares the count. Synthetic users only.

DELETE FROM auth.users WHERE email LIKE 'rate.it.%@example.test';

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
FROM (VALUES ('rate.it.a'), ('rate.it.b')) AS labels(label);

SELECT id AS user_a FROM auth.users WHERE email = 'rate.it.a@example.test' \gset
SELECT id AS user_b FROM auth.users WHERE email = 'rate.it.b@example.test' \gset

SELECT pg_temp.expect_true(
  (
    SELECT p.proconfig = ARRAY['search_path=""']
      AND p.prosecdef
    FROM pg_proc p
    WHERE p.oid = 'public.consume_rate_limit(text)'::regprocedure
  ),
  'consume_rate_limit is a definer function with an empty search_path'
);

-- Signed out, the function cannot be called.
BEGIN;
SET LOCAL ROLE anon;
SELECT pg_temp.expect_error(
  $$SELECT public.consume_rate_limit('write')$$,
  'anon cannot count a request'
);
RESET ROLE;
COMMIT;

-- User A: 60 changes are allowed and the 61st is refused. Error reports
-- have their own count of 10.
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_true(
  (
    SELECT count(*) FILTER (WHERE public.consume_rate_limit('write'))
    FROM generate_series(1, 60)
  ) = 60,
  'the first 60 changes in a minute are allowed'
);
SELECT pg_temp.expect_true(
  public.consume_rate_limit('write') = false,
  'the 61st change is refused'
);
SELECT pg_temp.expect_true(
  (
    SELECT count(*) FILTER (WHERE public.consume_rate_limit('error_report'))
    FROM generate_series(1, 11)
  ) = 10,
  'error reports are counted on their own and stop at 10'
);
SELECT pg_temp.expect_error(
  $$SELECT public.consume_rate_limit('reads')$$,
  'an unknown kind'
);
SELECT pg_temp.expect_true(
  NOT EXISTS (SELECT 1 FROM public.rate_limit_windows),
  'the signed-in role cannot read its count'
);
UPDATE public.rate_limit_windows SET request_count = 0;
DELETE FROM public.rate_limit_windows;
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (
    SELECT request_count FROM public.rate_limit_windows
    WHERE user_id = :'user_a' AND kind = 'write'
  ) = 61,
  'the signed-in role cannot reset its count'
);

-- More refused requests do not grow the count past one over the limit.
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT count(*) FROM generate_series(1, 20)
WHERE public.consume_rate_limit('write');
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (
    SELECT request_count FROM public.rate_limit_windows
    WHERE user_id = :'user_a' AND kind = 'write'
  ) = 61,
  'the count stops one past the limit'
);

-- User B has a count of their own.
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_b', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_true(
  public.consume_rate_limit('write'),
  'another user is not limited by user A'
);
RESET ROLE;
COMMIT;

-- Once the minute has passed, user A starts a new window.
UPDATE public.rate_limit_windows
SET window_started_at = now() - interval '61 seconds'
WHERE user_id = :'user_a';

BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_true(
  public.consume_rate_limit('write'),
  'a change is allowed again after the minute'
);
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (
    SELECT request_count FROM public.rate_limit_windows
    WHERE user_id = :'user_a' AND kind = 'write'
  ) = 1,
  'the new window counts from one'
);

-- The counts go with the user.
DELETE FROM auth.users WHERE email LIKE 'rate.it.%@example.test';
SELECT pg_temp.expect_true(
  NOT EXISTS (
    SELECT 1 FROM public.rate_limit_windows
    WHERE user_id IN (:'user_a', :'user_b')
  ),
  'deleting a user removes their counts'
);
