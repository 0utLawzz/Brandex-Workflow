-- Schema-only fixture refreshed from Production's public catalog on 2026-12-03.
-- Rows below are synthetic; no Production data is copied into the test suite.
CREATE TABLE public.case_series (
  id BIGSERIAL PRIMARY KEY,
  series_code TEXT NOT NULL CHECK (series_code = upper(btrim(series_code)) AND series_code ~ '^[A-Z][A-Z0-9]{0,7}$'),
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0 AND sort_order <= 10000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_case_series_code_normalized ON public.case_series (upper(btrim(series_code)));

CREATE TABLE public.clients (
  id BIGSERIAL PRIMARY KEY,
  client_code TEXT,
  name TEXT NOT NULL,
  company_name TEXT,
  phone TEXT,
  cnic TEXT,
  address TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  father_name TEXT,
  consultant_name TEXT,
  total_cases INTEGER DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT now(),
  client_prefix TEXT,
  city TEXT,
  folder_reference TEXT
);

CREATE TABLE public.trademark_records (
  id BIGSERIAL PRIMARY KEY,
  serial_no TEXT,
  trademark_no TEXT,
  category TEXT DEFAULT 'INITIAL TRADEMARK',
  mark_name TEXT NOT NULL,
  class_no TEXT,
  class_desc TEXT,
  app_type TEXT,
  applicant_name TEXT,
  father_name TEXT,
  cnic TEXT,
  issue_date TEXT,
  expiry_date TEXT,
  trading_as TEXT,
  address TEXT,
  usage_year TEXT,
  consultant_name TEXT,
  consultant_addr TEXT,
  logo_url TEXT,
  status TEXT DEFAULT 'PENDING',
  filing_process TEXT DEFAULT 'PENDING',
  tracking_id TEXT,
  selection_menu TEXT DEFAULT 'A',
  client_code TEXT DEFAULT '646',
  case_no TEXT DEFAULT '001',
  created_at TIMESTAMPTZ DEFAULT now(),
  dispatched_date TEXT,
  dispatched_note TEXT,
  delivered_date TEXT,
  receiver_name TEXT,
  receipt_image TEXT,
  notes TEXT,
  updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE UNIQUE INDEX uq_trademark_records_client_series_case
ON public.trademark_records (
  (CASE WHEN length(regexp_replace(client_code, '[^0-9]', '', 'g')) < 3 THEN lpad(regexp_replace(client_code, '[^0-9]', '', 'g'), 3, '0') ELSE regexp_replace(client_code, '[^0-9]', '', 'g') END),
  upper(btrim(selection_menu)),
  (CASE WHEN length(regexp_replace(case_no, '[^0-9]', '', 'g')) < 3 THEN lpad(regexp_replace(case_no, '[^0-9]', '', 'g'), 3, '0') ELSE regexp_replace(case_no, '[^0-9]', '', 'g') END)
)
WHERE COALESCE(btrim(client_code), '') <> '' AND COALESCE(btrim(selection_menu), '') <> '' AND COALESCE(btrim(case_no), '') <> '';

CREATE TABLE public.trademark_history (
  id BIGSERIAL PRIMARY KEY,
  record_id BIGINT REFERENCES public.trademark_records(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE public.trademark_documents (
  id BIGSERIAL PRIMARY KEY,
  record_id BIGINT REFERENCES public.trademark_records(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_size BIGINT,
  file_type TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  file_url TEXT
);

ALTER TABLE public.case_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trademark_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trademark_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trademark_documents ENABLE ROW LEVEL SECURITY;

-- Production currently has legacy direct grants on these four tables/sequences.
GRANT ALL PRIVILEGES ON TABLE public.clients, public.trademark_records, public.trademark_history, public.trademark_documents TO PUBLIC, anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON SEQUENCE public.clients_id_seq, public.trademark_records_id_seq, public.trademark_history_id_seq, public.trademark_documents_id_seq TO PUBLIC, anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON TABLE public.case_series TO service_role;
GRANT USAGE, SELECT, UPDATE ON SEQUENCE public.case_series_id_seq TO service_role;

INSERT INTO public.case_series(id, series_code, sort_order) VALUES (5, 'A', 1);
INSERT INTO public.clients(id, client_code, name, company_name) VALUES (7, '646', 'SYNTHETIC LEGACY CLIENT', 'SYNTHETIC BUSINESS');
-- Reproduce Production's ambiguous normalized client code using synthetic rows.
INSERT INTO public.clients(id, client_code, name, company_name) VALUES
  (8, '010', 'SYNTHETIC DUPLICATE CLIENT ONE', 'SYNTHETIC BUSINESS ONE'),
  (9, '10', 'SYNTHETIC DUPLICATE CLIENT TWO', 'SYNTHETIC BUSINESS TWO');
INSERT INTO public.trademark_records(id, serial_no, mark_name, selection_menu, client_code, case_no, status, logo_url)
VALUES (489, 'SYNTHETIC-SERIAL', 'SYNTHETIC LEGACY MARK', 'A', '646', '009', NULL, 'data:image/png;base64,dGVzdA==');
INSERT INTO public.trademark_records(id, serial_no, mark_name, selection_menu, client_code, case_no, status) VALUES
  (490, 'SYNTHETIC-DUP-1', 'SYNTHETIC DUPLICATE CASE ONE', 'A', '010', '001', 'IN REVIEW'),
  (491, 'SYNTHETIC-DUP-2', 'SYNTHETIC DUPLICATE CASE TWO', 'A', '010', '002', 'IN REVIEW'),
  (492, 'SYNTHETIC-DUP-3', 'SYNTHETIC DUPLICATE CASE THREE', 'A', '010', '003', 'IN REVIEW'),
  (493, 'SYNTHETIC-DUP-4', 'SYNTHETIC DUPLICATE CASE FOUR', 'A', '010', '004', 'IN REVIEW');
INSERT INTO public.trademark_records(id, serial_no, mark_name, selection_menu, client_code, case_no, status)
VALUES
  (494, 'SYNTHETIC-LEGACY-DISPATCH', 'SYNTHETIC DISPATCHED CASE', 'A', '646', '010', 'DISPATCHED'),
  (495, 'SYNTHETIC-LEGACY-DELIVERY', 'SYNTHETIC DELIVERED CASE', 'A', '646', '011', 'DELIVERED');
INSERT INTO public.trademark_history(id, record_id, status, notes) VALUES (143, 489, 'PENDING', 'Synthetic baseline history');
INSERT INTO public.trademark_documents(id, record_id, file_name, file_url) VALUES (54, 489, 'Synthetic baseline document', 'https://example.invalid/synthetic');

CREATE FUNCTION public.rls_auto_enable()
RETURNS event_trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $$
DECLARE cmd record; tbl name;
BEGIN
  FOR cmd IN SELECT * FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table', 'partitioned table')
  LOOP
    IF cmd.schema_name = 'public' THEN
      SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
      EXECUTE format('ALTER TABLE IF EXISTS %I.%I ENABLE ROW LEVEL SECURITY', cmd.schema_name, tbl);
    END IF;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO service_role;
CREATE EVENT TRIGGER ensure_rls ON ddl_command_end
  WHEN TAG IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  EXECUTE FUNCTION public.rls_auto_enable();
