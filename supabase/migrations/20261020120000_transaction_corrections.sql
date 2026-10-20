-- Phase 2: correcting transactions (rules.md Transactions #11, #12;
-- beta-release-criteria.md 2.10; US-151).
--
-- 1. A guard (BEFORE UPDATE) keeps an imported row's bank facts as imported
--    and keeps a correction consistent with how money moved.
-- 2. An audit trigger (AFTER UPDATE) records every correction, by any path
--    (the RPC below or a direct update under RLS), with ids, type and
--    status names, and field names only — never amounts or descriptions.
-- 3. correct_transactions applies one change to one or more of the caller's
--    rows, and optionally remembers a merchant → bucket rule, in one
--    transaction. SECURITY INVOKER: RLS applies and the owner is auth.uid().

-- ---------------------------------------------------------------------------
-- 1. Guard
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_transaction_correction()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  -- Types fixed to one direction. The rest (card and loan payments,
  -- interest, other) depend on the account or are unknown.
  v_inflow constant text[] := ARRAY['income', 'transfer_in', 'refund', 'reimbursement'];
  v_outflow constant text[] := ARRAY['purchase', 'transfer_out', 'fee', 'cash_withdrawal'];
  -- Types whose rows can belong in a bucket.
  v_bucketed constant text[] := ARRAY['purchase', 'fee', 'interest', 'cash_withdrawal',
                                      'refund', 'reimbursement', 'debt_payment'];
  v_old text := OLD.transaction_type::text;
  v_new text := NEW.transaction_type::text;
BEGIN
  -- An imported row keeps what the bank said (rules.md Transactions #11).
  IF OLD.source <> 'manual' AND (
    NEW.raw_description IS DISTINCT FROM OLD.raw_description
    OR NEW.amount_cents IS DISTINCT FROM OLD.amount_cents
    OR NEW.occurred_at IS DISTINCT FROM OLD.occurred_at
    OR NEW.account_id IS DISTINCT FROM OLD.account_id
    OR NEW.dedup_hash IS DISTINCT FROM OLD.dedup_hash
    OR NEW.source IS DISTINCT FROM OLD.source
    OR NEW.import_id IS DISTINCT FROM OLD.import_id
  ) THEN
    RAISE EXCEPTION 'an imported transaction keeps its date, amount, account, and description'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_new <> v_old THEN
    -- A matched transfer or payment changes type only by unmatching it,
    -- which is not offered yet.
    IF OLD.transfer_pair_id IS NOT NULL THEN
      RAISE EXCEPTION 'a matched transfer cannot change type'
        USING ERRCODE = 'check_violation';
    END IF;
    -- Money that came in never becomes money that went out, or back.
    -- "other" is only ever written for money in.
    IF (v_old = ANY (v_inflow) OR v_old = 'other') AND v_new = ANY (v_outflow)
       OR v_old = ANY (v_outflow) AND v_new = ANY (v_inflow || ARRAY['other']) THEN
      RAISE EXCEPTION 'a correction cannot change which way money moved'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- Checked only when the bucket or the type changes, so an older row is
  -- never blocked from an unrelated correction (marking it reviewed).
  IF NEW.bucket_id IS NOT NULL
     AND (NEW.bucket_id IS DISTINCT FROM OLD.bucket_id OR v_new <> v_old)
     AND NOT (v_new = ANY (v_bucketed)) THEN
    RAISE EXCEPTION 'only spending, refunds, reimbursements, and loan payments belong in a bucket'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.bucket_id IS DISTINCT FROM OLD.bucket_id AND NEW.bucket_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.budget_buckets b
       WHERE b.id = NEW.bucket_id AND b.user_id = NEW.user_id AND b.archived_at IS NULL
     ) THEN
    RAISE EXCEPTION 'a transaction can only move into an active bucket'
      USING ERRCODE = 'check_violation';
  END IF;

  -- A correction settles a row, puts it back for review, or voids it
  -- (rules.md Transactions #9); "pending" only ever comes from the source.
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'pending' THEN
    RAISE EXCEPTION 'a correction cannot mark a transaction pending'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS transactions_guard_correction ON public.transactions;
CREATE TRIGGER transactions_guard_correction
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_transaction_correction();

-- ---------------------------------------------------------------------------
-- 2. Audit
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER so the audit row is written even when the caller could
-- not insert it themselves; it only ever writes the row's own owner.
CREATE OR REPLACE FUNCTION public.audit_transaction_correction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_changed text[] := ARRAY[]::text[];
  v_from jsonb := '{}'::jsonb;
  v_to jsonb := '{}'::jsonb;
BEGIN
  IF NEW.bucket_id IS DISTINCT FROM OLD.bucket_id THEN
    v_changed := array_append(v_changed, 'bucket_id');
    v_from := v_from || jsonb_build_object('bucket_id', OLD.bucket_id);
    v_to := v_to || jsonb_build_object('bucket_id', NEW.bucket_id);
  END IF;
  IF NEW.transaction_type IS DISTINCT FROM OLD.transaction_type THEN
    v_changed := array_append(v_changed, 'transaction_type');
    v_from := v_from || jsonb_build_object('transaction_type', OLD.transaction_type);
    v_to := v_to || jsonb_build_object('transaction_type', NEW.transaction_type);
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    v_changed := array_append(v_changed, 'status');
    v_from := v_from || jsonb_build_object('status', OLD.status);
    v_to := v_to || jsonb_build_object('status', NEW.status);
  END IF;
  IF NEW.is_excluded_from_spending IS DISTINCT FROM OLD.is_excluded_from_spending THEN
    v_changed := array_append(v_changed, 'is_excluded_from_spending');
    v_from := v_from || jsonb_build_object('is_excluded_from_spending', OLD.is_excluded_from_spending);
    v_to := v_to || jsonb_build_object('is_excluded_from_spending', NEW.is_excluded_from_spending);
  END IF;

  IF cardinality(v_changed) > 0 THEN
    INSERT INTO public.audit_events (user_id, event_type, entity_type, entity_id, metadata)
    VALUES (
      NEW.user_id,
      'transaction_corrected',
      'transaction',
      NEW.id,
      jsonb_build_object('changed', to_jsonb(v_changed), 'from', v_from, 'to', v_to)
    );
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS transactions_audit_correction ON public.transactions;
CREATE TRIGGER transactions_audit_correction
  AFTER UPDATE OF bucket_id, transaction_type, status, is_excluded_from_spending
  ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_transaction_correction();

REVOKE ALL ON FUNCTION public.audit_transaction_correction() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_transaction_correction() FROM PUBLIC, anon;

-- ---------------------------------------------------------------------------
-- 3. correct_transactions
-- ---------------------------------------------------------------------------
-- p_changes keys, each optional (an absent key leaves that field alone):
--   bucket_id (uuid or null), transaction_type, status, is_excluded_from_spending
-- p_rule, optional: { match_pattern, bucket_id } — remembered for imports.
-- Every id must be the caller's; otherwise nothing changes.
CREATE OR REPLACE FUNCTION public.correct_transactions(
  p_ids uuid[],
  p_changes jsonb,
  p_rule jsonb DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_count integer;
  v_pattern text;
  v_rule_bucket uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'correct_transactions requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;
  IF p_ids IS NULL OR cardinality(p_ids) = 0 OR cardinality(p_ids) > 500 THEN
    RAISE EXCEPTION 'between 1 and 500 transactions per correction'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.transactions AS t
  SET
    bucket_id = CASE WHEN p_changes ? 'bucket_id'
                     THEN (p_changes ->> 'bucket_id')::uuid ELSE t.bucket_id END,
    transaction_type = CASE WHEN p_changes ? 'transaction_type'
                     THEN (p_changes ->> 'transaction_type')::public.transaction_type
                     ELSE t.transaction_type END,
    status = CASE WHEN p_changes ? 'status'
                     THEN (p_changes ->> 'status')::public.transaction_status ELSE t.status END,
    is_excluded_from_spending = CASE WHEN p_changes ? 'is_excluded_from_spending'
                     THEN (p_changes ->> 'is_excluded_from_spending')::boolean
                     ELSE t.is_excluded_from_spending END
  WHERE t.id = ANY (p_ids) AND t.user_id = v_user;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> (SELECT count(DISTINCT x) FROM unnest(p_ids) AS x) THEN
    RAISE EXCEPTION 'transaction not found' USING ERRCODE = 'P0002';
  END IF;

  -- Remember the correction for future imports: one rule per pattern.
  IF p_rule IS NOT NULL THEN
    v_pattern := nullif(trim(p_rule ->> 'match_pattern'), '');
    v_rule_bucket := (p_rule ->> 'bucket_id')::uuid;
    IF v_pattern IS NULL OR v_rule_bucket IS NULL OR length(v_pattern) > 200 THEN
      RAISE EXCEPTION 'a remembered rule needs a pattern and a bucket'
        USING ERRCODE = '22023';
    END IF;
    UPDATE public.categorization_rules
    SET bucket_id = v_rule_bucket, is_active = true, priority = 100
    WHERE user_id = v_user AND match_type = 'contains' AND match_pattern = v_pattern;
    IF NOT FOUND THEN
      INSERT INTO public.categorization_rules (
        user_id, match_type, match_pattern, priority, bucket_id, is_active
      )
      VALUES (v_user, 'contains', v_pattern, 100, v_rule_bucket, true);
    END IF;
  END IF;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.correct_transactions(uuid[], jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.correct_transactions(uuid[], jsonb, jsonb) TO authenticated;
