-- G18. A signed-in user may make 60 changes and send 10 error reports a
-- minute. The count is in Postgres, so every server instance and region
-- shares it; a count kept in middleware memory was per edge instance and
-- reset whenever the instance did.
--
-- Only the definer function below reads or writes the table. The rows go
-- with the user.

CREATE TABLE public.rate_limit_windows (
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  request_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, kind),
  CONSTRAINT rate_limit_windows_kind_check
    CHECK (kind IN ('write', 'error_report')),
  CONSTRAINT rate_limit_windows_count_check CHECK (request_count >= 0)
);

ALTER TABLE public.rate_limit_windows ENABLE ROW LEVEL SECURITY;

-- Grants and one policy per command satisfy the schema-hardening check.
-- Every policy is false, so the signed-in role cannot read or reset its
-- own count through the Data API.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rate_limit_windows TO authenticated;
GRANT ALL ON TABLE public.rate_limit_windows TO service_role;

CREATE POLICY rate_limit_windows_select ON public.rate_limit_windows
  FOR SELECT USING (false);
CREATE POLICY rate_limit_windows_insert ON public.rate_limit_windows
  FOR INSERT WITH CHECK (false);
CREATE POLICY rate_limit_windows_update ON public.rate_limit_windows
  FOR UPDATE USING (false);
CREATE POLICY rate_limit_windows_delete ON public.rate_limit_windows
  FOR DELETE USING (false);

-- Counts one request for the signed-in user and returns whether it is
-- within the limit. A fixed one-minute window starts at the first request
-- after the last window ended. The count stops one past the limit, so a
-- refused request is still counted but the column cannot grow without
-- bound. search_path is empty and every name is qualified.
CREATE FUNCTION public.consume_rate_limit(p_kind text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_limit integer;
  v_count integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'consume_rate_limit requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  v_limit := CASE p_kind
    WHEN 'write' THEN 60
    WHEN 'error_report' THEN 10
  END;
  IF v_limit IS NULL THEN
    RAISE EXCEPTION 'unknown rate limit' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.rate_limit_windows AS w
    (user_id, kind, window_started_at, request_count)
  VALUES (v_user, p_kind, pg_catalog.now(), 1)
  ON CONFLICT (user_id, kind) DO UPDATE SET
    request_count = CASE
      WHEN w.window_started_at > pg_catalog.now() - interval '1 minute'
        THEN LEAST(w.request_count + 1, v_limit + 1)
      ELSE 1
    END,
    window_started_at = CASE
      WHEN w.window_started_at > pg_catalog.now() - interval '1 minute'
        THEN w.window_started_at
      ELSE pg_catalog.now()
    END
  RETURNING request_count INTO v_count;

  RETURN v_count <= v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_rate_limit(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text) TO authenticated;
