-- ONB-1: canonical transaction schema for manual, CSV, and (later) Plaid
-- records; dedup enforced in the ledger; tenant-safe links; no server-side
-- staging of imports. Design: docs/statement-onboarding.md §3.

-- ---------------------------------------------------------------------------
-- Tenant keys the composite foreign keys below point at.
-- ---------------------------------------------------------------------------
ALTER TABLE public.financial_accounts
  ADD CONSTRAINT financial_accounts_user_id_id_key UNIQUE (user_id, id);
ALTER TABLE public.merchants
  ADD CONSTRAINT merchants_user_id_id_key UNIQUE (user_id, id);
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_user_id_id_key UNIQUE (user_id, id);
ALTER TABLE public.imported_files
  ADD CONSTRAINT imported_files_user_id_id_key UNIQUE (user_id, id);

-- ---------------------------------------------------------------------------
-- imported_files: a neutral label instead of the file name, what the import
-- was for, and which dates each account's statement covered.
-- ---------------------------------------------------------------------------
ALTER TABLE public.imported_files
  ALTER COLUMN filename DROP NOT NULL,
  ADD COLUMN label TEXT,
  ADD COLUMN purpose TEXT NOT NULL DEFAULT 'import',
  ADD COLUMN coverage JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE public.imported_files
SET filename = NULL,
    label = 'Import of ' || to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD');

ALTER TABLE public.imported_files
  ALTER COLUMN label SET NOT NULL,
  ADD CONSTRAINT imported_files_label_length
    CHECK (char_length(label) BETWEEN 1 AND 120),
  ADD CONSTRAINT imported_files_purpose_check
    CHECK (purpose IN ('onboarding', 'import')),
  ADD CONSTRAINT imported_files_coverage_is_array
    CHECK (jsonb_typeof(coverage) = 'array'),
  -- Bank file names often carry names or account digits (privacy G3).
  ADD CONSTRAINT imported_files_filename_not_stored
    CHECK (filename IS NULL);

COMMENT ON COLUMN public.imported_files.filename IS
  'Retired. Always null: file names are not stored (privacy-architecture.md G3).';
COMMENT ON COLUMN public.imported_files.coverage IS
  'Per account: statement start and end dates and a row count. Dates and counts only.';

-- ---------------------------------------------------------------------------
-- import_rows: retired. The preview stays in the browser and nothing is
-- staged on the server (statement-onboarding.md D3). Existing rows held
-- whole CSV rows (privacy G1) and are purged.
-- ---------------------------------------------------------------------------
DELETE FROM public.import_rows;

ALTER TABLE public.import_rows
  ALTER COLUMN raw_data DROP NOT NULL,
  ADD CONSTRAINT import_rows_retired CHECK (false);

COMMENT ON TABLE public.import_rows IS
  'Retired; accepts no rows. Dedup lives on transactions (user_id, account_id, dedup_hash).';

-- ---------------------------------------------------------------------------
-- transactions: where a record came from, which import, the provider's id.
-- ---------------------------------------------------------------------------
ALTER TABLE public.transactions
  ADD COLUMN source public.record_source NOT NULL DEFAULT 'manual',
  ADD COLUMN import_id UUID,
  ADD COLUMN external_id TEXT;

ALTER TABLE public.transactions
  -- A CSV row always belongs to an import; nothing else does.
  ADD CONSTRAINT transactions_import_matches_source
    CHECK ((source = 'csv') = (import_id IS NOT NULL)),
  -- Only a provider sync carries the provider's id.
  ADD CONSTRAINT transactions_external_id_matches_source
    CHECK (external_id IS NULL OR source = 'plaid'),
  ADD CONSTRAINT transactions_external_id_length
    CHECK (external_id IS NULL OR char_length(external_id) BETWEEN 1 AND 255),
  -- Deleting an import deletes its transactions (rules.md Transactions #13).
  ADD CONSTRAINT transactions_import_fkey
    FOREIGN KEY (user_id, import_id)
    REFERENCES public.imported_files (user_id, id)
    ON DELETE CASCADE;

CREATE INDEX transactions_import_id_idx
  ON public.transactions (import_id)
  WHERE import_id IS NOT NULL;

-- Plaid's dedup key.
CREATE UNIQUE INDEX transactions_account_external_id_key
  ON public.transactions (account_id, external_id)
  WHERE external_id IS NOT NULL;

-- Dedup for CSV and manual records: once per account, ignoring voided rows.
-- The hash includes an occurrence ordinal, so two real identical purchases
-- on one day hash differently (statement-onboarding.md §7, T4).
CREATE UNIQUE INDEX transactions_user_account_dedup_hash_key
  ON public.transactions (user_id, account_id, dedup_hash)
  WHERE dedup_hash IS NOT NULL AND status <> 'void';

-- ---------------------------------------------------------------------------
-- Tenant-safe links. A single-column foreign key is checked without RLS, so
-- a crafted insert could point at another user's account, bucket, merchant,
-- or transaction (privacy G15). Replace each with a composite key.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_name text;
BEGIN
  FOR v_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_attribute a
      ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.conrelid = 'public.transactions'::regclass
      AND c.contype = 'f'
      AND array_length(c.conkey, 1) = 1
      AND a.attname IN ('account_id', 'bucket_id', 'merchant_id', 'transfer_pair_id')
  LOOP
    EXECUTE format('ALTER TABLE public.transactions DROP CONSTRAINT %I', v_name);
  END LOOP;
END;
$$;

ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_account_fkey
    FOREIGN KEY (user_id, account_id)
    REFERENCES public.financial_accounts (user_id, id)
    ON DELETE CASCADE,
  ADD CONSTRAINT transactions_bucket_fkey
    FOREIGN KEY (user_id, bucket_id)
    REFERENCES public.budget_buckets (user_id, id)
    ON DELETE SET NULL (bucket_id),
  ADD CONSTRAINT transactions_merchant_fkey
    FOREIGN KEY (user_id, merchant_id)
    REFERENCES public.merchants (user_id, id)
    ON DELETE SET NULL (merchant_id),
  ADD CONSTRAINT transactions_transfer_pair_fkey
    FOREIGN KEY (user_id, transfer_pair_id)
    REFERENCES public.transactions (user_id, id)
    ON DELETE SET NULL (transfer_pair_id);
