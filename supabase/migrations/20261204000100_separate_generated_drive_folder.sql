ALTER TABLE public.trademark_records
  ADD COLUMN IF NOT EXISTS generated_drive_folder_id TEXT;

COMMENT ON COLUMN public.trademark_records.generated_drive_folder_id IS
  'Most recent generated output folder. Picker overrides remain in drive_folder_id.';

CREATE OR REPLACE FUNCTION public.save_case_drive_folder(
  p_id BIGINT,
  p_drive_folder_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  updated_id BIGINT;
BEGIN
  IF p_drive_folder_id IS NULL OR p_drive_folder_id !~ '^[A-Za-z0-9_-]{10,200}$' THEN
    RAISE EXCEPTION 'A valid Drive folder ID is required';
  END IF;

  UPDATE public.trademark_records
  SET generated_drive_folder_id = p_drive_folder_id, updated_at = now()
  WHERE id = p_id AND generated_drive_folder_id IS DISTINCT FROM p_drive_folder_id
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

-- Keep generated folder IDs on application rollback. Older callers use this same RPC signature.
