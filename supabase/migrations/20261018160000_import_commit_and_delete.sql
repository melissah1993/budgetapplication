-- ONB-9: commit an import, complete statement-first onboarding, and delete
-- an import. Design: docs/statement-onboarding.md §3.
--
-- All three are SECURITY INVOKER: RLS applies to every statement and the
-- owner is auth.uid(), never a payload field. Audit rows carry ids and
-- counts only — no amounts, no descriptions (rules.md Security #7, #17).
--
-- Batch payload (built and validated by the server; ids are UUIDs the server
-- generated so pairs and buckets can be linked without RETURNING order):
--   {
--     "label": text, "purpose": "onboarding" | "import",
--     "coverage": [{ accountId, start, end, rows }],
--     "transactions": [{ id, account_id, transaction_type, status,
--                        amount_cents, occurred_on, description,
--                        raw_description, dedup_hash, bucket_id, pair_id }],
--     "rules": [{ match_pattern, bucket_id }]
--   }

CREATE OR REPLACE FUNCTION public.commit_import_batch(p_batch jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_import uuid;
  v_total integer;
  v_inserted integer;
  v_rules integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'commit_import_batch requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  v_total := jsonb_array_length(COALESCE(p_batch -> 'transactions', '[]'::jsonb));

  INSERT INTO public.imported_files (user_id, label, purpose, coverage, status)
  VALUES (
    v_user,
    p_batch ->> 'label',
    COALESCE(p_batch ->> 'purpose', 'import'),
    COALESCE(p_batch -> 'coverage', '[]'::jsonb),
    'committed'
  )
  RETURNING id INTO v_import;

  -- Rows already in the ledger (same account and dedup hash, not void) are
  -- skipped, never an error: importing a statement twice adds nothing.
  -- Pairs are linked afterwards, once both rows are known to exist.
  WITH inserted AS (
    INSERT INTO public.transactions (
      id, user_id, account_id, transaction_type, status, amount_cents,
      occurred_at, description, raw_description, dedup_hash, bucket_id,
      source, import_id
    )
    SELECT
      r.id,
      v_user,
      r.account_id,
      r.transaction_type,
      r.status,
      r.amount_cents,
      (r.occurred_on::text || 'T12:00:00Z')::timestamptz,
      r.description,
      r.raw_description,
      r.dedup_hash,
      r.bucket_id,
      'csv',
      v_import
    FROM jsonb_to_recordset(COALESCE(p_batch -> 'transactions', '[]'::jsonb)) AS r(
      id uuid,
      account_id uuid,
      transaction_type public.transaction_type,
      status public.transaction_status,
      amount_cents bigint,
      occurred_on date,
      description text,
      raw_description text,
      dedup_hash text,
      bucket_id uuid
    )
    ON CONFLICT (user_id, account_id, dedup_hash)
      WHERE dedup_hash IS NOT NULL AND status <> 'void'
      DO NOTHING
    RETURNING id
  )
  SELECT count(*) INTO v_inserted FROM inserted;

  -- Link each pair whose two sides were both inserted by this batch.
  UPDATE public.transactions AS t
  SET transfer_pair_id = pair.pair_id
  FROM jsonb_to_recordset(COALESCE(p_batch -> 'transactions', '[]'::jsonb))
    AS pair(id uuid, pair_id uuid)
  WHERE t.id = pair.id
    AND t.import_id = v_import
    AND pair.pair_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.transactions AS other
      WHERE other.id = pair.pair_id AND other.import_id = v_import
    );

  -- Corrections the user asked to remember (rules.md US-032).
  WITH saved AS (
    INSERT INTO public.categorization_rules (
      user_id, match_type, match_pattern, priority, bucket_id, is_active
    )
    SELECT v_user, 'contains', rule.match_pattern, 100, rule.bucket_id, true
    FROM jsonb_to_recordset(COALESCE(p_batch -> 'rules', '[]'::jsonb))
      AS rule(match_pattern text, bucket_id uuid)
    WHERE rule.match_pattern IS NOT NULL AND rule.bucket_id IS NOT NULL
    RETURNING id
  )
  SELECT count(*) INTO v_rules FROM saved;

  UPDATE public.imported_files
  SET row_count = v_inserted
  WHERE id = v_import;

  INSERT INTO public.audit_events (user_id, event_type, entity_type, entity_id, metadata)
  VALUES (
    v_user,
    'import_committed',
    'imported_files',
    v_import,
    jsonb_build_object(
      'inserted', v_inserted,
      'skipped', v_total - v_inserted,
      'rules', v_rules
    )
  );

  RETURN jsonb_build_object(
    'import_id', v_import,
    'inserted', v_inserted,
    'skipped', v_total - v_inserted
  );
END;
$$;

-- The setup plan and the import in one transaction: either both are saved
-- or neither is, and the user is onboarded only if both succeed.
CREATE OR REPLACE FUNCTION public.complete_statement_onboarding(
  p_plan jsonb,
  p_batch jsonb,
  p_year integer,
  p_month integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_outcome text;
  v_import jsonb;
BEGIN
  v_outcome := public.save_setup_plan(p_plan, p_year, p_month);

  -- A repeat submission (double click, two tabs) writes nothing more.
  IF v_outcome = 'already_onboarded' THEN
    RETURN jsonb_build_object('status', 'already_onboarded');
  END IF;

  -- "Use for setup only" (D1): the plan without the transactions.
  IF p_batch IS NOT NULL AND p_batch <> 'null'::jsonb THEN
    v_import := public.commit_import_batch(p_batch);
  END IF;

  RETURN jsonb_build_object('status', 'saved', 'import', v_import);
END;
$$;

-- Deletes an import and, by cascade, its transactions (rules.md
-- Transactions #13). A transfer partner outside the import keeps its row and
-- loses its pair link. Returns how many transactions were removed.
CREATE OR REPLACE FUNCTION public.delete_import_batch(p_import_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_count integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'delete_import_batch requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  PERFORM 1 FROM public.imported_files WHERE id = p_import_id AND user_id = v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'import not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.transactions
  WHERE import_id = p_import_id AND user_id = v_user;

  DELETE FROM public.imported_files WHERE id = p_import_id AND user_id = v_user;

  INSERT INTO public.audit_events (user_id, event_type, entity_type, entity_id, metadata)
  VALUES (
    v_user,
    'import_deleted',
    'imported_files',
    p_import_id,
    jsonb_build_object('transactions', v_count)
  );

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.commit_import_batch(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.complete_statement_onboarding(jsonb, jsonb, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_import_batch(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_import_batch(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_statement_onboarding(jsonb, jsonb, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_import_batch(uuid) TO authenticated;
