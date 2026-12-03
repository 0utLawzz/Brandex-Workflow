-- Database requests flow through authenticated server routes with service_role.
-- Keep direct REST/Data API table and sequence access closed for PUBLIC clients.
-- Preflight: capture exact table/sequence ACLs before applying. Rollback must
-- restore that captured state; do not broadly re-grant to anon/authenticated.
DO $migration$
DECLARE
  table_name text;
  sequence_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'clients',
    'trademark_documents',
    'trademark_history',
    'trademark_records',
    'case_series',
    'workspace_settings',
    'recovery_runs',
    'recovery_transfers',
    'recovery_transfer_chunks'
  ] LOOP
    IF to_regclass(format('public.%I', table_name)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated', table_name);
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', table_name);
    END IF;
  END LOOP;

  FOREACH sequence_name IN ARRAY ARRAY[
    'clients_id_seq',
    'trademark_documents_id_seq',
    'trademark_history_id_seq',
    'trademark_records_id_seq',
    'case_series_id_seq'
  ] LOOP
    IF to_regclass(format('public.%I', sequence_name)) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE public.%I FROM PUBLIC, anon, authenticated', sequence_name);
      EXECUTE format('GRANT USAGE, SELECT, UPDATE ON SEQUENCE public.%I TO service_role', sequence_name);
    END IF;
  END LOOP;
END;
$migration$;
