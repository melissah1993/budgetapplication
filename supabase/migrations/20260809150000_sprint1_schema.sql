-- Sprint 1 schema: budget buckets, merchants, enriched transactions/paychecks/goals,
-- snapshots, audit events, cash buffer. Migrates legacy categories/monthly budgets.

-- ---------------------------------------------------------------------------
-- New enums
-- ---------------------------------------------------------------------------
CREATE TYPE public.bucket_type AS ENUM (
  'essential',
  'discretionary',
  'debt',
  'savings',
  'goal'
);

CREATE TYPE public.budget_period_type AS ENUM (
  'monthly',
  'paycheck'
);

CREATE TYPE public.cap_type AS ENUM (
  'none',
  'soft',
  'hard'
);

CREATE TYPE public.rollover_policy AS ENUM (
  'expire',
  'roll',
  'to_debt',
  'to_savings'
);

CREATE TYPE public.paycheck_cadence AS ENUM (
  'biweekly',
  'semimonthly',
  'monthly',
  'irregular',
  'manual'
);

CREATE TYPE public.allocation_type AS ENUM (
  'bill',
  'minimum_debt',
  'extra_debt',
  'savings',
  'goal',
  'spending',
  'buffer'
);

CREATE TYPE public.allocation_status AS ENUM (
  'planned',
  'reserved',
  'transferred',
  'paid',
  'reconciled'
);

CREATE TYPE public.paycheck_status AS ENUM (
  'expected',
  'received',
  'skipped'
);

CREATE TYPE public.transaction_status AS ENUM (
  'pending',
  'settled',
  'void',
  'pending_categorization'
);

CREATE TYPE public.goal_status AS ENUM (
  'active',
  'paused',
  'completed',
  'cancelled'
);

CREATE TYPE public.goal_type AS ENUM (
  'emergency_fund',
  'debt_payoff',
  'promo_payoff',
  'sinking_fund',
  'future_purchase',
  'retirement',
  'investment',
  'travel',
  'home_maintenance',
  'custom'
);

CREATE TYPE public.categorization_match_type AS ENUM (
  'contains',
  'regex',
  'exact'
);

-- Expand account_type via recreate (ADD VALUE cannot be used in same txn as new values)
CREATE TYPE public.account_type_new AS ENUM (
  'checking',
  'savings',
  'hysa',
  'credit_card',
  'loan',
  'mortgage',
  'investment',
  'retirement',
  'cash',
  'other'
);

ALTER TABLE public.financial_accounts
  ALTER COLUMN account_type TYPE public.account_type_new
  USING account_type::text::public.account_type_new;

DROP TYPE public.account_type;
ALTER TYPE public.account_type_new RENAME TO account_type;

-- Recreate transaction_type with Sprint 1 values (maps legacy expense/cc purchase → purchase)
CREATE TYPE public.transaction_type_new AS ENUM (
  'purchase',
  'income',
  'transfer_in',
  'transfer_out',
  'credit_card_payment',
  'debt_payment',
  'refund',
  'fee',
  'interest',
  'reimbursement',
  'cash_withdrawal',
  'other'
);

ALTER TABLE public.transactions
  ALTER COLUMN transaction_type TYPE public.transaction_type_new
  USING (
    CASE transaction_type::text
      WHEN 'expense' THEN 'purchase'
      WHEN 'credit_card_purchase' THEN 'purchase'
      ELSE transaction_type::text
    END
  )::public.transaction_type_new;

DROP TYPE public.transaction_type;
ALTER TYPE public.transaction_type_new RENAME TO transaction_type;

-- ---------------------------------------------------------------------------
-- Profiles: required cash buffer
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS required_cash_buffer_cents BIGINT NOT NULL DEFAULT 0
    CHECK (required_cash_buffer_cents >= 0);

-- ---------------------------------------------------------------------------
-- Budget buckets (purpose), periods, targets
-- ---------------------------------------------------------------------------
CREATE TABLE public.budget_buckets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  parent_id UUID REFERENCES public.budget_buckets (id) ON DELETE SET NULL,
  bucket_type public.bucket_type NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  include_in_reports BOOLEAN NOT NULL DEFAULT true,
  funded_goal_id UUID,
  is_system BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

CREATE INDEX budget_buckets_user_id_idx ON public.budget_buckets (user_id);

CREATE TRIGGER budget_buckets_updated_at
  BEFORE UPDATE ON public.budget_buckets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.budget_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  period_type public.budget_period_type NOT NULL DEFAULT 'monthly',
  year INTEGER NOT NULL CHECK (year >= 2000),
  month INTEGER CHECK (month BETWEEN 1 AND 12),
  paycheck_id UUID REFERENCES public.paychecks (id) ON DELETE SET NULL,
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (starts_on <= ends_on),
  CHECK (
    (period_type = 'monthly' AND month IS NOT NULL AND paycheck_id IS NULL)
    OR (period_type = 'paycheck' AND paycheck_id IS NOT NULL)
  )
);

CREATE INDEX budget_periods_user_id_idx ON public.budget_periods (user_id);
CREATE INDEX budget_periods_user_starts_on_idx ON public.budget_periods (user_id, starts_on);

CREATE TRIGGER budget_periods_updated_at
  BEFORE UPDATE ON public.budget_periods
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.budget_bucket_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  period_id UUID NOT NULL REFERENCES public.budget_periods (id) ON DELETE CASCADE,
  bucket_id UUID NOT NULL REFERENCES public.budget_buckets (id) ON DELETE CASCADE,
  planned_cents BIGINT NOT NULL DEFAULT 0 CHECK (planned_cents >= 0),
  paycheck_target_cents BIGINT CHECK (paycheck_target_cents IS NULL OR paycheck_target_cents >= 0),
  cap_type public.cap_type NOT NULL DEFAULT 'none',
  rollover_policy public.rollover_policy NOT NULL DEFAULT 'expire',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (period_id, bucket_id)
);

CREATE INDEX budget_bucket_targets_period_id_idx ON public.budget_bucket_targets (period_id);
CREATE INDEX budget_bucket_targets_user_id_idx ON public.budget_bucket_targets (user_id);

CREATE TRIGGER budget_bucket_targets_updated_at
  BEFORE UPDATE ON public.budget_bucket_targets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Migrate legacy categories → buckets (best-effort type mapping)
INSERT INTO public.budget_buckets (id, user_id, name, bucket_type, is_system, created_at, updated_at)
SELECT
  id,
  user_id,
  name,
  CASE name
    WHEN 'Housing' THEN 'essential'::public.bucket_type
    WHEN 'Utilities' THEN 'essential'::public.bucket_type
    WHEN 'Transportation' THEN 'essential'::public.bucket_type
    WHEN 'Groceries' THEN 'essential'::public.bucket_type
    WHEN 'Healthcare' THEN 'essential'::public.bucket_type
    WHEN 'Dining' THEN 'discretionary'::public.bucket_type
    WHEN 'Entertainment' THEN 'discretionary'::public.bucket_type
    WHEN 'Credit Card Payment' THEN 'debt'::public.bucket_type
    WHEN 'Transfer' THEN 'savings'::public.bucket_type
    WHEN 'Income' THEN 'savings'::public.bucket_type
    ELSE 'discretionary'::public.bucket_type
  END,
  is_system,
  created_at,
  updated_at
FROM public.transaction_categories
ON CONFLICT (user_id, name) DO NOTHING;

-- Migrate monthly_budgets → budget_periods
INSERT INTO public.budget_periods (id, user_id, period_type, year, month, starts_on, ends_on, created_at, updated_at)
SELECT
  id,
  user_id,
  'monthly'::public.budget_period_type,
  year,
  month,
  make_date(year, month, 1),
  (make_date(year, month, 1) + INTERVAL '1 month' - INTERVAL '1 day')::date,
  created_at,
  updated_at
FROM public.monthly_budgets
ON CONFLICT DO NOTHING;

INSERT INTO public.budget_bucket_targets (
  id, user_id, period_id, bucket_id, planned_cents, created_at, updated_at
)
SELECT
  bc.id,
  bc.user_id,
  bc.budget_id,
  bc.category_id,
  bc.allocated_cents,
  bc.created_at,
  bc.updated_at
FROM public.budget_categories bc
INNER JOIN public.budget_buckets bb ON bb.id = bc.category_id
ON CONFLICT (period_id, bucket_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Merchants + aliases + categorization_rules
-- ---------------------------------------------------------------------------
CREATE TABLE public.merchants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

CREATE INDEX merchants_user_id_idx ON public.merchants (user_id);

CREATE TRIGGER merchants_updated_at
  BEFORE UPDATE ON public.merchants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.merchant_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  merchant_id UUID NOT NULL REFERENCES public.merchants (id) ON DELETE CASCADE,
  alias_pattern TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, alias_pattern)
);

CREATE INDEX merchant_aliases_user_id_idx ON public.merchant_aliases (user_id);
CREATE INDEX merchant_aliases_merchant_id_idx ON public.merchant_aliases (merchant_id);

CREATE TABLE public.categorization_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  match_type public.categorization_match_type NOT NULL DEFAULT 'contains',
  match_pattern TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 0,
  transaction_type public.transaction_type,
  bucket_id UUID REFERENCES public.budget_buckets (id) ON DELETE SET NULL,
  merchant_id UUID REFERENCES public.merchants (id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX categorization_rules_user_id_idx ON public.categorization_rules (user_id);
CREATE INDEX categorization_rules_user_priority_idx
  ON public.categorization_rules (user_id, priority DESC);

CREATE TRIGGER categorization_rules_updated_at
  BEFORE UPDATE ON public.categorization_rules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Copy legacy category_rules that still point at migrated bucket ids
INSERT INTO public.categorization_rules (
  id, user_id, match_type, match_pattern, priority, bucket_id, created_at, updated_at
)
SELECT
  id,
  user_id,
  'contains'::public.categorization_match_type,
  match_pattern,
  priority,
  category_id,
  created_at,
  updated_at
FROM public.category_rules
WHERE category_id IN (SELECT id FROM public.budget_buckets);

-- ---------------------------------------------------------------------------
-- Account balance snapshots
-- ---------------------------------------------------------------------------
CREATE TABLE public.account_balance_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.financial_accounts (id) ON DELETE CASCADE,
  balance_cents BIGINT NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  source TEXT NOT NULL DEFAULT 'manual',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX account_balance_snapshots_account_captured_idx
  ON public.account_balance_snapshots (account_id, captured_at DESC);
CREATE INDEX account_balance_snapshots_user_id_idx
  ON public.account_balance_snapshots (user_id);

-- ---------------------------------------------------------------------------
-- Transactions enrichments + remap legacy types
-- ---------------------------------------------------------------------------
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS bucket_id UUID REFERENCES public.budget_buckets (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS merchant_id UUID REFERENCES public.merchants (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS raw_description TEXT,
  ADD COLUMN IF NOT EXISTS status public.transaction_status NOT NULL DEFAULT 'settled',
  ADD COLUMN IF NOT EXISTS is_excluded_from_spending BOOLEAN NOT NULL DEFAULT false;

UPDATE public.transactions
SET raw_description = description
WHERE raw_description IS NULL AND description IS NOT NULL;

CREATE INDEX transactions_bucket_id_idx ON public.transactions (bucket_id);
CREATE INDEX transactions_merchant_id_idx ON public.transactions (merchant_id);
CREATE INDEX transactions_user_status_idx ON public.transactions (user_id, status);

-- Drop old FK from transactions.category_id if present; keep column nullable for transition
ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_category_id_fkey;

-- ---------------------------------------------------------------------------
-- Paycheck schedules / paychecks / allocations enrichments
-- ---------------------------------------------------------------------------
ALTER TABLE public.paycheck_schedules
  ADD COLUMN IF NOT EXISTS cadence public.paycheck_cadence NOT NULL DEFAULT 'biweekly';

ALTER TABLE public.paychecks
  ADD COLUMN IF NOT EXISTS expected_amount_cents BIGINT,
  ADD COLUMN IF NOT EXISTS actual_amount_cents BIGINT,
  ADD COLUMN IF NOT EXISTS status public.paycheck_status NOT NULL DEFAULT 'expected';

UPDATE public.paychecks
SET expected_amount_cents = amount_cents
WHERE expected_amount_cents IS NULL;

ALTER TABLE public.paychecks
  ALTER COLUMN expected_amount_cents SET DEFAULT 0;

ALTER TABLE public.paychecks
  ALTER COLUMN expected_amount_cents SET NOT NULL;

ALTER TABLE public.recurring_bills
  ADD COLUMN IF NOT EXISTS frequency TEXT NOT NULL DEFAULT 'monthly',
  ADD COLUMN IF NOT EXISTS payment_account_id UUID REFERENCES public.financial_accounts (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_essential BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS bucket_id UUID REFERENCES public.budget_buckets (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assignment_strategy TEXT NOT NULL DEFAULT 'next_paycheck',
  ADD COLUMN IF NOT EXISTS estimated_cents BIGINT;

UPDATE public.recurring_bills
SET estimated_cents = amount_cents
WHERE estimated_cents IS NULL;

ALTER TABLE public.paycheck_allocations
  ADD COLUMN IF NOT EXISTS allocation_type public.allocation_type NOT NULL DEFAULT 'bill',
  ADD COLUMN IF NOT EXISTS status public.allocation_status NOT NULL DEFAULT 'planned',
  ADD COLUMN IF NOT EXISTS bucket_id UUID REFERENCES public.budget_buckets (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS goal_id UUID,
  ADD COLUMN IF NOT EXISTS debt_id UUID REFERENCES public.debts (id) ON DELETE SET NULL;

ALTER TABLE public.paycheck_allocations
  ADD CONSTRAINT paycheck_allocations_single_target_check CHECK (
    (
      (recurring_bill_id IS NOT NULL)::int
      + (bucket_id IS NOT NULL)::int
      + (goal_id IS NOT NULL)::int
      + (debt_id IS NOT NULL)::int
    ) <= 1
  );

-- ---------------------------------------------------------------------------
-- Goals: rename savings_goals → goals and enrich
-- ---------------------------------------------------------------------------
ALTER TABLE public.savings_goals RENAME TO goals;

ALTER TABLE public.goals
  ADD COLUMN IF NOT EXISTS goal_type public.goal_type NOT NULL DEFAULT 'custom',
  ADD COLUMN IF NOT EXISTS priority INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS status public.goal_status NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS linked_account_id UUID REFERENCES public.financial_accounts (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS linked_debt_id UUID REFERENCES public.debts (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS funding_strategy TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS required_minimum_contribution_cents BIGINT
    CHECK (required_minimum_contribution_cents IS NULL OR required_minimum_contribution_cents >= 0);

UPDATE public.goals
SET goal_type = 'emergency_fund'
WHERE is_emergency = true AND goal_type = 'custom';

ALTER TABLE public.budget_buckets
  ADD CONSTRAINT budget_buckets_funded_goal_id_fkey
  FOREIGN KEY (funded_goal_id) REFERENCES public.goals (id) ON DELETE SET NULL;

ALTER TABLE public.paycheck_allocations
  ADD CONSTRAINT paycheck_allocations_goal_id_fkey
  FOREIGN KEY (goal_id) REFERENCES public.goals (id) ON DELETE SET NULL;

ALTER TABLE public.goal_contributions
  ADD COLUMN IF NOT EXISTS source_transaction_id UUID REFERENCES public.transactions (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_allocation_id UUID REFERENCES public.paycheck_allocations (id) ON DELETE SET NULL;

-- Rename FK column goal_id already points at goals via rename
ALTER INDEX IF EXISTS savings_goals_user_id_idx RENAME TO goals_user_id_idx;

-- ---------------------------------------------------------------------------
-- Reimbursements: partial receive support
-- ---------------------------------------------------------------------------
ALTER TABLE public.reimbursements
  ADD COLUMN IF NOT EXISTS original_transaction_id UUID REFERENCES public.transactions (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS expected_cents BIGINT,
  ADD COLUMN IF NOT EXISTS received_cents BIGINT NOT NULL DEFAULT 0 CHECK (received_cents >= 0);

UPDATE public.reimbursements
SET expected_cents = amount_cents
WHERE expected_cents IS NULL;

ALTER TABLE public.reimbursements
  ALTER COLUMN expected_cents SET NOT NULL;

-- ---------------------------------------------------------------------------
-- Audit events
-- ---------------------------------------------------------------------------
CREATE TABLE public.audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX audit_events_user_id_created_at_idx
  ON public.audit_events (user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- RLS for new tables
-- ---------------------------------------------------------------------------
ALTER TABLE public.budget_buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_bucket_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categorization_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_balance_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'budget_buckets',
    'budget_periods',
    'budget_bucket_targets',
    'merchants',
    'merchant_aliases',
    'categorization_rules',
    'account_balance_snapshots',
    'audit_events'
  ]
  LOOP
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT USING (user_id = auth.uid())',
      tbl || '_select', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (user_id = auth.uid())',
      tbl || '_insert', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE USING (user_id = auth.uid())',
      tbl || '_update', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE USING (user_id = auth.uid())',
      tbl || '_delete', tbl
    );
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- Signup trigger: seed budget buckets instead of transaction_categories
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data ->> 'display_name', 'User'));

  INSERT INTO public.budget_buckets (user_id, name, bucket_type, is_system) VALUES
    (NEW.id, 'Housing', 'essential', true),
    (NEW.id, 'Utilities', 'essential', true),
    (NEW.id, 'Transportation', 'essential', true),
    (NEW.id, 'Groceries', 'essential', true),
    (NEW.id, 'Dining / Coffee', 'discretionary', true),
    (NEW.id, 'Entertainment', 'discretionary', true),
    (NEW.id, 'Family / Gifts', 'discretionary', true),
    (NEW.id, 'Health / Fitness', 'essential', true),
    (NEW.id, 'Subscriptions', 'discretionary', true),
    (NEW.id, 'Minimum Debt Payments', 'debt', true),
    (NEW.id, 'Extra Debt Payoff', 'debt', true),
    (NEW.id, 'Savings', 'savings', true),
    (NEW.id, 'Sinking Funds', 'goal', true),
    (NEW.id, 'Miscellaneous', 'discretionary', true);

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
