-- Phase 5, criterion 5.6: a goal can link only the same user's debt.
-- Synthetic users and amounts only.

DELETE FROM auth.users WHERE email LIKE 'goaldebt.it.%@example.test';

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
FROM (VALUES ('goaldebt.it.a'), ('goaldebt.it.b')) AS labels(label);

SELECT id AS user_a FROM auth.users WHERE email = 'goaldebt.it.a@example.test' \gset
SELECT id AS user_b FROM auth.users WHERE email = 'goaldebt.it.b@example.test' \gset

INSERT INTO public.debts (
  user_id, name, debt_type, balance_cents, apr_basis_points, minimum_payment_cents
)
VALUES (:'user_a', 'Store card', 'revolving', 240000, 1999, 7500)
RETURNING id AS debt_a \gset

INSERT INTO public.goals (
  user_id, name, goal_type, target_cents, current_cents, priority, linked_debt_id
)
VALUES (:'user_a', 'Card payoff', 'debt_payoff', 10000, 0, 2, :'debt_a');

SELECT pg_temp.expect_true(
  (SELECT linked_debt_id FROM public.goals WHERE user_id = :'user_a') = :'debt_a'::uuid,
  'a goal can link its own debt'
);

SELECT pg_temp.expect_error(
  format(
    'INSERT INTO public.goals (user_id, name, goal_type, target_cents, current_cents, priority, linked_debt_id) VALUES (%L, %L, %L, 10000, 0, 2, %L)',
    :'user_b', 'Not theirs', 'debt_payoff', :'debt_a'
  ),
  'another user''s debt'
);

DELETE FROM auth.users WHERE email LIKE 'goaldebt.it.%@example.test';
