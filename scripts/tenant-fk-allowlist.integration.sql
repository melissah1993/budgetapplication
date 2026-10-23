-- Criterion 6.17 (SEC-2). A single-column foreign key inside public can
-- point at another user's row, because the key does not include user_id.
-- Keys to auth.users are the ownership column itself and are not listed.
--
-- This list may only shrink. A constraint that appears in the database and
-- not here fails the script. A name that stays here after the constraint
-- becomes composite fails it too, so the list has to be deleted down.

DO $$
DECLARE
  expected text[] := ARRAY[
    'account_balance_snapshots_account_id_fkey',
    'budget_buckets_parent_id_fkey',
    'budget_categories_budget_id_fkey',
    'budget_categories_category_id_fkey',
    'budget_periods_paycheck_id_fkey',
    'category_rules_category_id_fkey',
    'debt_payments_debt_id_fkey',
    'debt_payments_transaction_id_fkey',
    'goal_contributions_goal_id_fkey',
    'goal_contributions_source_allocation_id_fkey',
    'goal_contributions_source_transaction_id_fkey',
    'goals_linked_account_id_fkey',
    'import_rows_file_id_fkey',
    'import_rows_transaction_id_fkey',
    'paycheck_allocations_bucket_id_fkey',
    'paycheck_allocations_debt_id_fkey',
    'paycheck_allocations_goal_id_fkey',
    'paycheck_allocations_paycheck_id_fkey',
    'paycheck_allocations_recurring_bill_id_fkey',
    'recurring_bills_bucket_id_fkey',
    'recurring_bills_default_category_id_fkey',
    'reimbursements_original_transaction_id_fkey',
    'transaction_categories_parent_id_fkey',
    'transactions_import_row_id_fkey'
  ];
  actual text[];
  extra text[];
  stale text[];
BEGIN
  SELECT coalesce(array_agg(conname ORDER BY conname), '{}')
  INTO actual
  FROM pg_constraint
  WHERE contype = 'f'
    AND connamespace = 'public'::regnamespace
    AND cardinality(conkey) = 1
    AND confrelid <> 'auth.users'::regclass;

  SELECT coalesce(array_agg(name ORDER BY name), '{}')
  INTO extra
  FROM unnest(actual) AS name
  WHERE name <> ALL (expected);

  SELECT coalesce(array_agg(name ORDER BY name), '{}')
  INTO stale
  FROM unnest(expected) AS name
  WHERE name <> ALL (actual);

  IF cardinality(extra) > 0 OR cardinality(stale) > 0 THEN
    RAISE EXCEPTION
      'single-column tenant foreign keys drifted. new: %, no longer in the database: %',
      extra,
      stale;
  END IF;
END $$;
