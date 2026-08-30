-- F10: one monthly period per user per calendar month.
-- Without this, two monthly rows for the same month make
-- getCurrentMonthlyPeriod's .maybeSingle() throw permanently.

CREATE UNIQUE INDEX budget_periods_user_month_key
  ON public.budget_periods (user_id, year, month)
  WHERE period_type = 'monthly';
