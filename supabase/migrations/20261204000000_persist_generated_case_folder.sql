CREATE OR REPLACE FUNCTION public.save_case_drive_folder(
  p_id BIGINT,
  p_drive_folder_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  updated_id BIGINT;
BEGIN
  IF p_drive_folder_id !~ '^[A-Za-z0-9_-]{10,200}$' THEN
    RAISE EXCEPTION 'A valid Drive folder ID is required';
  END IF;

  UPDATE public.trademark_records
  SET drive_folder_id = p_drive_folder_id, updated_at = now()
  WHERE id = p_id AND drive_folder_id IS DISTINCT FROM p_drive_folder_id
  RETURNING id INTO updated_id;

  IF updated_id IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.trademark_records WHERE id = p_id) THEN
      RAISE EXCEPTION 'Case was not found';
    END IF;
    RETURN;
  END IF;

  INSERT INTO public.trademark_history (record_id, status, notes, created_at)
  VALUES (p_id, 'RECORD UPDATED', 'Generated Drive case folder saved', now());
END;
$$;

REVOKE ALL ON FUNCTION public.save_case_drive_folder(BIGINT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_case_drive_folder(BIGINT, TEXT) TO service_role;

COMMENT ON FUNCTION public.save_case_drive_folder(BIGINT, TEXT) IS
  'Persist a generated case folder returned by the trusted Apps Script backend; callable only by service_role.';

-- Rollback: revert the application caller, then drop this function; retain saved folder IDs and history.
