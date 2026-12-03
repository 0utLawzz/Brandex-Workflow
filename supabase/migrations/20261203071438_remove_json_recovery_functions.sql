-- The application no longer exposes JSON database snapshot/restore. Keep
-- recovery_runs and the bounded-transfer tables; they contain audit/transport
-- state and do not depend on these snapshot functions.
DROP FUNCTION IF EXISTS public.restore_recovery_snapshot(JSONB);
DROP FUNCTION IF EXISTS public.get_recovery_snapshot();
DROP FUNCTION IF EXISTS public.restore_recovery_rows(JSONB);
DROP FUNCTION IF EXISTS public.recovery_rows_fingerprint(TEXT, JSONB);

-- Rollback: reapply the original function definitions from migrations
-- 20261123223025, 20261124062404, 20261124062855 and 20261124064951.
-- No rows, tables, sequences, or transfer functions are changed by this migration.
