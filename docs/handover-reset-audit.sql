-- Handover Audit Log Reset RPC (Run once in Supabase Dashboard -> SQL Editor)
-- Allows the server's Release Admin action (using service_role) to clear the
-- development audit log automatically during final handover, while keeping
-- audit_log immutable to all other callers and requests.

CREATE OR REPLACE FUNCTION public.handover_reset_audit_log()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Only service_role can reset the audit log during handover';
  END IF;

  ALTER TABLE public.audit_log DISABLE TRIGGER audit_log_no_update;
  ALTER TABLE public.audit_log DISABLE TRIGGER audit_log_no_truncate;

  TRUNCATE TABLE public.audit_log RESTART IDENTITY;

  ALTER TABLE public.audit_log ENABLE TRIGGER audit_log_no_update;
  ALTER TABLE public.audit_log ENABLE TRIGGER audit_log_no_truncate;
END;
$$;

REVOKE ALL ON FUNCTION public.handover_reset_audit_log() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handover_reset_audit_log() TO service_role;
