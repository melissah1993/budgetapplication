-- Paychecks marked received or skipped (Phase 3, criterion 3.3).
--
-- Paydays are projected from paycheck_schedules on read. A paychecks row
-- exists only once the user records what happened to one: it arrived
-- (received_on, actual_amount_cents) or it didn't come (skipped). The row
-- is keyed by its schedule and the payday it was projected for.
--
-- This is the first migration that lets the app write paychecks, so its
-- schedule link becomes tenant-scoped here (privacy-architecture.md G17).
-- Checks are NOT VALID so rows from before anything wrote this table are
-- not rechecked.

ALTER TABLE public.paycheck_schedules
  ADD CONSTRAINT paycheck_schedules_user_id_id_key UNIQUE (user_id, id);

-- No cross-tenant reference is expected; remove any so the key can be added.
DELETE FROM public.paychecks AS p
WHERE NOT EXISTS (
  SELECT 1 FROM public.paycheck_schedules AS s
  WHERE s.id = p.schedule_id AND s.user_id = p.user_id
);

ALTER TABLE public.paychecks
  DROP CONSTRAINT paychecks_schedule_id_fkey;

ALTER TABLE public.paychecks
  ADD CONSTRAINT paychecks_schedule_fkey
    FOREIGN KEY (user_id, schedule_id)
    REFERENCES public.paycheck_schedules (user_id, id)
    ON DELETE CASCADE;

-- One record per projected payday.
ALTER TABLE public.paychecks
  ADD CONSTRAINT paychecks_schedule_payday_key UNIQUE (schedule_id, expected_on);

ALTER TABLE public.paychecks
  ADD CONSTRAINT paychecks_status_fits CHECK (
    CASE status
      WHEN 'received' THEN
        received_on IS NOT NULL
        AND actual_amount_cents IS NOT NULL
        AND actual_amount_cents > 0
      ELSE received_on IS NULL AND actual_amount_cents IS NULL
    END
  ) NOT VALID,
  ADD CONSTRAINT paychecks_expected_amount_nonnegative
    CHECK (expected_amount_cents >= 0) NOT VALID,
  -- Early deposits arrive a few days ahead; nothing arrives weeks early.
  ADD CONSTRAINT paychecks_received_near_payday
    CHECK (received_on IS NULL OR received_on >= expected_on - 7) NOT VALID;
