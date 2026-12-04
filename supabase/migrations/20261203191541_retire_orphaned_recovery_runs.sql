-- Retire the empty idempotency ledger used only by the removed JSON restore flow.
-- Guard against dropping data if a future environment ever writes to it again.
DO $migration$
BEGIN
  IF to_regclass('public.recovery_runs') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.recovery_runs LIMIT 1) THEN
      RAISE EXCEPTION 'Refusing to drop non-empty recovery_runs; review its data first.';
    END IF;
    DROP TABLE public.recovery_runs;
  END IF;
END;
$migration$;

-- Rollback: recreate the empty restore idempotency ledger with its original
-- constraints and service-role-only permissions. No rows are discarded here.
