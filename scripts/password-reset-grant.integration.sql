-- A password-reset grant can be opened once and consumed once. Synthetic
-- users only. The hash below is not a real reset link.

DELETE FROM auth.users WHERE email LIKE 'reset.grant.%@example.test';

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
FROM (VALUES ('reset.grant.a'), ('reset.grant.b')) AS labels(label);

SELECT id AS user_a FROM auth.users WHERE email = 'reset.grant.a@example.test' \gset
SELECT id AS user_b FROM auth.users WHERE email = 'reset.grant.b@example.test' \gset

SELECT pg_temp.expect_true(
  (
    SELECT bool_and(p.proconfig = ARRAY['search_path=""'] AND p.prosecdef)
    FROM pg_proc p
    WHERE p.oid IN (
      'public.begin_password_reset_grant(text)'::regprocedure,
      'public.consume_password_reset_grant(text)'::regprocedure,
      'public.release_password_reset_grant(text)'::regprocedure
    )
  ),
  'reset grant functions are definers with an empty search_path'
);

BEGIN;
SET LOCAL ROLE anon;
SELECT pg_temp.expect_error(
  $$SELECT public.begin_password_reset_grant(repeat('ab', 32))$$,
  'anon cannot open a reset grant'
);
RESET ROLE;
COMMIT;

-- The newest open wins: a second link replaces the first, which can no
-- longer be consumed. The owner cannot read or edit the row.
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_true(
  public.begin_password_reset_grant(repeat('ab', 32)),
  'the first open is the grant'
);
SELECT pg_temp.expect_true(
  public.begin_password_reset_grant(repeat('cd', 32)),
  'a second link replaces the first grant'
);
SELECT pg_temp.expect_true(
  public.consume_password_reset_grant(repeat('ab', 32)) = false,
  'the replaced grant cannot be consumed'
);
SELECT pg_temp.expect_true(
  public.begin_password_reset_grant(repeat('ab', 32)),
  'a third link replaces it again'
);
SELECT pg_temp.expect_error(
  $$SELECT public.begin_password_reset_grant('short')$$,
  'a grant hash has to be 64 hex characters'
);
SELECT pg_temp.expect_true(
  NOT EXISTS (SELECT 1 FROM public.password_reset_grants),
  'the signed-in role cannot read a reset grant'
);
UPDATE public.password_reset_grants SET token_hash = repeat('cd', 32);
DELETE FROM public.password_reset_grants;
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (
    SELECT token_hash = repeat('ab', 32) AND consumed_at IS NULL
    FROM public.password_reset_grants
    WHERE user_id = :'user_a'
  ),
  'the signed-in role cannot replace or delete its grant'
);

-- Consuming is one time. Another user cannot consume it. Releasing after a
-- failed save allows exactly one more consume.
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_b', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_true(
  public.consume_password_reset_grant(repeat('ab', 32)) = false,
  'another user cannot consume the grant'
);
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (
    SELECT consumed_at IS NULL
    FROM public.password_reset_grants
    WHERE user_id = :'user_a'
  ),
  'a failed consume leaves the grant open'
);

BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_true(
  public.consume_password_reset_grant(repeat('ab', 32)),
  'the owner consumes the grant once'
);
SELECT pg_temp.expect_true(
  public.consume_password_reset_grant(repeat('ab', 32)) = false,
  'the same grant cannot be consumed again'
);
SELECT pg_temp.expect_true(
  public.release_password_reset_grant(repeat('ab', 32)),
  'a failed save can return the grant'
);
SELECT pg_temp.expect_true(
  public.consume_password_reset_grant(repeat('ab', 32)),
  'the returned grant can be consumed once more'
);
SELECT pg_temp.expect_true(
  public.release_password_reset_grant(repeat('cd', 32)) = false,
  'a different hash cannot return the grant'
);
RESET ROLE;
COMMIT;

-- An expired grant cannot be consumed, and a new open replaces it.
UPDATE public.password_reset_grants
SET created_at = pg_catalog.now() - interval '16 minutes',
    consumed_at = NULL
WHERE user_id = :'user_a';

BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_true(
  public.consume_password_reset_grant(repeat('ab', 32)) = false,
  'an expired grant cannot be consumed'
);
SELECT pg_temp.expect_true(
  public.begin_password_reset_grant(repeat('cd', 32)),
  'a new link can open a grant after the previous one expired'
);
RESET ROLE;
COMMIT;

SELECT pg_temp.expect_true(
  (
    SELECT token_hash = repeat('cd', 32) AND consumed_at IS NULL
    FROM public.password_reset_grants
    WHERE user_id = :'user_a'
  ),
  'the expired grant was replaced'
);

DELETE FROM auth.users WHERE email LIKE 'reset.grant.%@example.test';
