-- Recurring bills (Phase 3, criteria 3.4–3.8): fixed or variable amounts,
-- monthly, quarterly, or annual due dates, autopay as its own fact, and a
-- payment account that must be the user's own. Due dates are projected from
-- these columns by src/domain/cash-flow/bills.ts; nothing is generated here.
--
--   monthly    due_day_of_month; no due_month.
--   quarterly  due_day_of_month and any month it falls due; every 3 months.
--   annual     due_day_of_month and the month it falls due.
--   A day past a month's end (31 in April) is that month's last day.
--
-- amount_cents is what to plan for each time: the amount of a fixed bill,
-- or a variable bill's conservative estimate (rules.md Bills #5).
-- estimated_cents is legacy and no longer written.
--
-- The new checks are NOT VALID: they hold for every row written from now on
-- without failing on rows written before anything enforced them.

ALTER TABLE public.recurring_bills
  ADD COLUMN amount_kind text NOT NULL DEFAULT 'fixed'
    CONSTRAINT recurring_bills_amount_kind_check
    CHECK (amount_kind IN ('fixed', 'variable')),
  ADD COLUMN due_month smallint
    CONSTRAINT recurring_bills_due_month_range
    CHECK (due_month BETWEEN 1 AND 12),
  -- Autopay pays the bill; it does not mean the cash is set aside (Bills #6).
  ADD COLUMN is_autopay boolean NOT NULL DEFAULT false;

ALTER TABLE public.recurring_bills
  ADD CONSTRAINT recurring_bills_frequency_check
    CHECK (frequency IN ('monthly', 'quarterly', 'annual')) NOT VALID,
  ADD CONSTRAINT recurring_bills_due_fits_frequency CHECK (
    due_day_of_month IS NOT NULL
    AND CASE frequency
      WHEN 'monthly' THEN due_month IS NULL
      ELSE due_month IS NOT NULL
    END
  ) NOT VALID,
  ADD CONSTRAINT recurring_bills_name_length
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 80) NOT VALID;

-- F9: RLS checks the row written, not the account it points at. The
-- composite key makes a bill paid from another user's account
-- unrepresentable. Accounts are closed, never deleted; if one ever is, the
-- bill keeps its row and loses the link.
ALTER TABLE public.recurring_bills
  DROP CONSTRAINT recurring_bills_payment_account_id_fkey;

ALTER TABLE public.recurring_bills
  ADD CONSTRAINT recurring_bills_payment_account_fkey
    FOREIGN KEY (user_id, payment_account_id)
    REFERENCES public.financial_accounts (user_id, id)
    ON DELETE SET NULL (payment_account_id);

CREATE INDEX IF NOT EXISTS recurring_bills_user_active_idx
  ON public.recurring_bills (user_id, is_active);
