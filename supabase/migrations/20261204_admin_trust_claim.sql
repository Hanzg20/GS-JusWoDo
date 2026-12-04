-- 2026-12-04: super-admin editing, 渥帮号, merchant claim status and the blue check.
-- Agreed with the user the same day:
--   * SUPER_ADMIN can edit/hide posts, comments, listings and merchant profiles.
--     Reviews can only be hidden, never edited. User accounts are not opened up.
--     Nothing is hard-deleted by admins; every admin write lands in audit_logs.
--   * 渥帮号: a 7-digit random number replaces JWD-XXXX-XXXX (all users renumbered).
--   * provider_profiles.claim_status: OWNER | JWD_MANAGED | UNCLAIMED. Owners can't change it.
--     The 36 imported dinner merchants (auth app_metadata.import_source) become JWD_MANAGED.
--   * Blue check = merchant + OWNER + current verified business registration + a current
--     verified licence for every regulated category it publishes in. Computed, never stored,
--     so it disappears by itself when a credential expires.
--   * 渥帮自营 = 'JWD_OFFICIAL' in badges, set by admins only.
BEGIN;

-- ---------- 1. Admin write access (SELECT/UPDATE only: hide, never delete) ----------
DROP POLICY IF EXISTS "Admins read all posts" ON public.community_posts;
CREATE POLICY "Admins read all posts" ON public.community_posts
  FOR SELECT TO authenticated USING (public.is_directory_admin());
DROP POLICY IF EXISTS "Admins update all posts" ON public.community_posts;
CREATE POLICY "Admins update all posts" ON public.community_posts
  FOR UPDATE TO authenticated USING (public.is_directory_admin()) WITH CHECK (public.is_directory_admin());

DROP POLICY IF EXISTS "Admins update all listings" ON public.listing_masters;
CREATE POLICY "Admins update all listings" ON public.listing_masters
  FOR UPDATE TO authenticated USING (public.is_directory_admin()) WITH CHECK (public.is_directory_admin());

-- Items are rows inside a listing being edited, so the edit form may add or drop them.
DROP POLICY IF EXISTS "Admins manage all listing items" ON public.listing_items;
CREATE POLICY "Admins manage all listing items" ON public.listing_items
  FOR ALL TO authenticated USING (public.is_directory_admin()) WITH CHECK (public.is_directory_admin());

DROP POLICY IF EXISTS "Admins update all provider profiles" ON public.provider_profiles;
CREATE POLICY "Admins update all provider profiles" ON public.provider_profiles
  FOR UPDATE TO authenticated USING (public.is_directory_admin()) WITH CHECK (public.is_directory_admin());

-- ---------- 2. Hiding reviews and comments ----------
ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false;
ALTER TABLE public.community_comments ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false;

DROP POLICY IF EXISTS "Reviews are viewable by everyone" ON public.reviews;
CREATE POLICY "Reviews are viewable by everyone" ON public.reviews
  FOR SELECT USING (NOT is_hidden OR auth.uid() = buyer_id OR public.is_directory_admin());

DROP POLICY IF EXISTS "Anyone can view comments" ON public.community_comments;
CREATE POLICY "Anyone can view comments" ON public.community_comments
  FOR SELECT USING (NOT is_hidden OR auth.uid() = author_id OR public.is_directory_admin());

-- Ratings ignore hidden reviews.
CREATE OR REPLACE FUNCTION public.update_listing_rating()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.listing_masters
  SET
    rating = (SELECT COALESCE(AVG(rating), 0) FROM public.reviews
              WHERE listing_id = COALESCE(NEW.listing_id, OLD.listing_id) AND NOT is_hidden),
    review_count = (SELECT COUNT(*) FROM public.reviews
              WHERE listing_id = COALESCE(NEW.listing_id, OLD.listing_id) AND NOT is_hidden)
  WHERE id = COALESCE(NEW.listing_id, OLD.listing_id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_review_hidden(p_id uuid, p_hidden boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.is_directory_admin() THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  UPDATE public.reviews SET is_hidden = p_hidden WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Review not found'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_comment_hidden(p_id uuid, p_hidden boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_post uuid; v_was boolean;
BEGIN
  IF NOT public.is_directory_admin() THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  SELECT post_id, is_hidden INTO v_post, v_was FROM public.community_comments WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comment not found'; END IF;
  IF v_was IS DISTINCT FROM p_hidden THEN
    UPDATE public.community_comments SET is_hidden = p_hidden WHERE id = p_id;
    UPDATE public.community_posts
      SET comment_count = greatest(coalesce(comment_count, 0) + CASE WHEN p_hidden THEN -1 ELSE 1 END, 0)
      WHERE id = v_post;
  END IF;
END;
$$;

-- ---------- 3. Audit log of every admin write ----------
CREATE OR REPLACE FUNCTION public.log_admin_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_old jsonb; v_new jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_directory_admin() THEN RETURN NULL; END IF;
  IF TG_OP <> 'INSERT' THEN v_old := to_jsonb(OLD) - 'embedding' - 'fts_doc'; END IF;
  IF TG_OP <> 'DELETE' THEN v_new := to_jsonb(NEW) - 'embedding' - 'fts_doc'; END IF;
  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (auth.uid(), 'ADMIN_' || TG_OP, TG_TABLE_NAME,
          (coalesce(v_new, v_old) ->> 'id')::uuid, v_old, v_new);
  RETURN NULL;
END;
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['community_posts','community_comments','listing_masters','listing_items','provider_profiles','reviews'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS log_admin_write ON public.%I', t);
    EXECUTE format('CREATE TRIGGER log_admin_write AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.log_admin_write()', t);
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.log_admin_write() FROM PUBLIC, anon, authenticated;

-- ---------- 4. 渥帮号: 7-digit random number ----------
CREATE OR REPLACE FUNCTION public.generate_jwd_code()
RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_code text; v_exists boolean;
BEGIN
  LOOP
    v_code := (1000000 + floor(random() * 9000000))::bigint::text;
    SELECT EXISTS (SELECT 1 FROM public.user_profiles WHERE jwd_code = v_code) INTO v_exists;
    EXIT WHEN NOT v_exists;
  END LOOP;
  RETURN v_code;
END;
$$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.user_profiles WHERE jwd_code IS NULL OR jwd_code !~ '^[1-9][0-9]{6}$' LOOP
    UPDATE public.user_profiles SET jwd_code = public.generate_jwd_code() WHERE id = r.id;
  END LOOP;
END $$;

-- ---------- 5. Claim status ----------
ALTER TABLE public.provider_profiles ADD COLUMN IF NOT EXISTS claim_status text NOT NULL DEFAULT 'OWNER';
ALTER TABLE public.provider_profiles DROP CONSTRAINT IF EXISTS provider_profiles_claim_status_check;
ALTER TABLE public.provider_profiles ADD CONSTRAINT provider_profiles_claim_status_check
  CHECK (claim_status IN ('OWNER', 'JWD_MANAGED', 'UNCLAIMED'));

UPDATE public.provider_profiles p SET claim_status = 'JWD_MANAGED'
  FROM auth.users u
  WHERE u.id = p.user_id AND u.raw_app_meta_data ? 'import_source' AND p.claim_status = 'OWNER';

-- Owners can't change claim_status (or the other trust fields).
CREATE OR REPLACE FUNCTION public.protect_provider_trust_fields()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.is_verified := false;
    NEW.verification_level := 1;
    NEW.badges := '{}';
    NEW.stats := '{}';
    NEW.license_info := NULL;
    NEW.insurance_summary_en := NULL;
    NEW.claim_status := 'OWNER';
  ELSE
    NEW.id := OLD.id;
    NEW.user_id := OLD.user_id;
    NEW.is_verified := OLD.is_verified;
    NEW.verification_level := OLD.verification_level;
    NEW.badges := OLD.badges;
    NEW.stats := OLD.stats;
    NEW.license_info := OLD.license_info;
    NEW.insurance_summary_en := OLD.insurance_summary_en;
    NEW.created_at := OLD.created_at;
    NEW.claim_status := OLD.claim_status;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_provider_status(p_id uuid, p_claim_status text, p_official boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.is_directory_admin() THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF p_claim_status NOT IN ('OWNER', 'JWD_MANAGED', 'UNCLAIMED') THEN RAISE EXCEPTION 'Unknown claim status'; END IF;
  UPDATE public.provider_profiles
    SET claim_status = p_claim_status,
        badges = array_remove(coalesce(badges, '{}'), 'JWD_OFFICIAL')
                 || CASE WHEN p_official THEN ARRAY['JWD_OFFICIAL'] ELSE '{}'::text[] END
    WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Provider not found'; END IF;
END;
$$;

-- ---------- 6. Blue check ----------
-- Regulated categories and the credentials that satisfy them. Keep in step with
-- src/config/credentialTypes.ts (REGULATED_CATEGORIES).
CREATE OR REPLACE FUNCTION public.provider_trust_status(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH p AS (
    SELECT identity::text AS identity, claim_status FROM public.provider_profiles WHERE id = p_id
  ), creds AS (
    SELECT DISTINCT type FROM public.professional_credentials
    WHERE provider_id = p_id AND status = 'VERIFIED' AND (expires_at IS NULL OR expires_at >= current_date)
  ), req AS (
    SELECT DISTINCT m.category_id,
      CASE m.category_id
        WHEN '1020100' THEN ARRAY['ELECTRICIAN']
        WHEN '1020300' THEN ARRAY['GAS_HVAC']
        WHEN '1020800' THEN ARRAY['MORTGAGE_AGENT']
        WHEN '1020900' THEN ARRAY['LIFE_INSURANCE', 'GENERAL_INSURANCE']
        WHEN '1020500' THEN ARRAY['REAL_ESTATE_AGENT']
        WHEN '1021200' THEN ARRAY['FINANCIAL_PLANNER']
        WHEN '1020700' THEN ARRAY['LAWYER', 'PARALEGAL']
        WHEN '1021100' THEN ARRAY['IMMIGRATION_CONSULTANT', 'LAWYER']
        WHEN '1030800' THEN ARRAY['HEALTHPRO']
        WHEN '1030300' THEN ARRAY['HEALTHPRO']
        WHEN '1011100' THEN ARRAY['FUNERAL']
      END AS need
    FROM public.listing_masters m
    WHERE m.provider_id = p_id AND m.status = 'PUBLISHED'
  ), missing AS (
    SELECT 'MERCHANT' AS item WHERE NOT EXISTS (SELECT 1 FROM p WHERE identity = 'MERCHANT')
    UNION ALL
    SELECT 'CLAIMED' WHERE NOT EXISTS (SELECT 1 FROM p WHERE claim_status = 'OWNER')
    UNION ALL
    SELECT 'BUSINESS_REGISTRATION' WHERE NOT EXISTS (SELECT 1 FROM creds WHERE type = 'BUSINESS_REGISTRATION')
    UNION ALL
    SELECT 'LICENCE:' || req.category_id FROM req
      WHERE req.need IS NOT NULL AND NOT EXISTS (SELECT 1 FROM creds WHERE creds.type = ANY (req.need))
  )
  SELECT jsonb_build_object(
    'certified', NOT EXISTS (SELECT 1 FROM missing),
    'missing', coalesce((SELECT jsonb_agg(item) FROM missing), '[]'::jsonb));
$$;

CREATE OR REPLACE VIEW public.view_provider_details AS
 SELECT p.id,
    p.user_id,
    p.business_name_zh,
    p.business_name_en,
    p.description_zh,
    p.description_en,
    p.identity,
    p.is_verified,
    p.badges,
    p.stats,
    p.location_address,
    p.location_coords,
    p.service_radius_km,
    p.created_at,
    p.updated_at,
    p.verification_level,
    p.insurance_summary_en,
    p.license_info,
    p.status,
    u.avatar AS user_avatar,
    u.name AS user_name,
    ( SELECT jsonb_agg(jsonb_build_object('id', c.id, 'type', c.type, 'license_number', c.license_number,
          'status', c.status, 'jurisdiction', c.jurisdiction, 'registry', c.registry,
          'checked_what', c.checked_what, 'verified_at', c.verified_at, 'expires_at', c.expires_at)
          ORDER BY c.verified_at DESC)
           FROM public.professional_credentials c
          WHERE c.provider_id = p.id AND c.status = 'VERIFIED'
            AND (c.expires_at IS NULL OR c.expires_at >= current_date)) AS credentials_json,
    p.claim_status,
    ('JWD_OFFICIAL' = ANY (coalesce(p.badges, '{}'))) AS is_official,
    public.provider_trust_status(p.id) AS trust_status
   FROM public.provider_profiles p
     LEFT JOIN public.user_profiles u ON p.user_id = u.id;

-- ---------- 7. Grants ----------
REVOKE ALL ON FUNCTION public.admin_set_review_hidden(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_comment_hidden(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_provider_status(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_review_hidden(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_comment_hidden(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_provider_status(uuid, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.provider_trust_status(uuid) TO anon, authenticated;

COMMIT;
