-- Phase 5, criterion 5.7: a promotional balance can belong only to the
-- same user's debt. Synthetic users and amounts only.

DELETE FROM auth.users WHERE email LIKE 'promos.it.%@example.test';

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
FROM (VALUES ('promos.it.a'), ('promos.it.b')) AS labels(label);

SELECT id AS user_a FROM auth.users WHERE email = 'promos.it.a@example.test' \gset
SELECT id AS user_b FROM auth.users WHERE email = 'promos.it.b@example.test' \gset

INSERT INTO public.debts (
  user_id, name, debt_type, balance_cents, apr_basis_points, minimum_payment_cents
)
VALUES (:'user_a', 'Store card', 'revolving', 240000, 1999, 7500)
RETURNING id AS debt_a \gset

INSERT INTO public.debt_promotions (
  user_id, debt_id, balance_cents, expires_on, is_deferred_interest
)
VALUES (:'user_a', :'debt_a', 30000, '2026-12-06', true)
RETURNING id AS promo_a \gset

SELECT pg_temp.expect_true(
  (SELECT debt_id FROM public.debt_promotions WHERE id = :'promo_a') = :'debt_a'::uuid,
  'the promotion stays on that debt'
);

SELECT pg_temp.expect_error(
  format(
    'INSERT INTO public.debt_promotions (user_id, debt_id, balance_cents, expires_on, is_deferred_interest) VALUES (%L, %L, 1000, %L, true)',
    :'user_b', :'debt_a', '2026-12-06'
  ),
  'another user''s debt'
);
