-- Transactions typed in by hand (rules.md Transactions #14). The app saves
-- an entry under RLS as one row, or two rows that reference each other in
-- one INSERT. Synthetic users, accounts, and amounts only. Run with psql as
-- postgres against a migrated database.

DELETE FROM auth.users WHERE email LIKE 'manual.it.%@example.test';

CREATE FUNCTION pg_temp.expect_true(ok boolean, message text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF ok IS NOT TRUE THEN
    RAISE EXCEPTION 'assertion failed: %', message;
  END IF;
END;
$$;

CREATE FUNCTION pg_temp.run_as(p_user uuid, p_sql text)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_result text;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text,
    true
  );
  SET LOCAL ROLE authenticated;
  EXECUTE p_sql INTO v_result;
  RESET ROLE;
  RETURN v_result;
END;
$$;

CREATE FUNCTION pg_temp.expect_error_as(
  p_user uuid, p_sql text, p_state text, p_message text
)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text,
    true
  );
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE p_sql;
    RAISE EXCEPTION 'statement succeeded' USING ERRCODE = 'P0001';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLSTATE <> p_state THEN
        RAISE EXCEPTION 'expected % (%), got %: %', p_state, p_message, SQLSTATE, SQLERRM;
      END IF;
  END;
  RESET ROLE;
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
FROM (VALUES ('manual.it.a'), ('manual.it.b')) AS labels(label);

SELECT id AS user_a FROM auth.users WHERE email = 'manual.it.a@example.test' \gset
SELECT id AS user_b FROM auth.users WHERE email = 'manual.it.b@example.test' \gset

SELECT pg_temp.run_as(:'user_a', $q$SELECT public.save_financial_account(
  p_name => 'Everyday checking', p_account_type => 'checking', p_role => 'spending', p_balance_cents => 100000)$q$
) AS checking_a \gset
SELECT pg_temp.run_as(:'user_a', $q$SELECT public.save_financial_account(
  p_name => 'Everyday card', p_account_type => 'credit_card', p_role => 'debt', p_balance_cents => 25000)$q$
) AS card_a \gset
SELECT pg_temp.run_as(:'user_b', $q$SELECT public.save_financial_account(
  p_name => 'Other checking', p_account_type => 'checking', p_role => 'spending', p_balance_cents => 5000)$q$
) AS checking_b \gset

SELECT gen_random_uuid() AS purchase_id \gset
SELECT gen_random_uuid() AS pay_from \gset
SELECT gen_random_uuid() AS pay_to \gset

-- One purchase, as the app writes it.
SELECT pg_temp.run_as(:'user_a', format(
  $q$INSERT INTO public.transactions (id, user_id, account_id, transaction_type, status,
       amount_cents, occurred_at, description, source)
     VALUES (%L, %L, %L, 'purchase', 'settled', 1250, '2026-10-20T12:00:00Z', 'Corner bakery', 'manual')
     RETURNING id::text$q$,
  :'purchase_id', :'user_a', :'checking_a'
)) AS inserted_purchase \gset

-- A card payment: both sides in one INSERT, each naming the other.
SELECT pg_temp.run_as(:'user_a', format(
  $q$WITH saved AS (
       INSERT INTO public.transactions (id, user_id, account_id, transaction_type, status,
         amount_cents, occurred_at, description, transfer_pair_id, source)
       VALUES
         (%1$L, %3$L, %4$L, 'credit_card_payment', 'settled', 20000, '2026-10-21T12:00:00Z', 'Card payment', %2$L, 'manual'),
         (%2$L, %3$L, %5$L, 'credit_card_payment', 'settled', 20000, '2026-10-21T12:00:00Z', 'Card payment', %1$L, 'manual')
       RETURNING id
     )
     SELECT count(*)::text FROM saved$q$,
  :'pay_from', :'pay_to', :'user_a', :'checking_a', :'card_a'
)) AS inserted_pair \gset

SELECT pg_temp.expect_true(:'inserted_pair' = '2', 'both sides of a payment insert together');
SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.transactions
   WHERE (id = :'pay_from' AND transfer_pair_id = :'pay_to')
      OR (id = :'pay_to' AND transfer_pair_id = :'pay_from')) = 2,
  'each side of the payment names the other'
);
SELECT pg_temp.expect_true(
  (SELECT bool_and(source = 'manual' AND import_id IS NULL AND dedup_hash IS NULL)
   FROM public.transactions WHERE user_id = :'user_a'),
  'manual rows have no import and no dedup hash'
);

-- Another user's account, or a pair pointing at another user's row, is refused.
SELECT pg_temp.expect_error_as(:'user_a', format(
  $q$INSERT INTO public.transactions (user_id, account_id, transaction_type, status,
       amount_cents, occurred_at, description, source)
     VALUES (%L, %L, 'purchase', 'settled', 100, now(), 'Not mine', 'manual')$q$,
  :'user_a', :'checking_b'
), '23503', 'a manual row cannot post to another user''s account');
SELECT pg_temp.expect_error_as(:'user_b', format(
  $q$INSERT INTO public.transactions (user_id, account_id, transaction_type, status,
       amount_cents, occurred_at, description, transfer_pair_id, source)
     VALUES (%L, %L, 'transfer_out', 'settled', 100, now(), 'Not mine', %L, 'manual')$q$,
  :'user_b', :'checking_b', :'purchase_id'
), '23503', 'a manual row cannot pair with another user''s row');
SELECT pg_temp.expect_error_as(:'user_a', format(
  $q$INSERT INTO public.transactions (user_id, account_id, transaction_type, status,
       amount_cents, occurred_at, description, source)
     VALUES (%L, %L, 'purchase', 'settled', 100, now(), 'For someone else', 'manual')$q$,
  :'user_b', :'checking_a'
), '42501', 'a manual row cannot be written for another user');
SELECT pg_temp.expect_true(
  pg_temp.run_as(:'user_b', 'SELECT count(*)::text FROM public.transactions') = '0',
  'another user sees none of the manual rows'
);

-- Voiding the payment voids both sides, and each change is audited with
-- ids and status names only.
SELECT pg_temp.run_as(:'user_a', format(
  $q$SELECT public.correct_transactions(ARRAY[%L, %L]::uuid[], '{"status": "void"}'::jsonb, null)::text$q$,
  :'pay_from', :'pay_to'
)) AS voided \gset
SELECT pg_temp.expect_true(:'voided' = '2', 'both sides are voided');
SELECT pg_temp.expect_true(
  (SELECT count(*) = 2
     AND bool_and(metadata -> 'to' ->> 'status' = 'void')
     AND bool_and(metadata::text NOT LIKE '%20000%' AND metadata::text NOT ILIKE '%payment%')
   FROM public.audit_events
   WHERE entity_id IN (:'pay_from', :'pay_to')
     AND event_type = 'transaction_corrected' AND user_id = :'user_a'),
  'each void is audited without the amount or description'
);

DELETE FROM auth.users WHERE email LIKE 'manual.it.%@example.test';
