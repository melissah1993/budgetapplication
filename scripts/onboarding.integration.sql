-- ONB-9 acceptance: committing an import, completing statement-first
-- onboarding atomically, and deleting an import. Synthetic users, accounts,
-- and amounts only. Run with psql as postgres against a migrated database.

DELETE FROM auth.users WHERE email LIKE 'onboarding.it.%@example.test';

CREATE FUNCTION pg_temp.expect_true(ok boolean, message text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF ok IS NOT TRUE THEN
    RAISE EXCEPTION 'assertion failed: %', message;
  END IF;
END;
$$;

-- Runs one statement as a signed-in user and returns its first column as text.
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
FROM (VALUES ('onboarding.it.a'), ('onboarding.it.b'), ('onboarding.it.c')) AS labels(label);

SELECT id AS user_a FROM auth.users WHERE email = 'onboarding.it.a@example.test' \gset
SELECT id AS user_b FROM auth.users WHERE email = 'onboarding.it.b@example.test' \gset
SELECT id AS user_c FROM auth.users WHERE email = 'onboarding.it.c@example.test' \gset

SELECT pg_temp.expect_true(
  (SELECT bool_and(NOT prosecdef) FROM pg_proc
   WHERE pronamespace = 'public'::regnamespace
     AND proname IN ('commit_import_batch', 'complete_statement_onboarding', 'delete_import_batch')),
  'the import functions are SECURITY INVOKER'
);
SELECT pg_temp.expect_true(
  NOT has_function_privilege('anon', 'public.complete_statement_onboarding(jsonb, jsonb, integer, integer)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.commit_import_batch(jsonb)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.delete_import_batch(uuid)', 'EXECUTE'),
  'anon cannot import or delete'
);

-- ---------------------------------------------------------------------------
-- Fixtures: user A's checking and reserve accounts; ids for the plan and rows.
-- ---------------------------------------------------------------------------
SELECT pg_temp.run_as(:'user_a', $q$SELECT public.save_financial_account(
  p_name => 'Everyday checking', p_account_type => 'checking', p_role => 'spending', p_balance_cents => 100000)$q$
) AS checking_a \gset
SELECT pg_temp.run_as(:'user_a', $q$SELECT public.save_financial_account(
  p_name => 'Reserve', p_account_type => 'savings', p_role => 'reserve', p_balance_cents => 50000)$q$
) AS reserve_a \gset
SELECT pg_temp.run_as(:'user_c', $q$SELECT public.save_financial_account(
  p_name => 'Checking', p_account_type => 'checking', p_role => 'spending', p_balance_cents => 1000)$q$
) AS checking_c \gset

SELECT gen_random_uuid() AS bucket_food \gset
SELECT gen_random_uuid() AS tx_grocery \gset
SELECT gen_random_uuid() AS tx_out \gset
SELECT gen_random_uuid() AS tx_in \gset

SELECT jsonb_build_object(
  'goals', '[]'::jsonb,
  'buckets', jsonb_build_array(jsonb_build_object(
    'id', :'bucket_food', 'name', 'Food', 'bucket_type', 'essential',
    'funded_goal_id', null, 'monthly_target_cents', 63000, 'cap_type', 'none', 'sort_order', 0
  ))
)::text AS plan_a \gset

SELECT jsonb_build_object(
  'label', 'Statements imported during setup, 2026-10-18',
  'purpose', 'onboarding',
  'coverage', jsonb_build_array(jsonb_build_object('accountId', :'checking_a', 'start', '2026-07-01', 'end', '2026-09-30', 'rows', 2)),
  'transactions', jsonb_build_array(
    jsonb_build_object('id', :'tx_grocery', 'account_id', :'checking_a', 'transaction_type', 'purchase',
      'status', 'settled', 'amount_cents', 4550, 'occurred_on', '2026-09-02', 'description', 'City Grocery',
      'raw_description', 'CITY GROCERY #12', 'dedup_hash', repeat('a', 64), 'bucket_id', :'bucket_food', 'pair_id', null),
    jsonb_build_object('id', :'tx_out', 'account_id', :'checking_a', 'transaction_type', 'transfer_out',
      'status', 'settled', 'amount_cents', 81600, 'occurred_on', '2026-09-01', 'description', 'Transfer',
      'raw_description', 'TRANSFER TO 5678', 'dedup_hash', repeat('b', 64), 'bucket_id', null, 'pair_id', :'tx_in'),
    jsonb_build_object('id', :'tx_in', 'account_id', :'reserve_a', 'transaction_type', 'transfer_in',
      'status', 'settled', 'amount_cents', 81600, 'occurred_on', '2026-09-02', 'description', 'Transfer',
      'raw_description', 'TRANSFER FROM 1234', 'dedup_hash', repeat('c', 64), 'bucket_id', null, 'pair_id', :'tx_out')
  ),
  'rules', jsonb_build_array(jsonb_build_object('match_pattern', 'CITY GROCERY', 'bucket_id', :'bucket_food'))
)::text AS batch_a \gset

-- ---------------------------------------------------------------------------
-- A failure inside the batch rolls back the plan too: user C points a row at
-- user A's account, so nothing is saved and C is not onboarded.
-- ---------------------------------------------------------------------------
SELECT gen_random_uuid() AS bucket_c \gset
SELECT pg_temp.expect_error_as(:'user_c', format(
  'SELECT public.complete_statement_onboarding(%L::jsonb, %L::jsonb, 2026, 10)',
  jsonb_build_object('goals', '[]'::jsonb, 'buckets', jsonb_build_array(jsonb_build_object(
    'id', :'bucket_c', 'name', 'Food', 'bucket_type', 'essential', 'funded_goal_id', null,
    'monthly_target_cents', 1000, 'cap_type', 'none', 'sort_order', 0))),
  jsonb_build_object('label', 'x', 'purpose', 'onboarding', 'coverage', '[]'::jsonb, 'rules', '[]'::jsonb,
    'transactions', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'account_id', :'checking_a',
      'transaction_type', 'purchase', 'status', 'settled', 'amount_cents', 100, 'occurred_on', '2026-09-02',
      'description', 'x', 'raw_description', 'x', 'dedup_hash', repeat('d', 64), 'bucket_id', null, 'pair_id', null)))
), '23503', 'a row on another user''s account fails the whole save');

SELECT pg_temp.expect_true(
  (SELECT onboarded_at IS NULL FROM public.profiles WHERE id = :'user_c')
  AND (SELECT count(*) FROM public.budget_buckets WHERE id = :'bucket_c') = 0
  AND (SELECT count(*) FROM public.imported_files WHERE user_id = :'user_c') = 0
  AND (SELECT count(*) FROM public.budget_buckets WHERE user_id = :'user_c' AND archived_at IS NOT NULL) = 0,
  'a failed onboarding leaves no plan, no import, starter buckets untouched, and the user not onboarded'
);

-- ---------------------------------------------------------------------------
-- The happy path: plan and rows saved together.
-- ---------------------------------------------------------------------------
SELECT pg_temp.run_as(:'user_a', format(
  'SELECT public.complete_statement_onboarding(%L::jsonb, %L::jsonb, 2026, 10)::text',
  :'plan_a', :'batch_a'
)) AS outcome_a \gset

SELECT pg_temp.expect_true(
  (:'outcome_a')::jsonb ->> 'status' = 'saved'
  AND ((:'outcome_a')::jsonb -> 'import' ->> 'inserted')::int = 3
  AND ((:'outcome_a')::jsonb -> 'import' ->> 'skipped')::int = 0,
  'onboarding reports three rows inserted'
);
SELECT ((:'outcome_a')::jsonb -> 'import' ->> 'import_id') AS import_a \gset

SELECT pg_temp.expect_true(
  (SELECT onboarded_at IS NOT NULL FROM public.profiles WHERE id = :'user_a')
  AND (SELECT count(*) FROM public.budget_buckets WHERE id = :'bucket_food' AND archived_at IS NULL) = 1
  AND (SELECT count(*) FROM public.transactions WHERE import_id = :'import_a' AND source = 'csv') = 3
  AND (SELECT bucket_id FROM public.transactions WHERE id = :'tx_grocery') = :'bucket_food'::uuid
  AND (SELECT transfer_pair_id FROM public.transactions WHERE id = :'tx_out') = :'tx_in'::uuid
  AND (SELECT transfer_pair_id FROM public.transactions WHERE id = :'tx_in') = :'tx_out'::uuid,
  'plan and rows saved; the grocery row is in Food; the transfer is paired both ways'
);

SELECT pg_temp.expect_true(
  (SELECT label = 'Statements imported during setup, 2026-10-18' AND purpose = 'onboarding'
     AND filename IS NULL AND row_count = 3 AND status = 'committed'
   FROM public.imported_files WHERE id = :'import_a')
  AND (SELECT count(*) FROM public.import_rows) = 0,
  'the import keeps a neutral label and counts; nothing is staged'
);

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.categorization_rules
   WHERE user_id = :'user_a' AND match_pattern = 'CITY GROCERY' AND bucket_id = :'bucket_food') = 1,
  'the remembered correction is saved as a rule'
);

SELECT pg_temp.expect_true(
  (SELECT metadata = jsonb_build_object('inserted', 3, 'skipped', 0, 'rules', 1)
   FROM public.audit_events WHERE entity_id = :'import_a' AND event_type = 'import_committed'),
  'the audit row holds counts only'
);

-- ---------------------------------------------------------------------------
-- A repeat submission writes nothing more.
-- ---------------------------------------------------------------------------
SELECT pg_temp.run_as(:'user_a', format(
  'SELECT public.complete_statement_onboarding(%L::jsonb, %L::jsonb, 2026, 10)::text',
  :'plan_a', :'batch_a'
)) AS repeat_a \gset

SELECT pg_temp.expect_true(
  (:'repeat_a')::jsonb ->> 'status' = 'already_onboarded'
  AND (SELECT count(*) FROM public.transactions WHERE user_id = :'user_a') = 3
  AND (SELECT count(*) FROM public.imported_files WHERE user_id = :'user_a') = 1,
  'a second submission is already_onboarded and adds nothing'
);

-- ---------------------------------------------------------------------------
-- Committing the same rows again (new ids, same hashes) inserts nothing.
-- ---------------------------------------------------------------------------
SELECT pg_temp.run_as(:'user_a', format(
  'SELECT public.commit_import_batch(%L::jsonb)::text',
  jsonb_set(
    jsonb_set(
      jsonb_set((:'batch_a')::jsonb, '{transactions,0,id}', to_jsonb(gen_random_uuid())),
      '{transactions,1,id}', to_jsonb(gen_random_uuid())),
    '{transactions,2,id}', to_jsonb(gen_random_uuid()))
)) AS again_a \gset

SELECT pg_temp.expect_true(
  ((:'again_a')::jsonb ->> 'inserted')::int = 0
  AND ((:'again_a')::jsonb ->> 'skipped')::int = 3
  AND (SELECT count(*) FROM public.transactions WHERE user_id = :'user_a') = 3,
  're-importing the same rows inserts nothing and reports them skipped'
);
SELECT ((:'again_a')::jsonb ->> 'import_id') AS import_again \gset

-- ---------------------------------------------------------------------------
-- Deleting an import: only its rows go; a partner outside it stays, unpaired.
-- ---------------------------------------------------------------------------
SELECT pg_temp.run_as(:'user_a', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at, description, transfer_pair_id)
     VALUES (%L, %L, 'transfer_in', 100, '2026-09-05T12:00:00Z', 'Synthetic manual partner', %L)
     RETURNING id::text$q$,
  :'user_a', :'reserve_a', :'tx_out'
)) AS manual_partner \gset

SELECT pg_temp.expect_error_as(:'user_b', format(
  'SELECT public.delete_import_batch(%L)', :'import_a'
), 'P0002', 'another user cannot delete this import');
SELECT pg_temp.expect_error_as(:'user_a', format(
  'SELECT public.delete_import_batch(%L)', gen_random_uuid()
), 'P0002', 'an unknown import is not found');

SELECT pg_temp.run_as(:'user_a', format(
  'SELECT public.delete_import_batch(%L)::text', :'import_a'
)) AS deleted_count \gset

SELECT pg_temp.expect_true(
  :'deleted_count'::int = 3
  AND (SELECT count(*) FROM public.transactions WHERE import_id = :'import_a') = 0
  AND (SELECT count(*) FROM public.imported_files WHERE id = :'import_a') = 0
  AND (SELECT transfer_pair_id IS NULL FROM public.transactions WHERE id = :'manual_partner'::uuid)
  AND (SELECT count(*) FROM public.budget_buckets WHERE id = :'bucket_food') = 1
  AND (SELECT count(*) FROM public.imported_files WHERE id = :'import_again') = 1,
  'the import and its three rows are gone; the plan, the partner, and the other import stay'
);

SELECT pg_temp.expect_true(
  (SELECT metadata = jsonb_build_object('transactions', 3)
   FROM public.audit_events WHERE entity_id = :'import_a' AND event_type = 'import_deleted'),
  'the deletion is audited with a count only'
);

-- ---------------------------------------------------------------------------
-- "Use for setup only" (D1): the plan without an import.
-- ---------------------------------------------------------------------------
SELECT pg_temp.run_as(:'user_b', format(
  'SELECT public.complete_statement_onboarding(%L::jsonb, NULL, 2026, 10)::text',
  jsonb_build_object('goals', '[]'::jsonb, 'buckets', '[]'::jsonb)
)) AS outcome_b \gset

SELECT pg_temp.expect_true(
  (:'outcome_b')::jsonb ->> 'status' = 'saved'
  AND (SELECT onboarded_at IS NOT NULL FROM public.profiles WHERE id = :'user_b')
  AND (SELECT count(*) FROM public.imported_files WHERE user_id = :'user_b') = 0,
  'setup only saves the plan and no import'
);

DELETE FROM auth.users WHERE email LIKE 'onboarding.it.%@example.test';
