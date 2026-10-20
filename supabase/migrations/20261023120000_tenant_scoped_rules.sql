-- SEC-1 (privacy-architecture.md G16): remembered merchant rules may only
-- point at the user's own rows.
--
-- categorization_rules.bucket_id and merchant_id, and
-- merchant_aliases.merchant_id, were single-column foreign keys. Foreign-key
-- checks bypass RLS, so a direct call to correct_transactions or
-- commit_import_batch could save a rule pointing at another user's bucket.
-- Composite keys make that unrepresentable (as F9 did for plan tables), and a
-- trigger holds a rule to one of the user's *active* buckets on every write
-- path, so neither function needs rewriting.

-- No cross-tenant reference is expected; clear any so the keys can be added.
UPDATE public.categorization_rules AS r
SET bucket_id = NULL
WHERE r.bucket_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.budget_buckets AS b
    WHERE b.id = r.bucket_id AND b.user_id = r.user_id
  );

UPDATE public.categorization_rules AS r
SET merchant_id = NULL
WHERE r.merchant_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.merchants AS m
    WHERE m.id = r.merchant_id AND m.user_id = r.user_id
  );

-- An alias of another user's merchant means nothing to its owner.
DELETE FROM public.merchant_aliases AS a
WHERE NOT EXISTS (
  SELECT 1 FROM public.merchants AS m
  WHERE m.id = a.merchant_id AND m.user_id = a.user_id
);

ALTER TABLE public.categorization_rules
  DROP CONSTRAINT categorization_rules_bucket_id_fkey,
  DROP CONSTRAINT categorization_rules_merchant_id_fkey;

ALTER TABLE public.categorization_rules
  ADD CONSTRAINT categorization_rules_bucket_fkey
    FOREIGN KEY (user_id, bucket_id)
    REFERENCES public.budget_buckets (user_id, id)
    ON DELETE SET NULL (bucket_id),
  ADD CONSTRAINT categorization_rules_merchant_fkey
    FOREIGN KEY (user_id, merchant_id)
    REFERENCES public.merchants (user_id, id)
    ON DELETE SET NULL (merchant_id);

ALTER TABLE public.merchant_aliases
  DROP CONSTRAINT merchant_aliases_merchant_id_fkey;

ALTER TABLE public.merchant_aliases
  ADD CONSTRAINT merchant_aliases_merchant_fkey
    FOREIGN KEY (user_id, merchant_id)
    REFERENCES public.merchants (user_id, id)
    ON DELETE CASCADE;

-- A rule that is saved or re-pointed must name one of its owner's active
-- buckets. Archiving a bucket later leaves its rules alone; imports apply
-- only active buckets (src/server/services/import-batch.ts).
CREATE FUNCTION public.guard_categorization_rule()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.bucket_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.budget_buckets AS b
    WHERE b.id = NEW.bucket_id
      AND b.user_id = NEW.user_id
      AND b.archived_at IS NULL
  ) THEN
    RAISE EXCEPTION 'a remembered rule can only point at one of your active buckets'
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_categorization_rule() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER categorization_rules_guard
  BEFORE INSERT OR UPDATE OF bucket_id, user_id ON public.categorization_rules
  FOR EACH ROW EXECUTE FUNCTION public.guard_categorization_rule();
