-- F18: goals.is_emergency duplicates goal_type = 'emergency_fund'.
--
-- Setup wrote both from the same wizard field. Once goals are editable,
-- changing the type would update one and not the other, and whichever a
-- reader picked could be stale. goal_type is the source of truth; this makes
-- is_emergency a value the database derives from it on every write, so the
-- two cannot disagree.
--
-- A trigger rather than a generated column: converting the column means
-- dropping and re-adding it, and application code that still writes
-- is_emergency (the version deployed before this migration) would then fail
-- on insert. With the trigger, a written value is simply overridden.
--
-- Nothing in the application reads is_emergency. It is deprecated: drop it in
-- a later migration once no deployed code references it.

-- Preserve intent for any legacy row flagged as an emergency fund without the
-- type (the same rule the Sprint 1 migration applied).
UPDATE public.goals
SET goal_type = 'emergency_fund'
WHERE is_emergency
  AND goal_type = 'custom';

CREATE OR REPLACE FUNCTION public.goals_derive_is_emergency()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.is_emergency := (NEW.goal_type = 'emergency_fund');
  RETURN NEW;
END;
$$;

CREATE TRIGGER goals_derive_is_emergency
  BEFORE INSERT OR UPDATE ON public.goals
  FOR EACH ROW EXECUTE FUNCTION public.goals_derive_is_emergency();

-- Bring existing rows in line. goal_type wins where the two disagreed.
UPDATE public.goals
SET is_emergency = (goal_type = 'emergency_fund')
WHERE is_emergency IS DISTINCT FROM (goal_type = 'emergency_fund');
