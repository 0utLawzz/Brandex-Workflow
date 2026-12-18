-- Optimize case summary projection by omitting inline receipt/proof bytes and
-- support explicit multi-identity clients without relaxing ambiguous unlinked guards.

CREATE OR REPLACE FUNCTION public.get_case_record_summaries(
  p_before_id BIGINT DEFAULT NULL,
  p_page_size INTEGER DEFAULT 1000
)
RETURNS TABLE(case_row JSONB, total_count BIGINT)
LANGUAGE SQL
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH page AS (
    SELECT
      r.id,
      (to_jsonb(r) - 'logo_url' - 'receipt_image') || jsonb_build_object(
        'has_logo', NULLIF(btrim(r.logo_url), '') IS NOT NULL,
        'has_receipt_image', NULLIF(btrim(r.receipt_image), '') IS NOT NULL,
        'dispatch_document', (
          SELECT jsonb_build_object(
            'id', d.id,
            'file_name', d.file_name,
            'file_type', COALESCE(NULLIF(d.file_type, ''), CASE WHEN COALESCE(d.file_url, '') ~* '^data:application/pdf' THEN 'application/pdf' ELSE '' END),
            'file_url', CASE
              WHEN COALESCE(d.file_url, '') ~* '^data:' THEN '/api/case-proof?recordId=' || r.id || '&kind=dispatch'
              ELSE d.file_url
            END
          )
          FROM public.trademark_documents AS d
          WHERE d.id = r.dispatch_document_id
        )
      ) AS case_row,
      count(*) OVER () AS total_count
    FROM public.trademark_records AS r
    WHERE p_before_id IS NULL OR r.id < p_before_id
    ORDER BY r.id DESC
    LIMIT LEAST(GREATEST(COALESCE(p_page_size, 1000), 1), 1000)
  )
  SELECT page.case_row, page.total_count
  FROM page
  UNION ALL
  SELECT NULL::JSONB, 0::BIGINT
  WHERE NOT EXISTS (SELECT 1 FROM page);
$$;

REVOKE ALL ON FUNCTION public.get_case_record_summaries(BIGINT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_case_record_summaries(BIGINT, INTEGER) TO service_role;

-- Allow explicit client_id disambiguation during atomic case creation / CSV import,
-- while still rejecting ambiguous or missing unlinked client_code payloads.
CREATE OR REPLACE FUNCTION public.import_case_csv(p_rows JSONB)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  entry JSONB; payload JSONB; cols TEXT; bad TEXT;
  matched_clients INTEGER; target_client BIGINT; requested_client_text TEXT; new_id BIGINT; proof_id BIGINT; imported INTEGER := 0;
BEGIN
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows) NOT BETWEEN 1 AND 5000 THEN
    RAISE EXCEPTION 'Import requires 1 to 5000 cases';
  END IF;
  SET LOCAL lock_timeout = '5s';
  LOCK TABLE public.clients, public.trademark_records IN SHARE ROW EXCLUSIVE MODE;
  FOR entry IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
    payload := entry->'row';
    IF jsonb_typeof(payload) IS DISTINCT FROM 'object' OR payload ? 'id' THEN
      RAISE EXCEPTION 'Invalid import payload';
    END IF;
    IF COALESCE(payload->>'selection_menu','') !~ '^[A-Z][A-Z0-9]{0,7}$'
      OR COALESCE(payload->>'client_code','') !~ '^[0-9]{1,3}$'
      OR COALESCE(payload->>'case_no','') !~ '^[0-9]{1,3}$' THEN
      RAISE EXCEPTION 'Invalid case identity';
    END IF;

    requested_client_text := NULLIF(btrim(COALESCE(payload->>'client_id', '')), '');
    IF requested_client_text IS NOT NULL THEN
      SELECT c.id INTO target_client
      FROM public.clients c
      WHERE c.id = requested_client_text::bigint
        AND trim(c.client_code) ~ '^[0-9]{1,3}$'
        AND lpad(trim(c.client_code),3,'0') = lpad(payload->>'client_code',3,'0');
      IF target_client IS NULL THEN
        RAISE EXCEPTION 'Client ID conflicts with client code';
      END IF;
    ELSE
      SELECT count(*), min(c.id) INTO matched_clients, target_client
      FROM public.clients c
      WHERE trim(c.client_code) ~ '^[0-9]{1,3}$'
        AND lpad(trim(c.client_code),3,'0') = lpad(payload->>'client_code',3,'0');
      IF matched_clients <> 1 THEN
        RAISE EXCEPTION 'Client code % is missing or ambiguous', payload->>'client_code';
      END IF;
    END IF;

    payload := jsonb_set(payload,'{client_id}',to_jsonb(target_client));
    IF EXISTS (
      SELECT 1 FROM public.trademark_records r
      WHERE upper(trim(r.selection_menu)) = payload->>'selection_menu'
        AND lpad(r.client_code,3,'0') = lpad(payload->>'client_code',3,'0')
        AND lpad(r.case_no,3,'0') = lpad(payload->>'case_no',3,'0')
    ) THEN
      RAISE EXCEPTION 'Duplicate case reference';
    END IF;

    SELECT string_agg(k.key,',') INTO bad FROM jsonb_object_keys(payload) k(key)
    WHERE NOT EXISTS (
      SELECT 1 FROM information_schema.columns c
      WHERE c.table_schema='public' AND c.table_name='trademark_records' AND c.column_name=k.key
    );
    IF bad IS NOT NULL THEN RAISE EXCEPTION 'Unsupported fields: %',bad; END IF;

    SELECT string_agg(format('%I',k.key),',' ORDER BY k.key) INTO cols FROM jsonb_object_keys(payload) k(key);
    EXECUTE format('INSERT INTO public.trademark_records (%s) SELECT %s FROM jsonb_populate_record(NULL::public.trademark_records,$1) RETURNING id',cols,cols)
      INTO new_id USING payload;

    IF NULLIF(entry->'proof'->>'url','') IS NOT NULL THEN
      INSERT INTO public.trademark_documents(record_id,file_name,file_type,file_url)
        VALUES(new_id,COALESCE(NULLIF(entry->'proof'->>'name',''),'Dispatch proof'),entry->'proof'->>'type',entry->'proof'->>'url')
        RETURNING id INTO proof_id;
      UPDATE public.trademark_records SET dispatch_document_id = proof_id WHERE id = new_id;
    END IF;
    INSERT INTO public.trademark_history(record_id,status,notes) VALUES(new_id,'RECORD_IMPORTED','Identity-safe CSV import');
    imported := imported+1;
  END LOOP;
  RETURN imported;
END;
$$;

REVOKE ALL ON FUNCTION public.import_case_csv(JSONB) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.import_case_csv(JSONB) TO service_role;

-- Preserve strict raw/default duplicate protection while allowing explicit distinct multi-identity profiles
-- registered through create_client_identity(p_row).
DROP INDEX IF EXISTS public.clients_unique_normalized_code;

CREATE OR REPLACE FUNCTION public.guard_client_identity()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE normalized_code TEXT; allow_multi BOOLEAN;
BEGIN
  IF TG_OP='DELETE' THEN
    IF EXISTS (SELECT 1 FROM public.trademark_records r WHERE r.client_id=OLD.id OR (trim(OLD.client_code) ~ '^[0-9]{1,3}$' AND lpad(trim(r.client_code),3,'0')=lpad(trim(OLD.client_code),3,'0'))) THEN
      RAISE EXCEPTION 'Client has cases; preserve its profile and relationships';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP='INSERT' OR NEW.client_code IS DISTINCT FROM OLD.client_code THEN
    IF COALESCE(NEW.client_code,'') !~ '^[0-9]{1,3}$' THEN
      RAISE EXCEPTION 'Client code requires 1 to 3 digits';
    END IF;
    normalized_code := lpad(trim(NEW.client_code),3,'0');
    allow_multi := TG_OP = 'INSERT' AND COALESCE(pg_catalog.current_setting('brandex.allow_multi_identity', true), '') = 'true';
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('brandex:client-code:' || normalized_code,0));
    IF allow_multi THEN
      IF NULLIF(btrim(COALESCE(NEW.name, '')), '') IS NULL THEN
        RAISE EXCEPTION 'Client name is required for an additional identity';
      END IF;
      IF EXISTS (
        SELECT 1 FROM public.clients c
        WHERE c.id IS DISTINCT FROM NEW.id
          AND trim(c.client_code) ~ '^[0-9]{1,3}$'
          AND lpad(trim(c.client_code),3,'0') = normalized_code
          AND upper(btrim(COALESCE(c.name, ''))) = upper(btrim(NEW.name))
          AND upper(btrim(COALESCE(c.company_name, ''))) = upper(btrim(COALESCE(NEW.company_name, '')))
      ) THEN
        RAISE EXCEPTION 'This exact client identity already exists under code %', normalized_code;
      END IF;
    ELSIF EXISTS (
      SELECT 1 FROM public.clients c
      WHERE c.id IS DISTINCT FROM NEW.id
        AND trim(c.client_code) ~ '^[0-9]{1,3}$'
        AND lpad(trim(c.client_code),3,'0') = normalized_code
    ) THEN
      RAISE EXCEPTION 'Duplicate normalized client code already exists; review duplicate legacy profiles';
    END IF;
    IF TG_OP='UPDATE' AND EXISTS (SELECT 1 FROM public.trademark_records r WHERE r.client_id=OLD.id OR lpad(trim(r.client_code),3,'0')=lpad(trim(OLD.client_code),3,'0')) THEN
      RAISE EXCEPTION 'Client code is in use; use a reviewed reassignment workflow';
    END IF;
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.guard_client_identity() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_client_identity() TO service_role;

CREATE OR REPLACE FUNCTION public.create_client_identity(p_row JSONB)
RETURNS public.clients
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  cols TEXT;
  bad TEXT;
  saved public.clients;
BEGIN
  IF jsonb_typeof(p_row) IS DISTINCT FROM 'object' OR p_row ? 'id' THEN
    RAISE EXCEPTION 'Invalid client identity payload';
  END IF;
  IF COALESCE(p_row->>'client_code', '') !~ '^[0-9]{1,3}$' THEN
    RAISE EXCEPTION 'Client code requires 1 to 3 digits';
  END IF;
  IF NULLIF(btrim(COALESCE(p_row->>'name', '')), '') IS NULL THEN
    RAISE EXCEPTION 'Client name is required';
  END IF;
  SELECT string_agg(k.key, ',') INTO bad
  FROM jsonb_object_keys(p_row) k(key)
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema='public' AND c.table_name='clients' AND c.column_name=k.key
  );
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Unsupported client fields: %', bad; END IF;

  PERFORM pg_catalog.set_config('brandex.allow_multi_identity', 'true', true);
  BEGIN
    SELECT string_agg(format('%I', k.key), ',' ORDER BY k.key) INTO cols FROM jsonb_object_keys(p_row) k(key);
    EXECUTE format('INSERT INTO public.clients (%s) SELECT %s FROM jsonb_populate_record(NULL::public.clients, $1) RETURNING *', cols, cols)
      INTO saved USING p_row;
  EXCEPTION WHEN OTHERS THEN
    PERFORM pg_catalog.set_config('brandex.allow_multi_identity', '', true);
    RAISE;
  END;
  PERFORM pg_catalog.set_config('brandex.allow_multi_identity', '', true);
  RETURN saved;
END;
$$;

REVOKE ALL ON FUNCTION public.create_client_identity(JSONB) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_client_identity(JSONB) TO service_role;
