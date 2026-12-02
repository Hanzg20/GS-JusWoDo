-- Human credential reviews, on the existing professional_credentials table.
-- Each row is one check of one credential: what was checked, in which public
-- registry, by which admin, when, and when to check it again.
--
-- * Only admins write, through admin_save_credential(); nobody writes the
--   table directly.
-- * The public sees only VERIFIED rows that are still within their recheck
--   date, and never the internal note, source link or reviewer.
-- * A verified credential never changes ranking and never becomes a generic
--   "verified" badge: the page names exactly what was checked.
-- Safe to run again.

BEGIN;

ALTER TABLE public.professional_credentials
  ADD COLUMN IF NOT EXISTS registry text,        -- e.g. RECO, FSRA, LSO
  ADD COLUMN IF NOT EXISTS checked_what text,    -- what matched, in plain words
  ADD COLUMN IF NOT EXISTS source_url text,      -- registry page used (admin only)
  ADD COLUMN IF NOT EXISTS reviewed_by uuid,     -- admin user id (admin only)
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS expires_at date,      -- licence expiry, or the next recheck date
  ADD COLUMN IF NOT EXISTS internal_note text;   -- admin only

-- A new row must never count as verified by default.
ALTER TABLE public.professional_credentials ALTER COLUMN status SET DEFAULT 'PENDING';
ALTER TABLE public.professional_credentials ALTER COLUMN verified_at DROP DEFAULT;
ALTER TABLE public.professional_credentials ALTER COLUMN license_number DROP NOT NULL;

ALTER TABLE public.professional_credentials DROP CONSTRAINT IF EXISTS professional_credentials_status_check;
ALTER TABLE public.professional_credentials ADD CONSTRAINT professional_credentials_status_check
  CHECK (status IN ('PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED'));

-- Direct access: read the public columns only, write nothing.
REVOKE ALL ON public.professional_credentials FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, provider_id, type, license_number, jurisdiction, status, registry,
  checked_what, verified_at, expires_at, created_at)
  ON public.professional_credentials TO anon, authenticated;

DROP POLICY IF EXISTS "Providers can manage their own credentials" ON public.professional_credentials;
DROP POLICY IF EXISTS "Public credentials are viewable by everyone" ON public.professional_credentials;
DROP POLICY IF EXISTS "Professional credentials are viewable by everyone" ON public.professional_credentials;
DROP POLICY IF EXISTS "Current verified credentials are public" ON public.professional_credentials;
CREATE POLICY "Current verified credentials are public" ON public.professional_credentials
  FOR SELECT USING (status = 'VERIFIED' AND (expires_at IS NULL OR expires_at >= current_date));

-- Provider pages read credentials through this view, which runs as its owner,
-- so it filters the same way here.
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
            AND (c.expires_at IS NULL OR c.expires_at >= current_date)) AS credentials_json
   FROM public.provider_profiles p
     LEFT JOIN public.user_profiles u ON p.user_id = u.id;

-- Admin: every row with every field.
CREATE OR REPLACE FUNCTION public.admin_list_credentials()
RETURNS SETOF public.professional_credentials
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_directory_admin() THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT * FROM public.professional_credentials ORDER BY updated_at DESC;
END;
$$;

-- Admin: add a check (p_id NULL) or record a new result for an existing one.
-- The previous result is kept in extra_data.history.
CREATE OR REPLACE FUNCTION public.admin_save_credential(
  p_id uuid, p_provider_id uuid, p_type text, p_license_number text, p_jurisdiction text,
  p_registry text, p_checked_what text, p_source_url text, p_status text,
  p_expires_at date, p_internal_note text)
RETURNS public.professional_credentials
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  old public.professional_credentials;
  r public.professional_credentials;
BEGIN
  IF NOT public.is_directory_admin() THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED') THEN
    RAISE EXCEPTION 'Unknown status';
  END IF;
  IF nullif(btrim(p_type), '') IS NULL THEN
    RAISE EXCEPTION 'Credential type is required';
  END IF;
  IF p_status IN ('VERIFIED', 'REJECTED')
     AND (nullif(btrim(p_registry), '') IS NULL OR nullif(btrim(p_checked_what), '') IS NULL) THEN
    RAISE EXCEPTION 'Say where you checked and what you checked';
  END IF;
  IF p_status = 'VERIFIED' AND (p_expires_at IS NULL OR p_expires_at < current_date) THEN
    RAISE EXCEPTION 'A verified credential needs a future recheck date';
  END IF;
  IF p_source_url IS NOT NULL AND p_source_url <> '' AND p_source_url !~* '^https://' THEN
    RAISE EXCEPTION 'Source link must start with https://';
  END IF;

  IF p_id IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.provider_profiles WHERE id = p_provider_id) THEN
      RAISE EXCEPTION 'Provider not found';
    END IF;
    INSERT INTO public.professional_credentials (provider_id, type, status)
    VALUES (p_provider_id, btrim(p_type), 'PENDING')
    RETURNING * INTO old;
  ELSE
    SELECT * INTO old FROM public.professional_credentials WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Credential not found'; END IF;
  END IF;

  UPDATE public.professional_credentials SET
    type = btrim(p_type),
    license_number = nullif(btrim(p_license_number), ''),
    jurisdiction = coalesce(nullif(btrim(p_jurisdiction), ''), 'ONTARIO'),
    registry = nullif(btrim(p_registry), ''),
    checked_what = nullif(btrim(p_checked_what), ''),
    source_url = nullif(btrim(p_source_url), ''),
    status = p_status,
    expires_at = p_expires_at,
    internal_note = nullif(btrim(p_internal_note), ''),
    reviewed_by = auth.uid(),
    reviewed_at = now(),
    verified_at = CASE WHEN p_status = 'VERIFIED' THEN now() END,
    extra_data = CASE WHEN p_id IS NULL THEN coalesce(old.extra_data, '{}'::jsonb)
      ELSE jsonb_set(coalesce(old.extra_data, '{}'::jsonb), '{history}',
        coalesce(old.extra_data->'history', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
          'status', old.status, 'registry', old.registry, 'checked_what', old.checked_what,
          'license_number', old.license_number, 'source_url', old.source_url,
          'expires_at', old.expires_at, 'reviewed_by', old.reviewed_by, 'reviewed_at', old.reviewed_at,
          'internal_note', old.internal_note)))
      END
  WHERE id = old.id
  RETURNING * INTO r;
  RETURN r;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_credentials() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_save_credential(uuid, uuid, text, text, text, text, text, text, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_credentials() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_credential(uuid, uuid, text, text, text, text, text, text, text, date, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

SELECT '完成：资质审核已就绪' AS result;
