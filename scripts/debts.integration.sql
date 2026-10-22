-- Phase 5, criteria 5.2 and 5.8: APR history keeps earlier rates, a debt
-- is paid only at a zero balance, and a debt cannot point at another
-- user's account. Synthetic users and amounts only.

DELETE FROM auth.users WHERE email LIKE 'debts.it.%@example.test';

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
FROM (VALUES ('debts.it.a'), ('debts.it.b')) AS labels(label);

SELECT id AS user_a FROM auth.users WHERE email = 'debts.it.a@example.test' \gset
SELECT id AS user_b FROM auth.users WHERE email = 'debts.it.b@example.test' \gset

INSERT INTO public.financial_accounts (user_id, name, account_type, role, current_balance_cents)
VALUES (:'user_a', 'Rewards card', 'credit_card', 'debt', 0)
RETURNING id AS card_a \gset

INSERT INTO public.financial_accounts (user_id, name, account_type, role, current_balance_cents)
VALUES (:'user_b', 'Other card', 'credit_card', 'debt', 0)
RETURNING id AS card_b \gset

INSERT INTO public.debts (
  user_id, account_id, name, debt_type, balance_cents, apr_basis_points, minimum_payment_cents
)
VALUES (:'user_a', :'card_a', 'Store card', 'revolving', 240000, 1999, 7500)
RETURNING id AS debt_a \gset

INSERT INTO public.debt_rate_history (user_id, debt_id, effective_on, apr_basis_points)
VALUES
  (:'user_a', :'debt_a', '2026-01-01', 1999),
  (:'user_a', :'debt_a', '2026-06-01', 2199);

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.debt_rate_history WHERE debt_id = :'debt_a') = 2,
  'both rates stay in history'
);

SELECT pg_temp.expect_error(
  format(
    'INSERT INTO public.debts (user_id, account_id, name, balance_cents, apr_basis_points, minimum_payment_cents) VALUES (%L, %L, %L, 100, 1000, 25)',
    :'user_b', :'card_a', 'Not theirs'
  ),
  'another user''s card'
);

SELECT pg_temp.expect_error(
  format(
    'UPDATE public.debts SET paid_on = %L WHERE id = %L',
    '2026-10-22', :'debt_a'
  ),
  'paid while a balance remains'
);

UPDATE public.debts
SET balance_cents = 0, minimum_payment_cents = 0, paid_on = '2026-10-22'
WHERE id = :'debt_a';

SELECT pg_temp.expect_true(
  (SELECT paid_on FROM public.debts WHERE id = :'debt_a') = '2026-10-22',
  'a zero balance can be marked paid'
);

DELETE FROM auth.users WHERE email LIKE 'debts.it.%@example.test';
