-- ===== Types =====
CREATE TYPE public.app_role AS ENUM ('admin', 'staff');
CREATE TYPE public.product_status AS ENUM ('available', 'sold', 'hidden');

-- ===== Accounts =====
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
-- Only one Admin can ever exist.
CREATE UNIQUE INDEX user_roles_single_admin_idx ON public.user_roles (role) WHERE role = 'admin';
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.id = r.user_id
    WHERE r.user_id = auth.uid() AND r.role = 'admin' AND p.active
  )
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.id = r.user_id
    WHERE r.user_id = auth.uid() AND r.role IN ('admin', 'staff') AND p.active
  )
$$;

-- Tells the sign-in page whether first-time setup is still open. Returns only yes/no.
CREATE OR REPLACE FUNCTION public.admin_exists()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin')
$$;

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.is_staff() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.admin_exists() FROM public;
GRANT EXECUTE ON FUNCTION public.admin_exists() TO anon, authenticated, service_role;

CREATE POLICY "Own profile or admin reads profiles" ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR (SELECT public.is_admin()));
CREATE POLICY "Own roles or admin reads roles" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

-- ===== Catalogue =====
CREATE TABLE public.categories (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  image_path text,
  image_thumbnail text,
  hidden boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT categories_thumb_small CHECK (image_thumbnail IS NULL OR length(image_thumbnail) <= 30000)
);
GRANT SELECT ON public.categories TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories TO authenticated;
GRANT ALL ON public.categories TO service_role;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public reads visible categories" ON public.categories FOR SELECT TO anon USING (NOT hidden);
CREATE POLICY "Signed-in reads categories" ON public.categories FOR SELECT TO authenticated USING (NOT hidden OR (SELECT public.is_staff()));
CREATE POLICY "Staff add categories" ON public.categories FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff edit categories" ON public.categories FOR UPDATE TO authenticated USING ((SELECT public.is_staff())) WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff delete categories" ON public.categories FOR DELETE TO authenticated USING ((SELECT public.is_staff()));

CREATE TABLE public.products (
  id text PRIMARY KEY,
  category_id text NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price numeric(14,2) CHECK (price IS NULL OR price > 0),
  status public.product_status NOT NULL DEFAULT 'available',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  featured boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX products_category_id_idx ON public.products (category_id);
CREATE INDEX products_created_at_idx ON public.products (created_at DESC);
GRANT SELECT ON public.products TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT ALL ON public.products TO service_role;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public reads non-hidden products" ON public.products FOR SELECT TO anon
  USING (status <> 'hidden' AND category_id IN (SELECT id FROM public.categories WHERE NOT hidden));
CREATE POLICY "Signed-in reads products" ON public.products FOR SELECT TO authenticated
  USING ((status <> 'hidden' AND category_id IN (SELECT id FROM public.categories WHERE NOT hidden)) OR (SELECT public.is_staff()));
CREATE POLICY "Staff add products" ON public.products FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff edit products" ON public.products FOR UPDATE TO authenticated USING ((SELECT public.is_staff())) WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff delete products" ON public.products FOR DELETE TO authenticated USING ((SELECT public.is_staff()));

CREATE TABLE public.product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  storage_path text NOT NULL UNIQUE,
  thumbnail text,
  sort_order integer NOT NULL DEFAULT 0,
  is_main boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_images_thumb_small CHECK (thumbnail IS NULL OR length(thumbnail) <= 30000)
);
CREATE INDEX product_images_product_id_idx ON public.product_images (product_id, sort_order);
GRANT SELECT ON public.product_images TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_images TO authenticated;
GRANT ALL ON public.product_images TO service_role;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
-- The sub-select runs with the visitor's own access, so it only matches products they may see.
CREATE POLICY "Public reads photos of visible products" ON public.product_images FOR SELECT TO anon
  USING (product_id IN (SELECT id FROM public.products));
CREATE POLICY "Signed-in reads photos" ON public.product_images FOR SELECT TO authenticated
  USING (product_id IN (SELECT id FROM public.products) OR (SELECT public.is_staff()));
CREATE POLICY "Staff add photos" ON public.product_images FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff edit photos" ON public.product_images FOR UPDATE TO authenticated USING ((SELECT public.is_staff())) WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff delete photos" ON public.product_images FOR DELETE TO authenticated USING ((SELECT public.is_staff()));

CREATE TABLE public.site_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  business_name text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  whatsapp_number text NOT NULL DEFAULT '',
  enquiry_greeting text NOT NULL DEFAULT '',
  chat_greeting text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  homepage_banner text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.site_settings TO anon;
GRANT SELECT, UPDATE ON public.site_settings TO authenticated;
GRANT ALL ON public.site_settings TO service_role;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public reads settings" ON public.site_settings FOR SELECT TO anon USING (true);
CREATE POLICY "Signed-in reads settings" ON public.site_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admin edits settings" ON public.site_settings FOR UPDATE TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- ===== Audit log =====
CREATE TABLE public.audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid,
  actor_email text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  entity_label text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  thumbnail text
);
CREATE INDEX audit_log_created_at_idx ON public.audit_log (created_at DESC, id DESC);
CREATE INDEX audit_log_action_idx ON public.audit_log (action, created_at DESC);
CREATE INDEX audit_log_actor_idx ON public.audit_log (actor_email, created_at DESC);
GRANT SELECT ON public.audit_log TO authenticated;
GRANT SELECT, INSERT ON public.audit_log TO service_role;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin reads audit log" ON public.audit_log FOR SELECT TO authenticated USING ((SELECT public.is_admin()));

CREATE OR REPLACE FUNCTION public.audit_log_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'Audit log entries cannot be changed or deleted';
END $$;
CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION public.audit_log_immutable();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON public.audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.audit_log_immutable();

CREATE OR REPLACE FUNCTION public.write_audit(_action text, _type text, _id text, _label text, _details jsonb, _thumb text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _email text;
BEGIN
  IF _uid IS NULL THEN RETURN; END IF;
  SELECT email INTO _email FROM public.profiles WHERE id = _uid;
  INSERT INTO public.audit_log (actor_id, actor_email, action, entity_type, entity_id, entity_label, details, thumbnail)
  VALUES (_uid, _email, _action, _type, _id, _label, COALESCE(_details, '{}'::jsonb), _thumb);
END $$;
REVOKE EXECUTE ON FUNCTION public.write_audit(text, text, text, text, jsonb, text) FROM public, anon, authenticated;

-- Sign-in events the signed-in user reports about themselves.
CREATE OR REPLACE FUNCTION public.log_auth_event(_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _action NOT IN ('auth.login', 'auth.logout', 'account.own_password_changed') THEN
    RAISE EXCEPTION 'Unknown event';
  END IF;
  PERFORM public.write_audit(_action, 'account', auth.uid()::text, (SELECT email FROM public.profiles WHERE id = auth.uid()), '{}'::jsonb, NULL);
END $$;
REVOKE EXECUTE ON FUNCTION public.log_auth_event(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.log_auth_event(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.audit_categories()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _changed text[] := '{}';
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.write_audit('category.created', 'category', NEW.id, NEW.name, jsonb_build_object('hidden', NEW.hidden), NULL);
    IF NEW.image_path IS NOT NULL THEN
      PERFORM public.write_audit('photo.uploaded', 'category', NEW.id, NEW.name, '{}'::jsonb, NEW.image_thumbnail);
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.write_audit('category.deleted', 'category', OLD.id, OLD.name, '{}'::jsonb, NULL);
    RETURN OLD;
  END IF;
  IF NEW.image_path IS DISTINCT FROM OLD.image_path THEN
    IF OLD.image_path IS NOT NULL THEN
      PERFORM public.write_audit('photo.removed', 'category', NEW.id, NEW.name, '{}'::jsonb, OLD.image_thumbnail);
    END IF;
    IF NEW.image_path IS NOT NULL THEN
      PERFORM public.write_audit('photo.uploaded', 'category', NEW.id, NEW.name, '{}'::jsonb, NEW.image_thumbnail);
    END IF;
  END IF;
  IF NEW.hidden IS DISTINCT FROM OLD.hidden THEN
    PERFORM public.write_audit('category.status_changed', 'category', NEW.id, NEW.name,
      jsonb_build_object('from', CASE WHEN OLD.hidden THEN 'hidden' ELSE 'visible' END, 'to', CASE WHEN NEW.hidden THEN 'hidden' ELSE 'visible' END), NULL);
  END IF;
  IF NEW.name IS DISTINCT FROM OLD.name THEN _changed := _changed || 'name'; END IF;
  IF NEW.description IS DISTINCT FROM OLD.description THEN _changed := _changed || 'description'; END IF;
  IF NEW.sort_order IS DISTINCT FROM OLD.sort_order THEN _changed := _changed || 'order'; END IF;
  IF NEW.fields IS DISTINCT FROM OLD.fields THEN _changed := _changed || 'custom details'; END IF;
  IF array_length(_changed, 1) > 0 THEN
    PERFORM public.write_audit('category.updated', 'category', NEW.id, NEW.name, jsonb_build_object('changed', _changed), NULL);
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.audit_categories() FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.audit_products()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _changed text[] := '{}';
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.write_audit('product.created', 'product', NEW.id, NEW.name, jsonb_build_object('status', NEW.status), NULL);
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.write_audit('product.deleted', 'product', OLD.id, OLD.name, '{}'::jsonb, NULL);
    RETURN OLD;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM public.write_audit('product.status_changed', 'product', NEW.id, NEW.name, jsonb_build_object('from', OLD.status, 'to', NEW.status), NULL);
  END IF;
  IF NEW.name IS DISTINCT FROM OLD.name THEN _changed := _changed || 'name'; END IF;
  IF NEW.description IS DISTINCT FROM OLD.description THEN _changed := _changed || 'description'; END IF;
  IF NEW.price IS DISTINCT FROM OLD.price THEN _changed := _changed || 'price'; END IF;
  IF NEW.category_id IS DISTINCT FROM OLD.category_id THEN _changed := _changed || 'category'; END IF;
  IF NEW.details IS DISTINCT FROM OLD.details THEN _changed := _changed || 'details'; END IF;
  IF NEW.featured IS DISTINCT FROM OLD.featured THEN _changed := _changed || 'featured'; END IF;
  IF array_length(_changed, 1) > 0 THEN
    PERFORM public.write_audit('product.updated', 'product', NEW.id, NEW.name, jsonb_build_object('changed', _changed), NULL);
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.audit_products() FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.audit_product_images()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _name text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT name INTO _name FROM public.products WHERE id = NEW.product_id;
    PERFORM public.write_audit('photo.uploaded', 'product', NEW.product_id, COALESCE(_name, NEW.product_id), '{}'::jsonb, NEW.thumbnail);
    RETURN NEW;
  END IF;
  SELECT name INTO _name FROM public.products WHERE id = OLD.product_id;
  PERFORM public.write_audit('photo.removed', 'product', OLD.product_id, COALESCE(_name, OLD.product_id), '{}'::jsonb, OLD.thumbnail);
  RETURN OLD;
END $$;
REVOKE EXECUTE ON FUNCTION public.audit_product_images() FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.audit_site_settings()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _changed text[] := '{}';
BEGIN
  IF NEW.business_name IS DISTINCT FROM OLD.business_name THEN _changed := _changed || 'business name'; END IF;
  IF NEW.description IS DISTINCT FROM OLD.description THEN _changed := _changed || 'description'; END IF;
  IF NEW.whatsapp_number IS DISTINCT FROM OLD.whatsapp_number THEN _changed := _changed || 'WhatsApp number'; END IF;
  IF NEW.enquiry_greeting IS DISTINCT FROM OLD.enquiry_greeting THEN _changed := _changed || 'enquiry greeting'; END IF;
  IF NEW.chat_greeting IS DISTINCT FROM OLD.chat_greeting THEN _changed := _changed || 'chat greeting'; END IF;
  IF NEW.address IS DISTINCT FROM OLD.address THEN _changed := _changed || 'address'; END IF;
  IF NEW.email IS DISTINCT FROM OLD.email THEN _changed := _changed || 'email'; END IF;
  IF NEW.homepage_banner IS DISTINCT FROM OLD.homepage_banner THEN _changed := _changed || 'homepage banner'; END IF;
  NEW.updated_at := now();
  IF array_length(_changed, 1) > 0 THEN
    PERFORM public.write_audit('settings.updated', 'settings', 'site', 'Site settings', jsonb_build_object('changed', _changed), NULL);
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.audit_site_settings() FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.touch_product()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

-- The company name and tagline below come directly from the supplied enhancement brief.
-- No sample categories, products, staff identities, or image metadata are inserted.
INSERT INTO public.site_settings (id, business_name, description, whatsapp_number, enquiry_greeting, chat_greeting, address, email, homepage_banner) VALUES
  (true, 'GLOBAL ARK RESOURCES', 'Quality for Everyday Living. Excellence for Business.', '', '', '', '', '', 'Quality for Everyday Living. Excellence for Business.');

-- ===== Triggers (after the seed, so sample content is not logged) =====
CREATE TRIGGER categories_audit AFTER INSERT OR UPDATE OR DELETE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.audit_categories();
CREATE TRIGGER products_touch BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.touch_product();
CREATE TRIGGER products_audit AFTER INSERT OR UPDATE OR DELETE ON public.products FOR EACH ROW EXECUTE FUNCTION public.audit_products();
CREATE TRIGGER product_images_audit AFTER INSERT OR DELETE ON public.product_images FOR EACH ROW EXECUTE FUNCTION public.audit_product_images();
CREATE TRIGGER site_settings_audit BEFORE UPDATE ON public.site_settings FOR EACH ROW EXECUTE FUNCTION public.audit_site_settings();

-- ===== Photo storage rules =====
CREATE POLICY "Public reads photos of visible items" ON storage.objects FOR SELECT TO anon
  USING (bucket_id = 'product-photos' AND (name IN (SELECT storage_path FROM public.product_images) OR name IN (SELECT image_path FROM public.categories)));
CREATE POLICY "Signed-in reads shop photos" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'product-photos' AND (name IN (SELECT storage_path FROM public.product_images) OR name IN (SELECT image_path FROM public.categories) OR (SELECT public.is_staff())));
CREATE POLICY "Staff upload shop photos" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'product-photos' AND (SELECT public.is_staff()));
CREATE POLICY "Staff replace shop photos" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'product-photos' AND (SELECT public.is_staff())) WITH CHECK (bucket_id = 'product-photos' AND (SELECT public.is_staff()));
CREATE POLICY "Staff remove shop photos" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'product-photos' AND (SELECT public.is_staff()));


-- Keep the source access refinements: public settings are limited to displayed fields and product photos stay private.
DO $do$
DECLARE _fn text; _def text;
BEGIN
  FOREACH _fn IN ARRAY ARRAY['audit_site_settings', 'audit_products', 'audit_categories'] LOOP
    SELECT pg_get_functiondef(p.oid) INTO _def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = _fn;
    _def := regexp_replace(_def, '_changed \|\| (''[^'']*'')', '_changed || \1::text', 'g');
    EXECUTE _def;
  END LOOP;
END $do$;
-- Site settings: no blanket read rules
DROP POLICY "Public reads settings" ON public.site_settings;
DROP POLICY "Signed-in reads settings" ON public.site_settings;
REVOKE SELECT ON public.site_settings FROM anon;
CREATE POLICY "Staff read settings" ON public.site_settings FOR SELECT TO authenticated
  USING ((SELECT public.is_staff()));

-- The storefront reads only the details it displays.
CREATE OR REPLACE FUNCTION public.public_site_settings()
RETURNS TABLE (business_name text, description text, whatsapp_number text, enquiry_greeting text, chat_greeting text, address text, email text, homepage_banner text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.business_name, s.description, s.whatsapp_number, s.enquiry_greeting, s.chat_greeting, s.address, s.email, s.homepage_banner
  FROM public.site_settings s WHERE s.id
$$;
REVOKE EXECUTE ON FUNCTION public.public_site_settings() FROM public;
GRANT EXECUTE ON FUNCTION public.public_site_settings() TO anon, authenticated, service_role;

-- Photos: direct storage downloads only for active Admin and Staff
DROP POLICY "Public reads photos of visible items" ON storage.objects;
DROP POLICY "Signed-in reads shop photos" ON storage.objects;
CREATE POLICY "Staff read shop photos" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'product-photos' AND (SELECT public.is_staff()));