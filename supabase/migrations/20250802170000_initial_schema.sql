-- Mission Control initial schema
-- Money stored as integer cents; APR as basis points

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Enums
CREATE TYPE public.account_type AS ENUM (
  'checking',
  'savings',
  'credit_card',
  'cash',
  'other'
);

CREATE TYPE public.transaction_type AS ENUM (
  'income',
  'expense',
  'transfer_out',
  'transfer_in',
  'credit_card_purchase',
  'credit_card_payment',
  'reimbursement'
);

CREATE TYPE public.reimbursement_status AS ENUM (
  'pending',
  'received',
  'cancelled'
);

CREATE TYPE public.import_file_status AS ENUM (
  'uploaded',
  'processing',
  'preview',
  'committed',
  'failed'
);

CREATE TYPE public.import_row_status AS ENUM (
  'pending',
  'duplicate',
  'committed',
  'rejected',
  'skipped'
);

CREATE TYPE public.debt_payment_type AS ENUM (
  'minimum',
  'extra'
);

-- Utility: updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- profiles
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  display_name TEXT,
  timezone TEXT NOT NULL DEFAULT 'America/New_York',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- financial_accounts
CREATE TABLE public.financial_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  account_type public.account_type NOT NULL,
  masked_identifier TEXT,
  current_balance_cents BIGINT NOT NULL DEFAULT 0,
  is_emergency_savings BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX financial_accounts_user_id_idx ON public.financial_accounts (user_id);

CREATE TRIGGER financial_accounts_updated_at
  BEFORE UPDATE ON public.financial_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- transaction_categories
CREATE TABLE public.transaction_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  parent_id UUID REFERENCES public.transaction_categories (id) ON DELETE SET NULL,
  is_system BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

CREATE INDEX transaction_categories_user_id_idx ON public.transaction_categories (user_id);

CREATE TRIGGER transaction_categories_updated_at
  BEFORE UPDATE ON public.transaction_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- category_rules
CREATE TABLE public.category_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.transaction_categories (id) ON DELETE CASCADE,
  match_pattern TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX category_rules_user_id_idx ON public.category_rules (user_id);

CREATE TRIGGER category_rules_updated_at
  BEFORE UPDATE ON public.category_rules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- transactions
CREATE TABLE public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.financial_accounts (id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.transaction_categories (id) ON DELETE SET NULL,
  transaction_type public.transaction_type NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
  occurred_at TIMESTAMPTZ NOT NULL,
  description TEXT,
  transfer_pair_id UUID REFERENCES public.transactions (id) ON DELETE SET NULL,
  import_row_id UUID,
  dedup_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX transactions_user_id_occurred_at_idx
  ON public.transactions (user_id, occurred_at DESC);
CREATE INDEX transactions_account_id_occurred_at_idx
  ON public.transactions (account_id, occurred_at DESC);
CREATE INDEX transactions_user_id_dedup_hash_idx
  ON public.transactions (user_id, dedup_hash)
  WHERE dedup_hash IS NOT NULL;

CREATE TRIGGER transactions_updated_at
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- recurring_bills
CREATE TABLE public.recurring_bills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
  due_day_of_month INTEGER CHECK (due_day_of_month BETWEEN 1 AND 31),
  is_committed BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  default_category_id UUID REFERENCES public.transaction_categories (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX recurring_bills_user_id_idx ON public.recurring_bills (user_id);

CREATE TRIGGER recurring_bills_updated_at
  BEFORE UPDATE ON public.recurring_bills
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- paycheck_schedules
CREATE TABLE public.paycheck_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Primary',
  anchor_date DATE NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX paycheck_schedules_user_id_idx ON public.paycheck_schedules (user_id);

CREATE TRIGGER paycheck_schedules_updated_at
  BEFORE UPDATE ON public.paycheck_schedules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- paychecks
CREATE TABLE public.paychecks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  schedule_id UUID NOT NULL REFERENCES public.paycheck_schedules (id) ON DELETE CASCADE,
  expected_on DATE NOT NULL,
  received_on DATE,
  amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
  is_third_paycheck BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX paychecks_user_id_expected_on_idx
  ON public.paychecks (user_id, expected_on);
CREATE INDEX paychecks_schedule_id_idx ON public.paychecks (schedule_id);

CREATE TRIGGER paychecks_updated_at
  BEFORE UPDATE ON public.paychecks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- paycheck_allocations
CREATE TABLE public.paycheck_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  paycheck_id UUID NOT NULL REFERENCES public.paychecks (id) ON DELETE CASCADE,
  recurring_bill_id UUID REFERENCES public.recurring_bills (id) ON DELETE SET NULL,
  label TEXT NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX paycheck_allocations_paycheck_id_idx
  ON public.paycheck_allocations (paycheck_id);
CREATE INDEX paycheck_allocations_user_id_idx
  ON public.paycheck_allocations (user_id);

CREATE TRIGGER paycheck_allocations_updated_at
  BEFORE UPDATE ON public.paycheck_allocations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- debts
CREATE TABLE public.debts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  account_id UUID REFERENCES public.financial_accounts (id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  balance_cents BIGINT NOT NULL CHECK (balance_cents >= 0),
  apr_basis_points INTEGER NOT NULL CHECK (apr_basis_points >= 0),
  minimum_payment_cents BIGINT NOT NULL CHECK (minimum_payment_cents >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX debts_user_id_idx ON public.debts (user_id);

CREATE TRIGGER debts_updated_at
  BEFORE UPDATE ON public.debts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- debt_promotions
CREATE TABLE public.debt_promotions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  debt_id UUID NOT NULL REFERENCES public.debts (id) ON DELETE CASCADE,
  balance_cents BIGINT NOT NULL CHECK (balance_cents >= 0),
  promo_apr_basis_points INTEGER NOT NULL DEFAULT 0 CHECK (promo_apr_basis_points >= 0),
  expires_on DATE NOT NULL,
  is_deferred_interest BOOLEAN NOT NULL DEFAULT false,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX debt_promotions_debt_id_expires_on_idx
  ON public.debt_promotions (debt_id, expires_on);
CREATE INDEX debt_promotions_user_id_idx ON public.debt_promotions (user_id);

CREATE TRIGGER debt_promotions_updated_at
  BEFORE UPDATE ON public.debt_promotions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- debt_payments
CREATE TABLE public.debt_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  debt_id UUID NOT NULL REFERENCES public.debts (id) ON DELETE CASCADE,
  transaction_id UUID REFERENCES public.transactions (id) ON DELETE SET NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  payment_type public.debt_payment_type NOT NULL,
  paid_on DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX debt_payments_debt_id_paid_on_idx
  ON public.debt_payments (debt_id, paid_on);
CREATE INDEX debt_payments_user_id_idx ON public.debt_payments (user_id);

CREATE TRIGGER debt_payments_updated_at
  BEFORE UPDATE ON public.debt_payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- monthly_budgets
CREATE TABLE public.monthly_budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  year INTEGER NOT NULL CHECK (year >= 2000),
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, year, month)
);

CREATE INDEX monthly_budgets_user_id_idx ON public.monthly_budgets (user_id);

CREATE TRIGGER monthly_budgets_updated_at
  BEFORE UPDATE ON public.monthly_budgets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- budget_categories
CREATE TABLE public.budget_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  budget_id UUID NOT NULL REFERENCES public.monthly_budgets (id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.transaction_categories (id) ON DELETE CASCADE,
  allocated_cents BIGINT NOT NULL DEFAULT 0 CHECK (allocated_cents >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (budget_id, category_id)
);

CREATE INDEX budget_categories_budget_id_idx ON public.budget_categories (budget_id);
CREATE INDEX budget_categories_user_id_idx ON public.budget_categories (user_id);

CREATE TRIGGER budget_categories_updated_at
  BEFORE UPDATE ON public.budget_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- savings_goals
CREATE TABLE public.savings_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  target_cents BIGINT NOT NULL CHECK (target_cents > 0),
  current_cents BIGINT NOT NULL DEFAULT 0 CHECK (current_cents >= 0),
  is_emergency BOOLEAN NOT NULL DEFAULT false,
  target_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX savings_goals_user_id_idx ON public.savings_goals (user_id);

CREATE TRIGGER savings_goals_updated_at
  BEFORE UPDATE ON public.savings_goals
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- goal_contributions
CREATE TABLE public.goal_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  goal_id UUID NOT NULL REFERENCES public.savings_goals (id) ON DELETE CASCADE,
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  contributed_on DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX goal_contributions_goal_id_idx ON public.goal_contributions (goal_id);
CREATE INDEX goal_contributions_user_id_idx ON public.goal_contributions (user_id);

-- reimbursements
CREATE TABLE public.reimbursements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  description TEXT,
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  status public.reimbursement_status NOT NULL DEFAULT 'pending',
  expected_on DATE,
  received_on DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX reimbursements_user_id_idx ON public.reimbursements (user_id);
CREATE INDEX reimbursements_user_id_status_idx ON public.reimbursements (user_id, status);

CREATE TRIGGER reimbursements_updated_at
  BEFORE UPDATE ON public.reimbursements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- imported_files
CREATE TABLE public.imported_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  content_type TEXT,
  row_count INTEGER NOT NULL DEFAULT 0,
  status public.import_file_status NOT NULL DEFAULT 'uploaded',
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX imported_files_user_id_idx ON public.imported_files (user_id);

CREATE TRIGGER imported_files_updated_at
  BEFORE UPDATE ON public.imported_files
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- import_rows
CREATE TABLE public.import_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  file_id UUID NOT NULL REFERENCES public.imported_files (id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL,
  raw_data JSONB NOT NULL,
  normalized_data JSONB,
  dedup_hash TEXT,
  status public.import_row_status NOT NULL DEFAULT 'pending',
  transaction_id UUID REFERENCES public.transactions (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (file_id, row_number)
);

CREATE INDEX import_rows_file_id_idx ON public.import_rows (file_id);
CREATE INDEX import_rows_user_id_idx ON public.import_rows (user_id);
CREATE UNIQUE INDEX import_rows_user_dedup_hash_idx
  ON public.import_rows (user_id, dedup_hash)
  WHERE dedup_hash IS NOT NULL AND status != 'rejected';

CREATE TRIGGER import_rows_updated_at
  BEFORE UPDATE ON public.import_rows
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Deferred FK from transactions to import_rows
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_import_row_id_fkey
  FOREIGN KEY (import_row_id) REFERENCES public.import_rows (id) ON DELETE SET NULL;

-- Signup handler: profile + default categories
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data ->> 'display_name', 'User'));

  INSERT INTO public.transaction_categories (user_id, name, is_system) VALUES
    (NEW.id, 'Income', true),
    (NEW.id, 'Groceries', true),
    (NEW.id, 'Dining', true),
    (NEW.id, 'Transportation', true),
    (NEW.id, 'Utilities', true),
    (NEW.id, 'Housing', true),
    (NEW.id, 'Healthcare', true),
    (NEW.id, 'Entertainment', true),
    (NEW.id, 'Transfer', true),
    (NEW.id, 'Credit Card Payment', true),
    (NEW.id, 'Other', true);

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.category_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paycheck_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paychecks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paycheck_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debt_promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debt_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goal_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reimbursements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imported_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_rows ENABLE ROW LEVEL SECURITY;

-- profiles policies (id = auth.uid())
CREATE POLICY profiles_select ON public.profiles FOR SELECT USING (id = auth.uid());
CREATE POLICY profiles_insert ON public.profiles FOR INSERT WITH CHECK (id = auth.uid());
CREATE POLICY profiles_update ON public.profiles FOR UPDATE USING (id = auth.uid());
CREATE POLICY profiles_delete ON public.profiles FOR DELETE USING (id = auth.uid());

-- Generic user-owned table policies macro pattern
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'financial_accounts',
    'transaction_categories',
    'category_rules',
    'transactions',
    'recurring_bills',
    'paycheck_schedules',
    'paychecks',
    'paycheck_allocations',
    'debts',
    'debt_promotions',
    'debt_payments',
    'monthly_budgets',
    'budget_categories',
    'savings_goals',
    'goal_contributions',
    'reimbursements',
    'imported_files',
    'import_rows'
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
