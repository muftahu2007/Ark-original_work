-- Pending security migration for Global Ark Resources
-- Safe to run multiple times (idempotent). Apply through Lovable / SQL Editor.

-- ===== A3: Restrict log_auth_event to active staff and rate-limit =====
CREATE OR REPLACE FUNCTION public.log_auth_event(_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _recent integer;
BEGIN
  IF _action NOT IN ('auth.login', 'auth.logout', 'account.own_password_changed') THEN
    RAISE EXCEPTION 'Unknown event';
  END IF;
  IF NOT public.is_staff() THEN
    RETURN;
  END IF;
  SELECT count(*) INTO _recent
  FROM public.audit_log
  WHERE actor_id = auth.uid()
    AND action = _action
    AND created_at >= now() - interval '10 minutes';
  IF _recent >= 20 THEN
    RETURN;
  END IF;
  PERFORM public.write_audit(
    _action,
    'account',
    auth.uid()::text,
    (SELECT email FROM public.profiles WHERE id = auth.uid()),
    '{}'::jsonb,
    NULL
  );
END $$;

REVOKE EXECUTE ON FUNCTION public.log_auth_event(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.log_auth_event(text) TO authenticated;

-- ===== A6: Validate storage paths and thumbnail data URLs (NOT VALID) =====
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'product_images_storage_path_safe'
  ) THEN
    ALTER TABLE public.product_images
      ADD CONSTRAINT product_images_storage_path_safe
      CHECK (
        storage_path ~ '^(categories|products|seed)/[A-Za-z0-9_./-]+\.(jpg|jpeg|png|webp)$'
        AND position('..' IN storage_path) = 0
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'categories_image_path_safe'
  ) THEN
    ALTER TABLE public.categories
      ADD CONSTRAINT categories_image_path_safe
      CHECK (
        image_path IS NULL
        OR (
          image_path ~ '^(categories|products|seed)/[A-Za-z0-9_./-]+\.(jpg|jpeg|png|webp)$'
          AND position('..' IN image_path) = 0
        )
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'categories_thumb_data_url'
  ) THEN
    ALTER TABLE public.categories
      ADD CONSTRAINT categories_thumb_data_url
      CHECK (image_thumbnail IS NULL OR left(image_thumbnail, 11) = 'data:image/') NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'product_images_thumb_data_url'
  ) THEN
    ALTER TABLE public.product_images
      ADD CONSTRAINT product_images_thumb_data_url
      CHECK (thumbnail IS NULL OR left(thumbnail, 11) = 'data:image/') NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'audit_log_thumb_data_url'
  ) THEN
    ALTER TABLE public.audit_log
      ADD CONSTRAINT audit_log_thumb_data_url
      CHECK (thumbnail IS NULL OR left(thumbnail, 11) = 'data:image/') NOT VALID;
  END IF;
END $$;

-- ===== A6: Drop unused Supabase Storage policies for product-photos =====
DROP POLICY IF EXISTS "Public reads photos of visible items" ON storage.objects;
DROP POLICY IF EXISTS "Signed-in reads shop photos" ON storage.objects;
DROP POLICY IF EXISTS "Staff read shop photos" ON storage.objects;
DROP POLICY IF EXISTS "Staff upload shop photos" ON storage.objects;
DROP POLICY IF EXISTS "Staff replace shop photos" ON storage.objects;
DROP POLICY IF EXISTS "Staff remove shop photos" ON storage.objects;
