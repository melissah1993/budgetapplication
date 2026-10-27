-- A password-reset link can be opened once. Supabase burns the email token
-- when the link is verified. This grant burns the chance to save a new
-- password: one open grant per user, consumed by a single successful check.
-- The table stores a hash of a cookie set when the link is opened, never the
-- link and never the password. The signed-in role cannot read or write the
-- row; only the definer functions below can. The row goes with the user.

CREATE TABLE public.password_reset_grants (
  user_id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  consumed_at TIMESTAMPTZ,
  CONSTRAINT password_reset_grants_hash_check
    CHECK (token_hash ~ '^[0-9a-f]{64}$')
);

ALTER TABLE public.password_reset_grants ENABLE ROW LEVEL SECURITY;

-- Grants and one policy per command satisfy the schema-hardening check.
-- Every policy is false, so the hash cannot be read or swapped through the
-- Data API.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.password_reset_grants TO authenticated;
GRANT ALL ON TABLE public.password_reset_grants TO service_role;

CREATE POLICY password_reset_grants_select ON public.password_reset_grants
  FOR SELECT USING (false);
CREATE POLICY password_reset_grants_insert ON public.password_reset_grants
  FOR INSERT WITH CHECK (false);
CREATE POLICY password_reset_grants_update ON public.password_reset_grants
  FOR UPDATE USING (false);
CREATE POLICY password_reset_grants_delete ON public.password_reset_grants
  FOR DELETE USING (false);

-- Opens a grant for the signed-in user. An open, unexpired grant is left
-- alone, so a second presentation of a link cannot replace the first one.
-- Returns whether this hash is the grant that can still be used.
CREATE FUNCTION public.begin_password_reset_grant(p_token_hash text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'begin_password_reset_grant requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid reset grant' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.password_reset_grants (user_id, token_hash)
  VALUES (v_user, p_token_hash)
  ON CONFLICT (user_id) DO UPDATE
    SET token_hash = EXCLUDED.token_hash,
        created_at = pg_catalog.now(),
        consumed_at = NULL
    WHERE public.password_reset_grants.consumed_at IS NOT NULL
       OR public.password_reset_grants.created_at
            <= pg_catalog.now() - interval '15 minutes';

  RETURN EXISTS (
    SELECT 1
    FROM public.password_reset_grants
    WHERE user_id = v_user
      AND token_hash = p_token_hash
      AND consumed_at IS NULL
      AND created_at > pg_catalog.now() - interval '15 minutes'
  );
END;
$$;

-- Marks the open grant used. A second call returns false.
CREATE FUNCTION public.consume_password_reset_grant(p_token_hash text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_hit integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'consume_password_reset_grant requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid reset grant' USING ERRCODE = '22023';
  END IF;

  UPDATE public.password_reset_grants
  SET consumed_at = pg_catalog.now()
  WHERE user_id = v_user
    AND token_hash = p_token_hash
    AND consumed_at IS NULL
    AND created_at > pg_catalog.now() - interval '15 minutes';

  GET DIAGNOSTICS v_hit = ROW_COUNT;
  RETURN v_hit = 1;
END;
$$;

-- Puts an unused grant back only after a failed password save, so a typo
-- can be corrected. The hash has to match the grant that was just consumed.
CREATE FUNCTION public.release_password_reset_grant(p_token_hash text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_hit integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'release_password_reset_grant requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid reset grant' USING ERRCODE = '22023';
  END IF;

  UPDATE public.password_reset_grants
  SET consumed_at = NULL
  WHERE user_id = v_user
    AND token_hash = p_token_hash
    AND consumed_at IS NOT NULL
    AND consumed_at > pg_catalog.now() - interval '2 minutes'
    AND created_at > pg_catalog.now() - interval '15 minutes';

  GET DIAGNOSTICS v_hit = ROW_COUNT;
  RETURN v_hit = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.begin_password_reset_grant(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.consume_password_reset_grant(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.release_password_reset_grant(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.begin_password_reset_grant(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.consume_password_reset_grant(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.release_password_reset_grant(text) TO authenticated;
