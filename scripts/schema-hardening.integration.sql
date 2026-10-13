-- Schema hardening acceptance (F9, F10, F12, F19).
-- Synthetic users only. Run as postgres against a migrated local database.

DELETE FROM auth.users
WHERE email LIKE 'schema.hardening.%@example.test';

-- ---------------------------------------------------------------------------
-- Helpers: insert a confirmed auth user so handle_new_user seeds a profile.
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE schema_hardening_users (
  label text PRIMARY KEY,
  id uuid NOT NULL
);

INSERT INTO auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
SELECT
  '00000000-0000-0000-0000-000000000000',
  gen_random_uuid(),
  'authenticated',
  'authenticated',
  label || '@example.test',
  crypt('not-a-real-password', gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
FROM (
  VALUES
    ('schema.hardening.a'),
    ('schema.hardening.b')
) AS labels(label)
RETURNING email, id;

INSERT INTO schema_hardening_users (label, id)
SELECT
  CASE
    WHEN email = 'schema.hardening.a@example.test' THEN 'a'
    ELSE 'b'
  END,
  id
FROM auth.users
WHERE email IN (
  'schema.hardening.a@example.test',
  'schema.hardening.b@example.test'
);

-- ---------------------------------------------------------------------------
-- F12: target_cents = 0 inserts.
-- ---------------------------------------------------------------------------
INSERT INTO public.goals (user_id, name, target_cents)
SELECT id, 'Zero target goal', 0
FROM schema_hardening_users
WHERE label = 'a';

-- ---------------------------------------------------------------------------
-- F18: is_emergency always follows goal_type, whatever a caller writes.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  owner_a uuid;
  goal_id uuid;
  flag boolean;
BEGIN
  SELECT id INTO owner_a FROM schema_hardening_users WHERE label = 'a';

  INSERT INTO public.goals (user_id, name, target_cents, goal_type, is_emergency)
  VALUES (owner_a, 'Derived flag goal', 1000, 'emergency_fund', false)
  RETURNING id, is_emergency INTO goal_id, flag;
  IF flag IS NOT TRUE THEN
    RAISE EXCEPTION 'an emergency_fund goal must have is_emergency = true';
  END IF;

  UPDATE public.goals SET goal_type = 'travel' WHERE id = goal_id
  RETURNING is_emergency INTO flag;
  IF flag IS NOT FALSE THEN
    RAISE EXCEPTION 'changing goal_type away from emergency_fund must clear is_emergency';
  END IF;

  UPDATE public.goals SET is_emergency = true WHERE id = goal_id
  RETURNING is_emergency INTO flag;
  IF flag IS NOT FALSE THEN
    RAISE EXCEPTION 'is_emergency must not be settable independently of goal_type';
  END IF;

  DELETE FROM public.goals WHERE id = goal_id;
END $$;

-- ---------------------------------------------------------------------------
-- F9: same-tenant funded_goal_id is accepted.
-- ---------------------------------------------------------------------------
INSERT INTO public.goals (user_id, name, target_cents)
SELECT id, 'Same tenant goal', 5000
FROM schema_hardening_users
WHERE label = 'a';

INSERT INTO public.budget_buckets (user_id, name, bucket_type, funded_goal_id)
SELECT u.id, 'Schema hardening savings', 'savings', g.id
FROM schema_hardening_users u
JOIN public.goals g
  ON g.user_id = u.id
 AND g.name = 'Same tenant goal'
WHERE u.label = 'a';

-- ---------------------------------------------------------------------------
-- F9: cross-tenant funded_goal_id is rejected by the composite FK.
-- ---------------------------------------------------------------------------
INSERT INTO public.goals (user_id, name, target_cents)
SELECT id, 'Other tenant goal', 1000
FROM schema_hardening_users
WHERE label = 'b';

DO $$
DECLARE
  owner_a uuid;
  goal_b uuid;
BEGIN
  SELECT id INTO owner_a FROM schema_hardening_users WHERE label = 'a';
  SELECT g.id INTO goal_b
  FROM public.goals g
  JOIN schema_hardening_users u ON u.id = g.user_id
  WHERE u.label = 'b' AND g.name = 'Other tenant goal';

  BEGIN
    INSERT INTO public.budget_buckets (user_id, name, bucket_type, funded_goal_id)
    VALUES (owner_a, 'Cross tenant link', 'savings', goal_b);
    RAISE EXCEPTION 'expected composite FK to reject cross-tenant funded_goal_id';
  EXCEPTION
    WHEN foreign_key_violation THEN
      NULL;
  END;
END $$;

-- ---------------------------------------------------------------------------
-- F10: a second monthly period for the same user/year/month is rejected.
-- Two paycheck periods in the same month remain allowed.
-- ---------------------------------------------------------------------------
INSERT INTO public.budget_periods (
  user_id, period_type, year, month, starts_on, ends_on
)
SELECT id, 'monthly', 2026, 8, DATE '2026-08-01', DATE '2026-08-31'
FROM schema_hardening_users
WHERE label = 'a';

DO $$
DECLARE
  owner_a uuid;
BEGIN
  SELECT id INTO owner_a FROM schema_hardening_users WHERE label = 'a';

  BEGIN
    INSERT INTO public.budget_periods (
      user_id, period_type, year, month, starts_on, ends_on
    )
    VALUES (owner_a, 'monthly', 2026, 8, DATE '2026-08-01', DATE '2026-08-31');
    RAISE EXCEPTION 'expected unique monthly period for the same user/year/month';
  EXCEPTION
    WHEN unique_violation THEN
      NULL;
  END;
END $$;

-- ---------------------------------------------------------------------------
-- F19: every RLS-enabled public table has all four policies.
-- goals policies use the goals_* names, not savings_goals_*.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  missing text;
  leftover text;
  renamed integer;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname)
  INTO missing
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND c.relrowsecurity
    AND (
      SELECT count(DISTINCT p.polcmd)
      FROM pg_policy p
      WHERE p.polrelid = c.oid
        AND p.polcmd IN ('r', 'a', 'w', 'd')
    ) < 4;

  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'tables missing all four RLS policies: %', missing;
  END IF;

  SELECT string_agg(polname, ', ' ORDER BY polname)
  INTO leftover
  FROM pg_policy
  WHERE polrelid = 'public.goals'::regclass
    AND polname LIKE 'savings_goals_%';

  IF leftover IS NOT NULL THEN
    RAISE EXCEPTION 'goals still has leftover savings_goals policy names: %', leftover;
  END IF;

  SELECT count(*)
  INTO renamed
  FROM pg_policy
  WHERE polrelid = 'public.goals'::regclass
    AND polname IN ('goals_select', 'goals_insert', 'goals_update', 'goals_delete');

  IF renamed <> 4 THEN
    RAISE EXCEPTION 'expected four goals_* policies, found %', renamed;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Table privileges: a signed-in user can reach every RLS-protected table, and
-- cannot reach any table that has no RLS to scope it. A migration that adds a
-- table without granting it (or grants one without RLS) fails here.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  ungranted text;
  unprotected text;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname)
  INTO ungranted
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND c.relrowsecurity
    AND NOT (
      has_table_privilege('authenticated', c.oid, 'SELECT')
      AND has_table_privilege('authenticated', c.oid, 'INSERT')
      AND has_table_privilege('authenticated', c.oid, 'UPDATE')
      AND has_table_privilege('authenticated', c.oid, 'DELETE')
    );

  IF ungranted IS NOT NULL THEN
    RAISE EXCEPTION 'RLS tables not granted to authenticated: %', ungranted;
  END IF;

  SELECT string_agg(c.relname, ', ' ORDER BY c.relname)
  INTO unprotected
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND NOT c.relrowsecurity
    AND (
      has_table_privilege('authenticated', c.oid, 'SELECT')
      OR has_table_privilege('authenticated', c.oid, 'INSERT')
      OR has_table_privilege('authenticated', c.oid, 'UPDATE')
      OR has_table_privilege('authenticated', c.oid, 'DELETE')
    );

  IF unprotected IS NOT NULL THEN
    RAISE EXCEPTION 'tables without RLS are reachable by authenticated: %', unprotected;
  END IF;
END $$;

DELETE FROM auth.users
WHERE email LIKE 'schema.hardening.%@example.test';
