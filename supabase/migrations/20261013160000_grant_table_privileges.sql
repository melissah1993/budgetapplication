-- Table privileges for the API roles, stated in a migration.
--
-- No earlier migration grants table privileges. The hosted project works
-- because its roles were given blanket default privileges when it was
-- created; a database built from these migrations alone has none, so every
-- request as `authenticated` fails with "permission denied for table ...".
-- CI caught this the first time a test ran as that role.
--
-- Scope, least privilege first:
--   * authenticated: row DML on tables that have RLS enabled, and nothing
--     else. RLS then narrows every statement to the caller's own rows. A
--     table without RLS is deliberately left ungranted.
--   * service_role: all tables. It bypasses RLS and is server-only.
--   * anon: nothing. Signed-out visitors never read application tables.
--
-- On the hosted project these grants already exist, so this is a no-op there.
-- A later migration that creates a user-owned table must grant it the same
-- way; scripts/schema-hardening.integration.sql fails CI when one is missed.

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

DO $$
DECLARE
  v_table record;
BEGIN
  FOR v_table IN
    SELECT c.oid::regclass AS name, c.relrowsecurity AS has_rls
    FROM pg_class AS c
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
  LOOP
    EXECUTE format('GRANT ALL ON TABLE %s TO service_role', v_table.name);

    IF v_table.has_rls THEN
      EXECUTE format(
        'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %s TO authenticated',
        v_table.name
      );
    END IF;
  END LOOP;
END $$;
