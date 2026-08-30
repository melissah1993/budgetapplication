-- F12: a cleared debt and a not-yet-decided target are both legitimate.
-- The inherited savings_goals check rejected target_cents = 0.

ALTER TABLE public.goals
  DROP CONSTRAINT IF EXISTS savings_goals_target_cents_check;

ALTER TABLE public.goals
  DROP CONSTRAINT IF EXISTS goals_target_cents_check;

ALTER TABLE public.goals
  ADD CONSTRAINT goals_target_cents_check CHECK (target_cents >= 0);
