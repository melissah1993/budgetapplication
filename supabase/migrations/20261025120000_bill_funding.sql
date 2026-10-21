-- How each bill is funded from paychecks (Phase 3, US-072, US-073).
--
-- Funding is derived on read by src/domain/cash-flow/bill-funding.ts from
-- two settings on the bill; nothing per payday is stored, and
-- paycheck_allocations stays unwritten.
--
--   assignment_strategy  before_due: the last payday on or before it's due.
--                        split: the last two such paydays.
--   funding_schedule_id  the pay schedule it's paid from; null means any.
--
-- 'next_paycheck', the old default, meant the same as before_due.

UPDATE public.recurring_bills
SET assignment_strategy = 'before_due'
WHERE assignment_strategy NOT IN ('before_due', 'split');

ALTER TABLE public.recurring_bills
  ALTER COLUMN assignment_strategy SET DEFAULT 'before_due',
  ADD CONSTRAINT recurring_bills_assignment_strategy_check
    CHECK (assignment_strategy IN ('before_due', 'split')),
  ADD COLUMN funding_schedule_id uuid;

-- Tenant-scoped from the start (privacy-architecture.md G17).
ALTER TABLE public.recurring_bills
  ADD CONSTRAINT recurring_bills_funding_schedule_fkey
    FOREIGN KEY (user_id, funding_schedule_id)
    REFERENCES public.paycheck_schedules (user_id, id)
    ON DELETE SET NULL (funding_schedule_id);
