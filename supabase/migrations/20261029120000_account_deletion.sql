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
-- The Data API can call it, so the password check and the attempt limit are
-- inside the function.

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

-- Failed password attempts, so the function cannot be used to guess a
-- password from a stolen session. Five failures in 15 minutes lock deletion
-- for the rest of that window. Only the definer function reads or writes it;
-- the policies are false like the ones above. The row goes with the user.
CREATE TABLE public.account_deletion_attempts (
  user_id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  failed_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.account_deletion_attempts ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.account_deletion_attempts TO authenticated;
GRANT ALL ON TABLE public.account_deletion_attempts TO service_role;

CREATE POLICY account_deletion_attempts_select ON public.account_deletion_attempts
  FOR SELECT USING (false);
CREATE POLICY account_deletion_attempts_insert ON public.account_deletion_attempts
  FOR INSERT WITH CHECK (false);
CREATE POLICY account_deletion_attempts_update ON public.account_deletion_attempts
  FOR UPDATE USING (false);
CREATE POLICY account_deletion_attempts_delete ON public.account_deletion_attempts
  FOR DELETE USING (false);

-- Returns 'deleted', 'password_mismatch', or 'too_many_attempts'. A wrong
-- password returns instead of raising, so the failed attempt it records is
-- not rolled back. search_path is empty and every name is qualified, so no
-- object a user can create is ever resolved here.
CREATE FUNCTION public.delete_own_account(p_password text, p_reason text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_hash text;
  v_failed integer;
  v_started timestamptz;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'delete_own_account requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  IF p_reason IS DISTINCT FROM 'user_requested' THEN
    RAISE EXCEPTION 'unknown deletion reason' USING ERRCODE = '22023';
  END IF;

  SELECT failed_count, window_started_at
  INTO v_failed, v_started
  FROM public.account_deletion_attempts
  WHERE user_id = v_user
  FOR UPDATE;

  IF FOUND
    AND v_started > pg_catalog.now() - interval '15 minutes'
    AND v_failed >= 5
  THEN
    RETURN 'too_many_attempts';
  END IF;

  SELECT encrypted_password INTO v_hash
  FROM auth.users
  WHERE id = v_user;

  IF v_hash IS NULL
    OR p_password IS NULL
    OR pg_catalog.length(p_password) = 0
    OR v_hash <> extensions.crypt(p_password, v_hash)
  THEN
    INSERT INTO public.account_deletion_attempts AS a
      (user_id, failed_count, window_started_at)
    VALUES (v_user, 1, pg_catalog.now())
    ON CONFLICT (user_id) DO UPDATE SET
      failed_count = CASE
        WHEN a.window_started_at > pg_catalog.now() - interval '15 minutes'
          THEN a.failed_count + 1
        ELSE 1
      END,
      window_started_at = CASE
        WHEN a.window_started_at > pg_catalog.now() - interval '15 minutes'
          THEN a.window_started_at
        ELSE pg_catalog.now()
      END;
    RETURN 'password_mismatch';
  END IF;

  INSERT INTO public.account_deletions (user_id_hash, reason_code)
  VALUES (
    pg_catalog.encode(extensions.digest(v_user::text, 'sha256'), 'hex'),
    p_reason
  );

  DELETE FROM auth.users WHERE id = v_user;
  RETURN 'deleted';
END;
$$;

REVOKE ALL ON FUNCTION public.delete_own_account(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_own_account(text, text) TO authenticated;
