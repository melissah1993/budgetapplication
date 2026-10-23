-- Phase 5: the app records a promotional balance on a debt.
-- debt_promotions.debt_id becomes a composite key now that the app writes
-- the table (privacy-architecture.md G17). A promotion cannot point at
-- another user's debt. The debt is required, so deleting the debt removes
-- its promotions.
--
-- Original amount, start date, estimated retroactive interest, and payment
-- allocation rules are not stored yet (rules.md Promotional financing #1).

ALTER TABLE public.debt_promotions
  DROP CONSTRAINT debt_promotions_debt_id_fkey;

ALTER TABLE public.debt_promotions
  ADD CONSTRAINT debt_promotions_debt_fkey
    FOREIGN KEY (user_id, debt_id)
    REFERENCES public.debts (user_id, id)
    ON DELETE CASCADE;
