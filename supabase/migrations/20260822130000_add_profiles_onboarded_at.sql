-- profiles.onboarded_at
--
-- The onboarding flow has read and written this column since the setup wizard
-- landed (src/app/setup/page.tsx, src/server/actions/auth.ts,
-- src/server/actions/setup.ts), and it is present in the generated
-- src/types/database.ts — but no migration ever created it. It was added
-- directly to a database and the types were regenerated from there.
--
-- The result is that a fresh `supabase db reset` produces a schema the setup
-- flow cannot run against: saveSetupPlan fails its idempotency check with
-- "Could not verify your existing setup." before writing anything.
--
-- Nullable with no default, matching `onboarded_at: string | null` in the
-- generated types: NULL means onboarding has not been completed. IF NOT EXISTS
-- keeps this a no-op on any database where the column was already added by
-- hand.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS onboarded_at TIMESTAMPTZ;
