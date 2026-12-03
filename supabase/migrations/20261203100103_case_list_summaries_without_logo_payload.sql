-- Keep the Records list from moving inline image bytes across PostgREST.
-- The original logo URL remains available through the authenticated image route.
CREATE OR REPLACE FUNCTION public.get_case_record_summaries(
  p_before_id BIGINT DEFAULT NULL,
  p_page_size INTEGER DEFAULT 500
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
      (to_jsonb(r) - 'logo_url') || jsonb_build_object(
        'has_logo', NULLIF(btrim(r.logo_url), '') IS NOT NULL,
        'dispatch_document', (
          SELECT jsonb_build_object('id', d.id, 'file_name', d.file_name, 'file_type', d.file_type, 'file_url', d.file_url)
          FROM public.trademark_documents AS d
          WHERE d.id = r.dispatch_document_id
        )
      ) AS case_row,
      count(*) OVER () AS total_count
    FROM public.trademark_records AS r
    WHERE p_before_id IS NULL OR r.id < p_before_id
    ORDER BY r.id DESC
    LIMIT LEAST(GREATEST(COALESCE(p_page_size, 500), 1), 500)
  )
  SELECT page.case_row, page.total_count
  FROM page
  UNION ALL
  SELECT NULL::JSONB, 0::BIGINT
  WHERE NOT EXISTS (SELECT 1 FROM page);
$$;

REVOKE ALL ON FUNCTION public.get_case_record_summaries(BIGINT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_case_record_summaries(BIGINT, INTEGER) TO service_role;

-- Roll back after reverting callers: DROP FUNCTION public.get_case_record_summaries(BIGINT, INTEGER).
-- This function reads data only; dropping it removes no records or files.
