-- Criteria 6.6 and 6.14. Deleting an account removes every user-owned row
-- and leaves one record that can outlive the user: a hash of the user id,
-- the time, and a reason code. The record has no foreign key to auth.users,
-- so the cascade that clears audit_events does not clear it (G7).
--
-- There is no bank_connections table yet. When one exists it has to reference
-- auth.users ON DELETE CASCADE; disconnecting a provider token is the Plaid
-- step, which is not built.
--
-- The function is security definer because the signed-in role cannot delete
-- auth.users. It deletes only auth.uid(), and only after the password matches.
-- The Data API can call it, and the password check is inside the function.

CREATE TABLE public.account_deletions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id_hash TEXT NOT NULL,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reason_code TEXT NOT NULL,
  CONSTRAINT account_deletions_reason_code_check
    CHECK (reason_code IN ('user_requested')),
  CONSTRAINT account_deletions_hash_length
    CHECK (char_length(user_id_hash) = 64)
);

ALTER TABLE public.account_deletions ENABLE ROW LEVEL SECURITY;

-- Grants and one policy per command satisfy the schema-hardening check.
-- Every policy is false, so the signed-in role still cannot read or write
-- the table through the Data API. The definer function below bypasses
-- row-level security as the table owner.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.account_deletions TO authenticated;
GRANT ALL ON TABLE public.account_deletions TO service_role;

CREATE POLICY account_deletions_select ON public.account_deletions
  FOR SELECT USING (false);
CREATE POLICY account_deletions_insert ON public.account_deletions
  FOR INSERT WITH CHECK (false);
CREATE POLICY account_deletions_update ON public.account_deletions
  FOR UPDATE USING (false);
CREATE POLICY account_deletions_delete ON public.account_deletions
  FOR DELETE USING (false);

CREATE FUNCTION public.delete_own_account(p_password text, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_hash text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'delete_own_account requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  IF p_reason IS DISTINCT FROM 'user_requested' THEN
    RAISE EXCEPTION 'unknown deletion reason' USING ERRCODE = '22023';
  END IF;

  SELECT encrypted_password INTO v_hash
  FROM auth.users
  WHERE id = v_user;

  IF v_hash IS NULL
    OR p_password IS NULL
    OR length(p_password) = 0
    OR v_hash <> crypt(p_password, v_hash)
  THEN
    RAISE EXCEPTION 'password does not match' USING ERRCODE = '28000';
  END IF;

  INSERT INTO public.account_deletions (user_id_hash, reason_code)
  VALUES (encode(extensions.digest(v_user::text, 'sha256'), 'hex'), p_reason);

  DELETE FROM auth.users WHERE id = v_user;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_own_account(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_own_account(text, text) TO authenticated;
