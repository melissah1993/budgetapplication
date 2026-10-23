-- Phase 5: a debt the app can write, with APR history (rules.md Debt #3, #9).
-- The current rate stays on debts.apr_basis_points so existing reads keep
-- working. Every rate, including the first, is also a history row.
--
-- debts.account_id becomes a composite key now that the app writes debts
-- (privacy-architecture.md G17). A debt cannot point at another user's account.

ALTER TABLE public.debts
  ADD CONSTRAINT debts_user_id_id_key UNIQUE (user_id, id);

ALTER TABLE public.debts
  DROP CONSTRAINT debts_account_id_fkey;

ALTER TABLE public.debts
  ADD CONSTRAINT debts_account_fkey
    FOREIGN KEY (user_id, account_id)
    REFERENCES public.financial_accounts (user_id, id)
    ON DELETE SET NULL (account_id);

ALTER TABLE public.debts
  ADD COLUMN debt_type text NOT NULL DEFAULT 'other'
    CONSTRAINT debts_debt_type_check
    CHECK (
      debt_type IN (
        'revolving',
        'deferred_interest',
        'installment',
        'tax',
        'auto',
        'student',
        'mortgage',
        'pace',
        'other'
      )
    ),
  ADD COLUMN paid_on date,
  ADD CONSTRAINT debts_paid_only_at_zero
    CHECK (paid_on IS NULL OR balance_cents = 0) NOT VALID,
  ADD CONSTRAINT debts_name_length
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 80) NOT VALID;

CREATE TABLE public.debt_rate_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  debt_id UUID NOT NULL,
  effective_on DATE NOT NULL,
  apr_basis_points INTEGER NOT NULL
    CHECK (apr_basis_points >= 0 AND apr_basis_points <= 100000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (debt_id, effective_on),
  CONSTRAINT debt_rate_history_debt_fkey
    FOREIGN KEY (user_id, debt_id)
    REFERENCES public.debts (user_id, id)
    ON DELETE CASCADE
);

CREATE INDEX debt_rate_history_debt_id_effective_on_idx
  ON public.debt_rate_history (debt_id, effective_on DESC);

CREATE TRIGGER debt_rate_history_updated_at
  BEFORE UPDATE ON public.debt_rate_history
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.debt_rate_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY debt_rate_history_select ON public.debt_rate_history
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY debt_rate_history_insert ON public.debt_rate_history
  FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY debt_rate_history_update ON public.debt_rate_history
  FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY debt_rate_history_delete ON public.debt_rate_history
  FOR DELETE USING (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.debt_rate_history TO authenticated;
GRANT ALL ON TABLE public.debt_rate_history TO service_role;

-- Rows that already exist keep the rate they were saved with.
INSERT INTO public.debt_rate_history (user_id, debt_id, effective_on, apr_basis_points)
SELECT user_id, id, created_at::date, apr_basis_points
FROM public.debts;
