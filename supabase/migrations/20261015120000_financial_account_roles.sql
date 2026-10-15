-- Accounts (Phase 2): roles, privacy-minimal identifiers, balance history,
-- and closing instead of deleting.
--
-- Additive. Safe to Spend keeps reading is_emergency_savings exactly as
-- before; it is now derived from the account's role.

CREATE TYPE public.account_role AS ENUM (
  'spending',
  'bills',
  'reserve',
  'emergency',
  'external_bill_pay',
  'debt',
  'investment'
);

-- How a record arrived. Manual and imported records share one model
-- (docs/privacy-architecture.md §5); the source never changes a calculation.
CREATE TYPE public.record_source AS ENUM ('manual', 'csv', 'plaid');

ALTER TABLE public.financial_accounts
  ADD COLUMN role public.account_role,
  ADD COLUMN institution_name TEXT
    CHECK (institution_name IS NULL OR char_length(institution_name) BETWEEN 1 AND 120),
  ADD COLUMN source public.record_source NOT NULL DEFAULT 'manual',
  ADD COLUMN balance_as_of TIMESTAMPTZ,
  ADD COLUMN closed_at TIMESTAMPTZ;

-- ---------------------------------------------------------------------------
-- Roles. Which roles fit which type is enforced here as well as in the app.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.default_account_role(
  p_account_type public.account_type
)
RETURNS public.account_role
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_account_type IN ('credit_card', 'loan', 'mortgage') THEN 'debt'
    WHEN p_account_type IN ('investment', 'retirement') THEN 'investment'
    WHEN p_account_type IN ('savings', 'hysa') THEN 'reserve'
    ELSE 'spending'
  END::public.account_role;
$$;

CREATE OR REPLACE FUNCTION public.account_role_fits_type(
  p_role public.account_role,
  p_account_type public.account_type
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_account_type IN ('credit_card', 'loan', 'mortgage')
      THEN p_role = 'debt'
    WHEN p_account_type IN ('investment', 'retirement')
      THEN p_role = 'investment'
    WHEN p_account_type = 'other'
      THEN true
    ELSE p_role IN ('spending', 'bills', 'reserve', 'emergency', 'external_bill_pay')
  END;
$$;

-- Fills a missing role, refuses a role that does not fit the type, and keeps
-- is_emergency_savings in step with the role so the two cannot disagree.
CREATE OR REPLACE FUNCTION public.financial_accounts_apply_role()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS NULL THEN
    NEW.role := CASE
      WHEN NEW.is_emergency_savings THEN 'emergency'::public.account_role
      ELSE public.default_account_role(NEW.account_type)
    END;
  END IF;

  IF NOT public.account_role_fits_type(NEW.role, NEW.account_type) THEN
    RAISE EXCEPTION 'account role % does not fit account type %',
      NEW.role, NEW.account_type
      USING ERRCODE = 'check_violation';
  END IF;

  NEW.is_emergency_savings := (NEW.role = 'emergency');
  RETURN NEW;
END;
$$;

UPDATE public.financial_accounts
SET role = CASE
  WHEN is_emergency_savings AND account_type NOT IN
    ('credit_card', 'loan', 'mortgage', 'investment', 'retirement')
    THEN 'emergency'::public.account_role
  ELSE public.default_account_role(account_type)
END;

ALTER TABLE public.financial_accounts
  ALTER COLUMN role SET NOT NULL;

CREATE TRIGGER financial_accounts_apply_role
  BEFORE INSERT OR UPDATE ON public.financial_accounts
  FOR EACH ROW EXECUTE FUNCTION public.financial_accounts_apply_role();

-- ---------------------------------------------------------------------------
-- Identifiers: the last four digits at most (rules.md Security and privacy).
-- ---------------------------------------------------------------------------
UPDATE public.financial_accounts
SET masked_identifier = CASE
  WHEN length(regexp_replace(masked_identifier, '[^0-9]', '', 'g')) >= 4
    THEN right(regexp_replace(masked_identifier, '[^0-9]', '', 'g'), 4)
  ELSE NULL
END
WHERE masked_identifier IS NOT NULL;

ALTER TABLE public.financial_accounts
  ADD CONSTRAINT financial_accounts_masked_identifier_last_four
  CHECK (masked_identifier IS NULL OR masked_identifier ~ '^[0-9]{4}$');

-- ---------------------------------------------------------------------------
-- Closed accounts stay in history. A closed account is inactive and dated.
-- ---------------------------------------------------------------------------
UPDATE public.financial_accounts
SET closed_at = updated_at
WHERE NOT is_active AND closed_at IS NULL;

ALTER TABLE public.financial_accounts
  ADD CONSTRAINT financial_accounts_closed_matches_active
  CHECK ((closed_at IS NULL) = is_active);

-- ---------------------------------------------------------------------------
-- Writes. SECURITY INVOKER: RLS applies, and the owner is auth.uid().
-- ---------------------------------------------------------------------------

-- Creates an account (p_account_id omitted) or edits one. A balance, when
-- given, becomes the current balance, is dated now, and is kept as a
-- snapshot — so every balance the user has confirmed stays in history.
-- Omit the balance on an edit to leave it, and its date, unchanged.
CREATE OR REPLACE FUNCTION public.save_financial_account(
  p_name text,
  p_account_type public.account_type,
  p_role public.account_role,
  p_institution_name text DEFAULT NULL,
  p_masked_identifier text DEFAULT NULL,
  p_balance_cents bigint DEFAULT NULL,
  p_account_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_account_id uuid := p_account_id;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'save_financial_account requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  IF v_account_id IS NULL THEN
    INSERT INTO public.financial_accounts (
      user_id, name, account_type, role, institution_name,
      masked_identifier, current_balance_cents, balance_as_of, source
    )
    VALUES (
      v_user, p_name, p_account_type, p_role, p_institution_name,
      p_masked_identifier, COALESCE(p_balance_cents, 0),
      CASE WHEN p_balance_cents IS NULL THEN NULL ELSE now() END,
      'manual'
    )
    RETURNING id INTO v_account_id;

    INSERT INTO public.audit_events (user_id, event_type, entity_type, entity_id)
    VALUES (v_user, 'account_created', 'financial_account', v_account_id);
  ELSE
    -- Closed accounts are reopened before they are edited.
    UPDATE public.financial_accounts
    SET
      name = p_name,
      account_type = p_account_type,
      role = p_role,
      institution_name = p_institution_name,
      masked_identifier = p_masked_identifier
    WHERE id = v_account_id
      AND user_id = v_user
      AND closed_at IS NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'account not found'
        USING ERRCODE = 'no_data_found';
    END IF;

    INSERT INTO public.audit_events (user_id, event_type, entity_type, entity_id)
    VALUES (v_user, 'account_updated', 'financial_account', v_account_id);

    IF p_balance_cents IS NOT NULL THEN
      UPDATE public.financial_accounts
      SET current_balance_cents = p_balance_cents, balance_as_of = now()
      WHERE id = v_account_id;
    END IF;
  END IF;

  IF p_balance_cents IS NOT NULL THEN
    INSERT INTO public.account_balance_snapshots (
      user_id, account_id, balance_cents, source
    )
    VALUES (v_user, v_account_id, p_balance_cents, 'manual');

    -- Ids only: no amount in the audit trail.
    INSERT INTO public.audit_events (user_id, event_type, entity_type, entity_id)
    VALUES (v_user, 'account_balance_recorded', 'financial_account', v_account_id);
  END IF;

  RETURN v_account_id;
END;
$$;

-- Closes or reopens an account and records it. There is no delete:
-- transactions reference accounts, and closed accounts remain in history.
CREATE OR REPLACE FUNCTION public.set_financial_account_closed(
  p_account_id uuid,
  p_closed boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'set_financial_account_closed requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  UPDATE public.financial_accounts
  SET
    is_active = NOT p_closed,
    closed_at = CASE WHEN p_closed THEN now() ELSE NULL END
  WHERE id = p_account_id
    AND user_id = v_user
    AND (closed_at IS NULL) = p_closed;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'account not found'
      USING ERRCODE = 'no_data_found';
  END IF;

  INSERT INTO public.audit_events (user_id, event_type, entity_type, entity_id)
  VALUES (
    v_user,
    CASE WHEN p_closed THEN 'account_closed' ELSE 'account_reopened' END,
    'financial_account',
    p_account_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_financial_account(
  text, public.account_type, public.account_role, text, text, bigint, uuid
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_financial_account(
  text, public.account_type, public.account_role, text, text, bigint, uuid
) TO authenticated;

REVOKE ALL ON FUNCTION public.set_financial_account_closed(uuid, boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_financial_account_closed(uuid, boolean)
  TO authenticated;
