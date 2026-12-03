-- Retire the obsolete backup/recovery purpose while keeping bounded request
-- transport for normal application and database API calls.
DO $migration$
BEGIN
  IF to_regclass('public.recovery_transfers') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='recovery_transfers' AND column_name='purpose'
    ) THEN
      RAISE EXCEPTION 'recovery_transfers exists without purpose; review its schema before changing it.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.recovery_transfers WHERE purpose='recovery') THEN
      RAISE EXCEPTION 'Refusing to remove legacy recovery purpose while matching transfers exist.';
    END IF;
    EXECUTE 'ALTER TABLE public.recovery_transfers ALTER COLUMN purpose SET DEFAULT ''applications''';
    EXECUTE 'ALTER TABLE public.recovery_transfers DROP CONSTRAINT IF EXISTS recovery_transfers_purpose_check';
    EXECUTE 'ALTER TABLE public.recovery_transfers ADD CONSTRAINT recovery_transfers_purpose_check CHECK (purpose IN (''applications'',''database'',''api-result''))';
  END IF;
END;
$migration$;

-- Rollback: restore the previous recovery-purpose default and allow-list.
