-- Correcting transactions (beta-release-criteria.md 2.10; rules.md
-- Transactions #11, #12). Synthetic users, accounts, and amounts only. Run
-- with psql as postgres against a migrated database.

DELETE FROM auth.users WHERE email LIKE 'corrections.it.%@example.test';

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
FROM (VALUES ('corrections.it.a'), ('corrections.it.b')) AS labels(label);

SELECT id AS user_a FROM auth.users WHERE email = 'corrections.it.a@example.test' \gset
SELECT id AS user_b FROM auth.users WHERE email = 'corrections.it.b@example.test' \gset

SELECT pg_temp.expect_true(
  (SELECT NOT prosecdef FROM pg_proc
   WHERE pronamespace = 'public'::regnamespace AND proname = 'correct_transactions')
  AND NOT has_function_privilege('anon', 'public.correct_transactions(uuid[], jsonb, jsonb)', 'EXECUTE'),
  'correct_transactions is SECURITY INVOKER and closed to anon'
);

-- ---------------------------------------------------------------------------
-- Fixtures: user A onboards with Food and Fun, and an import of four rows:
-- two grocery purchases, and a transfer paired with its savings side.
-- ---------------------------------------------------------------------------
SELECT pg_temp.run_as(:'user_a', $q$SELECT public.save_financial_account(
  p_name => 'Everyday checking', p_account_type => 'checking', p_role => 'spending', p_balance_cents => 100000)$q$
) AS checking_a \gset
SELECT pg_temp.run_as(:'user_a', $q$SELECT public.save_financial_account(
  p_name => 'Reserve', p_account_type => 'savings', p_role => 'reserve', p_balance_cents => 50000)$q$
) AS reserve_a \gset

SELECT gen_random_uuid() AS bucket_food \gset
SELECT gen_random_uuid() AS bucket_fun \gset
SELECT gen_random_uuid() AS tx_one \gset
SELECT gen_random_uuid() AS tx_two \gset
SELECT gen_random_uuid() AS tx_out \gset
SELECT gen_random_uuid() AS tx_in \gset

SELECT pg_temp.run_as(:'user_a', format(
  'SELECT public.complete_statement_onboarding(%L::jsonb, %L::jsonb, 2026, 10)::text',
  jsonb_build_object('goals', '[]'::jsonb, 'buckets', jsonb_build_array(
    jsonb_build_object('id', :'bucket_food', 'name', 'Food', 'bucket_type', 'essential',
      'funded_goal_id', null, 'monthly_target_cents', 40000, 'cap_type', 'none', 'sort_order', 0),
    jsonb_build_object('id', :'bucket_fun', 'name', 'Fun', 'bucket_type', 'discretionary',
      'funded_goal_id', null, 'monthly_target_cents', 10000, 'cap_type', 'none', 'sort_order', 1))),
  jsonb_build_object('label', 'Statements imported during setup, 2026-10-20', 'purpose', 'onboarding',
    'coverage', '[]'::jsonb, 'rules', '[]'::jsonb,
    'transactions', jsonb_build_array(
      jsonb_build_object('id', :'tx_one', 'account_id', :'checking_a', 'transaction_type', 'purchase',
        'status', 'pending_categorization', 'amount_cents', 4550, 'occurred_on', '2026-09-02',
        'description', 'City Grocery', 'raw_description', 'CITY GROCERY #12',
        'dedup_hash', repeat('1', 64), 'bucket_id', :'bucket_food', 'pair_id', null),
      jsonb_build_object('id', :'tx_two', 'account_id', :'checking_a', 'transaction_type', 'purchase',
        'status', 'settled', 'amount_cents', 2000, 'occurred_on', '2026-09-09',
        'description', 'City Grocery', 'raw_description', 'CITY GROCERY #12',
        'dedup_hash', repeat('2', 64), 'bucket_id', :'bucket_food', 'pair_id', null),
      jsonb_build_object('id', :'tx_out', 'account_id', :'checking_a', 'transaction_type', 'transfer_out',
        'status', 'settled', 'amount_cents', 30000, 'occurred_on', '2026-09-01',
        'description', 'Transfer', 'raw_description', 'TRANSFER TO 5678',
        'dedup_hash', repeat('3', 64), 'bucket_id', null, 'pair_id', :'tx_in'),
      jsonb_build_object('id', :'tx_in', 'account_id', :'reserve_a', 'transaction_type', 'transfer_in',
        'status', 'settled', 'amount_cents', 30000, 'occurred_on', '2026-09-01',
        'description', 'Transfer', 'raw_description', 'TRANSFER FROM 1234',
        'dedup_hash', repeat('4', 64), 'bucket_id', null, 'pair_id', :'tx_out')))
)) AS outcome_a \gset

SELECT pg_temp.expect_true(
  (:'outcome_a')::jsonb ->> 'status' = 'saved',
  'fixture onboarding saved'
);

-- ---------------------------------------------------------------------------
-- 2.10: recategorizing keeps the original description and is audited.
-- ---------------------------------------------------------------------------
SELECT pg_temp.run_as(:'user_a', format(
  'SELECT public.correct_transactions(ARRAY[%L]::uuid[], %L::jsonb)::text',
  :'tx_one',
  jsonb_build_object('bucket_id', :'bucket_fun', 'status', 'settled')
)) AS corrected_one \gset

SELECT pg_temp.expect_true(
  :'corrected_one' = '1'
  AND (SELECT bucket_id = :'bucket_fun'::uuid AND status = 'settled'
         AND raw_description = 'CITY GROCERY #12' AND amount_cents = 4550
       FROM public.transactions WHERE id = :'tx_one'),
  'the row moves to Fun and is reviewed; its bank text and amount are unchanged'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) = 1
     AND bool_and(metadata -> 'changed' = '["bucket_id", "status"]'::jsonb)
     AND bool_and(metadata -> 'from' ->> 'status' = 'pending_categorization')
     AND bool_and(metadata -> 'to' ->> 'bucket_id' = :'bucket_fun')
     AND bool_and(metadata::text NOT LIKE '%4550%' AND metadata::text NOT ILIKE '%grocery%')
   FROM public.audit_events
   WHERE entity_id = :'tx_one' AND event_type = 'transaction_corrected' AND user_id = :'user_a'),
  'one audit row names the fields and ids, with no amount or description'
);

-- A direct update under RLS is audited too, and cannot touch the bank text.
SELECT pg_temp.run_as(:'user_a', format(
  'UPDATE public.transactions SET is_excluded_from_spending = true WHERE id = %L RETURNING id::text',
  :'tx_two'
)) AS direct_update \gset
SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.audit_events
   WHERE entity_id = :'tx_two' AND event_type = 'transaction_corrected'
     AND metadata -> 'changed' = '["is_excluded_from_spending"]'::jsonb) = 1,
  'a direct update is audited by the trigger'
);
SELECT pg_temp.expect_error_as(:'user_a', format(
  'UPDATE public.transactions SET raw_description = %L WHERE id = %L',
  'EDITED', :'tx_two'
), '23514', 'an imported row keeps its bank text');
SELECT pg_temp.expect_error_as(:'user_a', format(
  'UPDATE public.transactions SET amount_cents = 1 WHERE id = %L',
  :'tx_two'
), '23514', 'an imported row keeps its amount');

-- ---------------------------------------------------------------------------
-- Corrections stay consistent with how the money moved.
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect_error_as(:'user_a', format(
  'SELECT public.correct_transactions(ARRAY[%L]::uuid[], %L::jsonb)',
  :'tx_two', jsonb_build_object('transaction_type', 'income', 'bucket_id', null)
), '23514', 'a purchase cannot become income');
SELECT pg_temp.expect_error_as(:'user_a', format(
  'SELECT public.correct_transactions(ARRAY[%L]::uuid[], %L::jsonb)',
  :'tx_out', jsonb_build_object('transaction_type', 'purchase')
), '23514', 'a matched transfer cannot change type');
SELECT pg_temp.expect_error_as(:'user_a', format(
  'SELECT public.correct_transactions(ARRAY[%L]::uuid[], %L::jsonb)',
  :'tx_out', jsonb_build_object('bucket_id', :'bucket_food')
), '23514', 'a transfer cannot go in a bucket');
SELECT pg_temp.expect_error_as(:'user_a', format(
  'SELECT public.correct_transactions(ARRAY[%L]::uuid[], %L::jsonb)',
  :'tx_two', jsonb_build_object('status', 'pending')
), '23514', 'an edit cannot mark a row pending');

-- A purchase can become a fee; an unchanged type is fine for any row.
SELECT pg_temp.run_as(:'user_a', format(
  'SELECT public.correct_transactions(ARRAY[%L]::uuid[], %L::jsonb)::text',
  :'tx_two', jsonb_build_object('transaction_type', 'fee')
)) AS to_fee \gset
SELECT pg_temp.expect_true(
  (SELECT transaction_type = 'fee' FROM public.transactions WHERE id = :'tx_two'),
  'a purchase can be corrected to a fee'
);

-- An archived bucket takes no new rows.
SELECT pg_temp.run_as(:'user_a', format(
  'SELECT public.set_budget_bucket_archived(%L, true)::text', :'bucket_fun'
)) AS archived \gset
SELECT pg_temp.expect_error_as(:'user_a', format(
  'SELECT public.correct_transactions(ARRAY[%L]::uuid[], %L::jsonb)',
  :'tx_two', jsonb_build_object('bucket_id', :'bucket_fun')
), '23514', 'an archived bucket takes no new rows');

-- ---------------------------------------------------------------------------
-- Tenancy and all-or-nothing.
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect_error_as(:'user_b', format(
  'SELECT public.correct_transactions(ARRAY[%L]::uuid[], %L::jsonb)',
  :'tx_two', jsonb_build_object('status', 'pending_categorization')
), 'P0002', 'another user''s transaction is not found');
SELECT pg_temp.expect_error_as(:'user_a', format(
  'SELECT public.correct_transactions(ARRAY[%L, %L]::uuid[], %L::jsonb)',
  :'tx_two', gen_random_uuid(), jsonb_build_object('status', 'pending_categorization')
), 'P0002', 'one unknown id fails the whole correction');
SELECT pg_temp.expect_true(
  (SELECT status = 'settled' FROM public.transactions WHERE id = :'tx_two'),
  'nothing changed after a failed correction'
);

-- ---------------------------------------------------------------------------
-- Many rows at once, and a remembered rule, kept to one per pattern.
-- ---------------------------------------------------------------------------
SELECT pg_temp.run_as(:'user_a', format(
  'SELECT public.correct_transactions(ARRAY[%L, %L]::uuid[], %L::jsonb, %L::jsonb)::text',
  :'tx_one', :'tx_two',
  jsonb_build_object('bucket_id', :'bucket_food'),
  jsonb_build_object('match_pattern', 'city grocery', 'bucket_id', :'bucket_food')
)) AS bulk \gset
SELECT pg_temp.run_as(:'user_a', format(
  'SELECT public.correct_transactions(ARRAY[%L]::uuid[], %L::jsonb, %L::jsonb)::text',
  :'tx_one',
  jsonb_build_object('bucket_id', :'bucket_food'),
  jsonb_build_object('match_pattern', 'city grocery', 'bucket_id', :'bucket_food')
)) AS again \gset
SELECT pg_temp.expect_true(
  :'bulk' = '2'
  AND (SELECT count(*) FROM public.transactions
       WHERE id IN (:'tx_one', :'tx_two') AND bucket_id = :'bucket_food') = 2
  AND (SELECT count(*) FROM public.categorization_rules
       WHERE user_id = :'user_a' AND match_pattern = 'city grocery'
         AND bucket_id = :'bucket_food' AND priority = 100) = 1,
  'two rows corrected together; the remembered rule is saved once'
);

-- ---------------------------------------------------------------------------
-- SEC-1 (G16): a remembered rule points only at one of its owner's active
-- buckets, whichever path writes it.
-- ---------------------------------------------------------------------------
INSERT INTO public.budget_buckets (user_id, name, bucket_type)
VALUES (:'user_b', 'Someone else''s bucket', 'discretionary')
RETURNING id AS bucket_b \gset
INSERT INTO public.budget_buckets (user_id, name, bucket_type, archived_at)
VALUES (:'user_a', 'Old bucket', 'discretionary', now())
RETURNING id AS bucket_archived \gset
INSERT INTO public.merchants (user_id, name)
VALUES (:'user_b', 'Someone else''s merchant')
RETURNING id AS merchant_b \gset

SELECT pg_temp.expect_error_as(:'user_a', format(
  'SELECT public.correct_transactions(ARRAY[%L]::uuid[], %L::jsonb, %L::jsonb)',
  :'tx_one',
  jsonb_build_object('bucket_id', :'bucket_food'),
  jsonb_build_object('match_pattern', 'city grocery', 'bucket_id', :'bucket_b')
), '23503', 'a correction cannot remember another user''s bucket');

SELECT pg_temp.expect_error_as(:'user_a', format(
  'INSERT INTO public.categorization_rules (user_id, match_pattern, bucket_id) VALUES (%L, %L, %L)',
  :'user_a', 'planted', :'bucket_b'
), '23503', 'a rule written directly cannot name another user''s bucket');

SELECT pg_temp.expect_error_as(:'user_a', format(
  'INSERT INTO public.categorization_rules (user_id, match_pattern, bucket_id) VALUES (%L, %L, %L)',
  :'user_a', 'archived', :'bucket_archived'
), '23503', 'a rule cannot name an archived bucket');

SELECT pg_temp.expect_error_as(:'user_a', format(
  'UPDATE public.categorization_rules SET bucket_id = %L WHERE user_id = %L',
  :'bucket_b', :'user_a'
), '23503', 'a rule cannot be re-pointed at another user''s bucket');

SELECT pg_temp.expect_error_as(:'user_a', format(
  'INSERT INTO public.categorization_rules (user_id, match_pattern, merchant_id) VALUES (%L, %L, %L)',
  :'user_a', 'merchant', :'merchant_b'
), '23503', 'a rule cannot name another user''s merchant');

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.categorization_rules
   WHERE user_id = :'user_a' AND match_pattern = 'city grocery'
     AND bucket_id = :'bucket_food') = 1
  AND NOT EXISTS (
    SELECT 1 FROM public.categorization_rules AS r
    JOIN public.budget_buckets AS b ON b.id = r.bucket_id
    WHERE b.user_id <> r.user_id
  ),
  'refused rules changed nothing, and no rule points across users'
);

-- Cleanup.
DELETE FROM auth.users WHERE email LIKE 'corrections.it.%@example.test';
