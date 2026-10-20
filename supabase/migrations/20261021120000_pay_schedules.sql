-- Pay schedules (Phase 3, US-070): the days a schedule pays on, and what
-- happens when a payday lands on a weekend. Paydays are projected from the
-- schedule by src/domain/paychecks/schedule.ts; no paycheck rows are
-- generated here.
--
--   biweekly     anchor_date is a payday; every 14 days from it.
--   semimonthly  pay_day (1–28) and a later second_pay_day each month.
--   monthly      pay_day each month.
--   A day past a month's end (31 in April) is that month's last day.
--   irregular / manual: no projected dates; not offered by the app yet.
--
-- Existing rows are biweekly with no days set, which satisfies every check.

ALTER TABLE public.paycheck_schedules
  ADD COLUMN pay_day smallint
    CONSTRAINT paycheck_schedules_pay_day_range
    CHECK (pay_day BETWEEN 1 AND 31),
  ADD COLUMN second_pay_day smallint
    CONSTRAINT paycheck_schedules_second_pay_day_range
    CHECK (second_pay_day BETWEEN 1 AND 31),
  -- 'none' keeps any existing row's dates exactly as they were; the app
  -- always sets the rule explicitly.
  ADD COLUMN weekend_rule text NOT NULL DEFAULT 'none'
    CONSTRAINT paycheck_schedules_weekend_rule_check
    CHECK (weekend_rule IN ('previous_business_day', 'next_business_day', 'none'));

ALTER TABLE public.paycheck_schedules
  ADD CONSTRAINT paycheck_schedules_days_fit_cadence CHECK (
    CASE cadence
      WHEN 'biweekly' THEN pay_day IS NULL AND second_pay_day IS NULL
      WHEN 'semimonthly' THEN
        pay_day IS NOT NULL AND pay_day <= 28
        AND second_pay_day IS NOT NULL AND second_pay_day > pay_day
      WHEN 'monthly' THEN pay_day IS NOT NULL AND second_pay_day IS NULL
      ELSE true
    END
  ),
  ADD CONSTRAINT paycheck_schedules_name_length
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 80);

-- The schedules page lists a user's schedules, active first.
CREATE INDEX IF NOT EXISTS paycheck_schedules_user_active_idx
  ON public.paycheck_schedules (user_id, is_active);
