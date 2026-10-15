-- ONB-1 acceptance: canonical transaction columns, ledger dedup, tenant-safe
-- links, deleting an import, and no server-side staging. Synthetic users and
-- amounts only. Run with psql as postgres against a migrated local database.

DELETE FROM auth.users WHERE email LIKE 'imports.it.%@example.test';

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

-- Runs one statement as a signed-in user.
CREATE FUNCTION pg_temp.run_as(p_user uuid, p_sql text)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text,
    true
  );
  SET LOCAL ROLE authenticated;
  EXECUTE p_sql;
  RESET ROLE;
END;
$$;

-- Runs one statement as a signed-in user and requires it to fail with
-- the given SQLSTATE.
CREATE FUNCTION pg_temp.expect_error_as(
  p_user uuid, p_sql text, p_state text, p_message text
)
RETURNS void
LANGUAGE plpgsql
AS $$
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
        RAISE EXCEPTION 'expected % (%), got %: %',
          p_state, p_message, SQLSTATE, SQLERRM;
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
FROM (VALUES ('imports.it.a'), ('imports.it.b')) AS labels(label);

SELECT id AS user_a FROM auth.users WHERE email = 'imports.it.a@example.test' \gset
SELECT id AS user_b FROM auth.users WHERE email = 'imports.it.b@example.test' \gset

-- ---------------------------------------------------------------------------
-- Fixtures, created as each user through the normal paths.
-- ---------------------------------------------------------------------------
BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.save_financial_account(
  p_name => 'Everyday checking', p_account_type => 'checking',
  p_role => 'spending', p_balance_cents => 100000
) AS checking_a \gset
SELECT public.save_financial_account(
  p_name => 'Reserve', p_account_type => 'savings',
  p_role => 'reserve', p_balance_cents => 50000
) AS savings_a \gset
SELECT public.save_budget_bucket(
  p_name => 'Imports IT bucket', p_bucket_type => 'essential',
  p_monthly_target_cents => 40000, p_cap_type => 'none',
  p_year => 2026, p_month => 10
) AS bucket_a \gset
INSERT INTO public.imported_files (user_id, label, purpose, coverage)
VALUES (
  :'user_a', 'Import of 2026-10-15', 'onboarding',
  jsonb_build_array(jsonb_build_object(
    'accountId', :'checking_a', 'start', '2026-07-01', 'end', '2026-09-30', 'rows', 3
  ))
)
RETURNING id AS import_a \gset
RESET ROLE;
COMMIT;

BEGIN;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_b', 'role', 'authenticated')::text,
  true
);
SET LOCAL ROLE authenticated;
SELECT public.save_financial_account(
  p_name => 'Checking', p_account_type => 'checking',
  p_role => 'spending', p_balance_cents => 1000
) AS checking_b \gset
RESET ROLE;
COMMIT;

-- ---------------------------------------------------------------------------
-- Canonical columns: manual by default; CSV rows belong to an import; only
-- provider rows carry a provider id.
-- ---------------------------------------------------------------------------
SELECT pg_temp.run_as(:'user_a', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at, description)
     VALUES (%L, %L, 'purchase', 1200, '2026-09-02T12:00:00Z', 'Synthetic manual')$q$,
  :'user_a', :'checking_a'
));

SELECT pg_temp.expect_true(
  (SELECT source = 'manual' AND import_id IS NULL AND external_id IS NULL
   FROM public.transactions
   WHERE account_id = :'checking_a' AND description = 'Synthetic manual'),
  'a row written without a source is manual'
);

SELECT pg_temp.expect_error_as(:'user_a', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at, source)
     VALUES (%L, %L, 'purchase', 100, '2026-09-03T12:00:00Z', 'csv')$q$,
  :'user_a', :'checking_a'
), '23514', 'a CSV row needs its import');

SELECT pg_temp.expect_error_as(:'user_a', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at, import_id)
     VALUES (%L, %L, 'purchase', 100, '2026-09-03T12:00:00Z', %L)$q$,
  :'user_a', :'checking_a', :'import_a'
), '23514', 'a manual row cannot claim an import');

SELECT pg_temp.expect_error_as(:'user_a', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at, external_id)
     VALUES (%L, %L, 'purchase', 100, '2026-09-03T12:00:00Z', 'prov-1')$q$,
  :'user_a', :'checking_a'
), '23514', 'only provider rows carry an external id');

-- Two Plaid rows with the same provider id on one account are one row.
SELECT pg_temp.run_as(:'user_a', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at, source, external_id)
     VALUES (%L, %L, 'purchase', 700, '2026-09-04T12:00:00Z', 'plaid', 'prov-1')$q$,
  :'user_a', :'checking_a'
));
SELECT pg_temp.expect_error_as(:'user_a', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at, source, external_id)
     VALUES (%L, %L, 'purchase', 700, '2026-09-04T12:00:00Z', 'plaid', 'prov-1')$q$,
  :'user_a', :'checking_a'
), '23505', 'a provider id is unique per account');

-- ---------------------------------------------------------------------------
-- Ledger dedup: one row per account and hash; a voided row does not count;
-- the same hash on another account is a different transaction.
-- ---------------------------------------------------------------------------
SELECT pg_temp.run_as(:'user_a', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at,
        description, raw_description, source, import_id, dedup_hash)
     VALUES
       (%1$L, %2$L, 'purchase', 450, '2026-09-10T12:00:00Z', 'COFFEE', 'COFFEE', 'csv', %3$L, 'hash-coffee-0'),
       (%1$L, %2$L, 'purchase', 450, '2026-09-10T12:00:00Z', 'COFFEE', 'COFFEE', 'csv', %3$L, 'hash-coffee-1'),
       (%1$L, %2$L, 'transfer_out', 20000, '2026-09-12T12:00:00Z', 'TRANSFER', 'TRANSFER', 'csv', %3$L, 'hash-transfer')$q$,
  :'user_a', :'checking_a', :'import_a'
));

SELECT pg_temp.expect_error_as(:'user_a', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at,
        source, import_id, dedup_hash)
     VALUES (%L, %L, 'purchase', 450, '2026-09-10T12:00:00Z', 'csv', %L, 'hash-coffee-0')$q$,
  :'user_a', :'checking_a', :'import_a'
), '23505', 're-importing a row adds nothing');

SELECT pg_temp.run_as(:'user_a', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at,
        source, import_id, dedup_hash)
     VALUES (%L, %L, 'purchase', 450, '2026-09-10T12:00:00Z', 'csv', %L, 'hash-coffee-0')$q$,
  :'user_a', :'savings_a', :'import_a'
));

SELECT pg_temp.run_as(:'user_a', format(
  $q$UPDATE public.transactions SET status = 'void'
     WHERE account_id = %L AND dedup_hash = 'hash-coffee-1'$q$,
  :'checking_a'
));
SELECT pg_temp.run_as(:'user_a', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at,
        source, import_id, dedup_hash)
     VALUES (%L, %L, 'purchase', 450, '2026-09-10T12:00:00Z', 'csv', %L, 'hash-coffee-1')$q$,
  :'user_a', :'checking_a', :'import_a'
));

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.transactions
   WHERE account_id = :'checking_a' AND dedup_hash = 'hash-coffee-1') = 2,
  'a voided row does not block its replacement'
);

-- ---------------------------------------------------------------------------
-- Tenant-safe links: user B cannot point a row at anything of user A's.
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect_error_as(:'user_b', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at)
     VALUES (%L, %L, 'purchase', 100, '2026-09-05T12:00:00Z')$q$,
  :'user_b', :'checking_a'
), '23503', 'B cannot post to A''s account');

SELECT pg_temp.expect_error_as(:'user_b', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at, bucket_id)
     VALUES (%L, %L, 'purchase', 100, '2026-09-05T12:00:00Z', %L)$q$,
  :'user_b', :'checking_b', :'bucket_a'
), '23503', 'B cannot categorize into A''s bucket');

SELECT pg_temp.expect_error_as(:'user_b', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at, source, import_id)
     VALUES (%L, %L, 'purchase', 100, '2026-09-05T12:00:00Z', 'csv', %L)$q$,
  :'user_b', :'checking_b', :'import_a'
), '23503', 'B cannot attach a row to A''s import');

SELECT id AS txn_a FROM public.transactions
WHERE account_id = :'checking_a' AND dedup_hash = 'hash-transfer' \gset

SELECT pg_temp.expect_error_as(:'user_b', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at, transfer_pair_id)
     VALUES (%L, %L, 'transfer_in', 100, '2026-09-05T12:00:00Z', %L)$q$,
  :'user_b', :'checking_b', :'txn_a'
), '23503', 'B cannot pair with A''s transaction');

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.transactions WHERE user_id = :'user_b') = 0,
  'user B wrote nothing'
);

-- ---------------------------------------------------------------------------
-- Imports: no file name, a neutral label, a known purpose, coverage as a
-- list; and nothing can be staged in import_rows.
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect_error_as(:'user_a', format(
  $q$INSERT INTO public.imported_files (user_id, label, filename)
     VALUES (%L, 'Import', 'statement_1234.csv')$q$, :'user_a'
), '23514', 'a file name is never stored');

SELECT pg_temp.expect_error_as(:'user_a', format(
  $q$INSERT INTO public.imported_files (user_id) VALUES (%L)$q$, :'user_a'
), '23502', 'an import needs a label');

SELECT pg_temp.expect_error_as(:'user_a', format(
  $q$INSERT INTO public.imported_files (user_id, label, purpose)
     VALUES (%L, 'Import', 'other')$q$, :'user_a'
), '23514', 'purpose is onboarding or import');

SELECT pg_temp.expect_error_as(:'user_a', format(
  $q$INSERT INTO public.imported_files (user_id, label, coverage)
     VALUES (%L, 'Import', '{}'::jsonb)$q$, :'user_a'
), '23514', 'coverage is a list');

SELECT pg_temp.expect_error_as(:'user_a', format(
  $q$INSERT INTO public.import_rows (user_id, file_id, row_number, raw_data)
     VALUES (%L, %L, 1, '{"description":"COFFEE"}'::jsonb)$q$,
  :'user_a', :'import_a'
), '23514', 'import_rows accepts nothing');

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.import_rows) = 0,
  'no staged rows exist'
);

-- ---------------------------------------------------------------------------
-- Deleting an import deletes its rows, and only its rows. A transfer partner
-- outside the import loses its pair link and stays.
-- ---------------------------------------------------------------------------
SELECT pg_temp.run_as(:'user_a', format(
  $q$INSERT INTO public.transactions
       (user_id, account_id, transaction_type, amount_cents, occurred_at,
        description, transfer_pair_id)
     VALUES (%L, %L, 'transfer_in', 20000, '2026-09-13T12:00:00Z', 'Synthetic partner',
             (SELECT id FROM public.transactions
              WHERE account_id = %L AND dedup_hash = 'hash-transfer'))$q$,
  :'user_a', :'savings_a', :'checking_a'
));

SELECT pg_temp.run_as(:'user_a', format(
  $q$DELETE FROM public.imported_files WHERE id = %L$q$, :'import_a'
));

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.transactions WHERE import_id = :'import_a') = 0
  AND (SELECT count(*) FROM public.transactions
       WHERE user_id = :'user_a' AND source = 'manual') = 2,
  'the import''s rows are gone; manual rows remain'
);

SELECT pg_temp.expect_true(
  (SELECT transfer_pair_id IS NULL FROM public.transactions
   WHERE description = 'Synthetic partner' AND user_id = :'user_a'),
  'the partner outside the import stays, unpaired'
);

-- ---------------------------------------------------------------------------
-- Link actions: deleting a bucket uncategorizes, never deletes or orphans
-- the owner column; deleting an account removes its rows.
-- ---------------------------------------------------------------------------
SELECT pg_temp.run_as(:'user_a', format(
  $q$UPDATE public.transactions SET bucket_id = %L
     WHERE description = 'Synthetic manual'$q$, :'bucket_a'
));
DELETE FROM public.budget_buckets WHERE id = :'bucket_a';

SELECT pg_temp.expect_true(
  (SELECT bucket_id IS NULL AND user_id = :'user_a' FROM public.transactions
   WHERE description = 'Synthetic manual'),
  'a deleted bucket leaves the transaction uncategorized'
);

DELETE FROM public.financial_accounts WHERE id = :'checking_a';

SELECT pg_temp.expect_true(
  (SELECT count(*) FROM public.transactions WHERE account_id = :'checking_a') = 0,
  'deleting an account removes its transactions'
);

DELETE FROM auth.users WHERE email LIKE 'imports.it.%@example.test';
