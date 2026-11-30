-- Merchant directory (商家名录): account-free listings + owner claim flow.
--
-- Why not provider_profiles: it is publicly readable even when INACTIVE (so
-- it can't hold drafts), and chat goes to provider.user_id (so a placeholder
-- account would silently swallow customers' messages). Directory entries
-- show only contact details approved for publication; chat becomes
-- available once the owner claims the entry with their own provider account.
--
-- This file contains NO merchant data. Data is loaded separately into
-- merchant_import_candidates, which only SUPER_ADMIN can read.
-- Safe to re-run.

BEGIN;

CREATE OR REPLACE FUNCTION public.is_directory_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid() AND 'SUPER_ADMIN' = ANY(up.roles)
  );
$$;
REVOKE ALL ON FUNCTION public.is_directory_admin() FROM PUBLIC;
-- anon needs EXECUTE (it just gets false): the storage policies below call it,
-- and without it every anonymous storage read on the site would error.
GRANT EXECUTE ON FUNCTION public.is_directory_admin() TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Private review queue
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.merchant_import_candidates (
  source_key text PRIMARY KEY,
  slide integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('MERCHANT','PROFESSIONAL','COMMUNITY')),
  name_zh text NOT NULL,
  name_en text,
  contact_person text,
  category_id text,
  suggested_category text,
  services text,
  phones jsonb NOT NULL DEFAULT '[]',
  emails jsonb NOT NULL DEFAULT '[]',
  websites jsonb NOT NULL DEFAULT '[]',
  wechat_ids jsonb NOT NULL DEFAULT '[]',
  addresses jsonb NOT NULL DEFAULT '[]',
  credential_to_verify text,
  review_notes text,
  import_action text NOT NULL CHECK (import_action IN ('NEW','MERGE_EXISTING')),
  existing_provider_id uuid,
  consent_status text NOT NULL DEFAULT 'PENDING' CHECK (consent_status IN ('PENDING','GRANTED','DECLINED')),
  consent_at timestamptz,
  consent_note text,
  credential_status text NOT NULL DEFAULT 'PENDING' CHECK (credential_status IN ('PENDING','VERIFIED','NOT_REQUIRED','FAILED')),
  approved_public_contact jsonb,
  published_provider_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.merchant_import_candidates
  ADD COLUMN IF NOT EXISTS directory_category text,
  ADD COLUMN IF NOT EXISTS services_en text,
  ADD COLUMN IF NOT EXISTS public_contact_person text,
  ADD COLUMN IF NOT EXISTS credential_note text,
  ADD COLUMN IF NOT EXISTS images jsonb NOT NULL DEFAULT '[]';

ALTER TABLE public.merchant_import_candidates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.merchant_import_candidates FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.merchant_import_candidates TO authenticated;
GRANT UPDATE (consent_status, consent_note, credential_status, credential_note)
  ON public.merchant_import_candidates TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.merchant_import_candidates TO service_role;

DROP POLICY IF EXISTS "Directory admins read candidates" ON public.merchant_import_candidates;
CREATE POLICY "Directory admins read candidates" ON public.merchant_import_candidates
  FOR SELECT TO authenticated USING (public.is_directory_admin());
DROP POLICY IF EXISTS "Directory admins review candidates" ON public.merchant_import_candidates;
CREATE POLICY "Directory admins review candidates" ON public.merchant_import_candidates
  FOR UPDATE TO authenticated
  USING (public.is_directory_admin()) WITH CHECK (public.is_directory_admin());

-- ---------------------------------------------------------------------------
-- 2. Public entries. Written only by the functions below.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.directory_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('MERCHANT','PROFESSIONAL','COMMUNITY')),
  category text NOT NULL,
  name_zh text NOT NULL,
  name_en text,
  contact_person text,
  services_zh text,
  services_en text,
  contact jsonb NOT NULL DEFAULT '{}',
  images jsonb NOT NULL DEFAULT '[]', -- object names in the directory-images bucket
  status text NOT NULL DEFAULT 'HIDDEN' CHECK (status IN ('PUBLISHED','HIDDEN')),
  claimed_provider_id uuid REFERENCES public.provider_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.directory_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.directory_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.directory_entries TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.directory_entries TO service_role;

DROP POLICY IF EXISTS "Published directory entries are public" ON public.directory_entries;
CREATE POLICY "Published directory entries are public" ON public.directory_entries
  FOR SELECT TO anon, authenticated USING (status = 'PUBLISHED');
DROP POLICY IF EXISTS "Directory admins read all entries" ON public.directory_entries;
CREATE POLICY "Directory admins read all entries" ON public.directory_entries
  FOR SELECT TO authenticated USING (public.is_directory_admin());

-- ---------------------------------------------------------------------------
-- 3. Claims. Users can only submit and read their own; admins decide.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.directory_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id uuid NOT NULL REFERENCES public.directory_entries(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  contact text NOT NULL CHECK (char_length(btrim(contact)) BETWEEN 5 AND 200),
  message text CHECK (char_length(message) <= 1000),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS directory_claims_one_pending
  ON public.directory_claims (entry_id, user_id) WHERE status = 'PENDING';

ALTER TABLE public.directory_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.directory_claims FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.directory_claims TO authenticated;
-- Column-level: status / reviewed_* / user_id can't be supplied by the client.
GRANT INSERT (entry_id, contact, message) ON public.directory_claims TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.directory_claims TO service_role;

DROP POLICY IF EXISTS "Users and admins read claims" ON public.directory_claims;
CREATE POLICY "Users and admins read claims" ON public.directory_claims
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_directory_admin());
DROP POLICY IF EXISTS "Providers submit claims" ON public.directory_claims;
CREATE POLICY "Providers submit claims" ON public.directory_claims
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND status = 'PENDING'
    AND EXISTS (SELECT 1 FROM public.provider_profiles p WHERE p.user_id = auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.directory_entries e
      WHERE e.id = entry_id AND e.status = 'PUBLISHED' AND e.claimed_provider_id IS NULL
    )
  );

-- ---------------------------------------------------------------------------
-- 4. Admin actions
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.publish_directory_candidate(p_source_key text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  c public.merchant_import_candidates%ROWTYPE;
  v_id uuid;
BEGIN
  IF NOT public.is_directory_admin() THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO c FROM public.merchant_import_candidates
  WHERE source_key = p_source_key FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Candidate not found'; END IF;
  IF c.import_action <> 'NEW' THEN RAISE EXCEPTION 'Already on the platform: merge it instead'; END IF;
  IF c.consent_status <> 'GRANTED' THEN RAISE EXCEPTION 'Consent not recorded'; END IF;
  IF c.credential_status NOT IN ('VERIFIED','NOT_REQUIRED') THEN
    RAISE EXCEPTION 'Credentials not cleared';
  END IF;
  IF c.directory_category IS NULL THEN RAISE EXCEPTION 'Category missing'; END IF;
  IF c.approved_public_contact IS NULL OR NOT (
       jsonb_array_length(COALESCE(c.approved_public_contact->'phones', '[]')) > 0
    OR jsonb_array_length(COALESCE(c.approved_public_contact->'emails', '[]')) > 0
    OR jsonb_array_length(COALESCE(c.approved_public_contact->'websites', '[]')) > 0
    OR jsonb_array_length(COALESCE(c.approved_public_contact->'wechat_ids', '[]')) > 0
    OR jsonb_array_length(COALESCE(c.approved_public_contact->'addresses', '[]')) > 0
  ) THEN
    RAISE EXCEPTION 'No approved public contact';
  END IF;

  -- Deliberately leaves claimed_provider_id alone, so re-publishing
  -- refreshed details never drops an owner's claim.
  INSERT INTO public.directory_entries AS e
    (source_key, kind, category, name_zh, name_en, contact_person,
     services_zh, services_en, contact, images, status)
  VALUES
    (c.source_key, c.kind, c.directory_category, c.name_zh, c.name_en, c.public_contact_person,
     c.services, c.services_en, c.approved_public_contact, c.images, 'PUBLISHED')
  ON CONFLICT (source_key) DO UPDATE SET
    kind = EXCLUDED.kind, category = EXCLUDED.category,
    name_zh = EXCLUDED.name_zh, name_en = EXCLUDED.name_en,
    contact_person = EXCLUDED.contact_person,
    services_zh = EXCLUDED.services_zh, services_en = EXCLUDED.services_en,
    contact = EXCLUDED.contact, images = EXCLUDED.images, status = 'PUBLISHED', updated_at = now()
  RETURNING e.id INTO v_id;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.hide_directory_entry(p_source_key text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_directory_admin() THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  UPDATE public.directory_entries SET status = 'HIDDEN', updated_at = now()
  WHERE source_key = p_source_key;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_directory_claim(p_claim_id uuid, p_approve boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_entry_id uuid;
  v_claim public.directory_claims%ROWTYPE;
  v_entry public.directory_entries%ROWTYPE;
  v_provider uuid;
BEGIN
  IF NOT public.is_directory_admin() THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  IF p_approve IS NULL THEN RAISE EXCEPTION 'Decision required'; END IF;

  SELECT entry_id INTO v_entry_id FROM public.directory_claims WHERE id = p_claim_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Claim not found'; END IF;
  -- Lock the entry first so two claims for it can't both be approved.
  SELECT * INTO v_entry FROM public.directory_entries WHERE id = v_entry_id FOR UPDATE;
  SELECT * INTO v_claim FROM public.directory_claims WHERE id = p_claim_id FOR UPDATE;
  IF v_claim.status IS DISTINCT FROM 'PENDING' THEN RAISE EXCEPTION 'Claim already reviewed'; END IF;

  IF p_approve THEN
    IF v_entry.status <> 'PUBLISHED' OR v_entry.claimed_provider_id IS NOT NULL THEN
      RAISE EXCEPTION 'Entry is hidden or already claimed';
    END IF;
    -- user_profiles.provider_profile_id is user-editable, so also require
    -- that the provider row really belongs to the claimant.
    SELECT p.id INTO v_provider
    FROM public.provider_profiles p
    LEFT JOIN public.user_profiles up ON up.id = p.user_id
    WHERE p.user_id = v_claim.user_id
    ORDER BY (p.id = up.provider_profile_id) DESC NULLS LAST, p.created_at DESC
    LIMIT 1;
    IF v_provider IS NULL THEN RAISE EXCEPTION 'Claimant has no provider profile'; END IF;

    UPDATE public.directory_entries
    SET claimed_provider_id = v_provider, updated_at = now() WHERE id = v_entry.id;
    UPDATE public.directory_claims
    SET status = 'REJECTED', reviewed_by = auth.uid(), reviewed_at = now()
    WHERE entry_id = v_entry.id AND status = 'PENDING' AND id <> p_claim_id;
  END IF;

  UPDATE public.directory_claims
  SET status = CASE WHEN p_approve THEN 'APPROVED' ELSE 'REJECTED' END,
      reviewed_by = auth.uid(), reviewed_at = now()
  WHERE id = p_claim_id;
END;
$$;

-- Undo for a claim approved by mistake.
CREATE OR REPLACE FUNCTION public.release_directory_claim(p_source_key text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT public.is_directory_admin() THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  UPDATE public.directory_entries
  SET claimed_provider_id = NULL, updated_at = now()
  WHERE source_key = p_source_key RETURNING id INTO v_id;
  UPDATE public.directory_claims
  SET status = 'REJECTED', reviewed_by = auth.uid(), reviewed_at = now()
  WHERE entry_id = v_id AND status = 'APPROVED';
END;
$$;

REVOKE ALL ON FUNCTION public.publish_directory_candidate(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.hide_directory_entry(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_directory_claim(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.release_directory_claim(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_directory_candidate(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hide_directory_entry(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_directory_claim(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.release_directory_claim(text) TO authenticated;

-- Withdrawn consent or a failed/reset credential check takes the entry
-- offline immediately. It never re-publishes by itself.
CREATE OR REPLACE FUNCTION public.hide_entry_when_not_cleared()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.consent_status <> 'GRANTED' OR NEW.credential_status NOT IN ('VERIFIED','NOT_REQUIRED') THEN
    UPDATE public.directory_entries SET status = 'HIDDEN', updated_at = now()
    WHERE source_key = NEW.source_key AND status = 'PUBLISHED';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.hide_entry_when_not_cleared() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS hide_entry_when_not_cleared ON public.merchant_import_candidates;
CREATE TRIGGER hide_entry_when_not_cleared
  AFTER UPDATE OF consent_status, credential_status ON public.merchant_import_candidates
  FOR EACH ROW EXECUTE FUNCTION public.hide_entry_when_not_cleared();

-- ---------------------------------------------------------------------------
-- 5. Images: private bucket, served through short-lived signed URLs, and only
--    for published entries.
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('directory-images', 'directory-images', false, 5242880, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Directory images: read published" ON storage.objects;
CREATE POLICY "Directory images: read published" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'directory-images'
    AND (
      public.is_directory_admin()
      OR EXISTS (
        SELECT 1 FROM public.directory_entries e
        WHERE e.status = 'PUBLISHED' AND e.images ? objects.name
      )
    )
  );
DROP POLICY IF EXISTS "Directory images: admin insert" ON storage.objects;
CREATE POLICY "Directory images: admin insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'directory-images' AND public.is_directory_admin());
DROP POLICY IF EXISTS "Directory images: admin update" ON storage.objects;
CREATE POLICY "Directory images: admin update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'directory-images' AND public.is_directory_admin())
  WITH CHECK (bucket_id = 'directory-images' AND public.is_directory_admin());
DROP POLICY IF EXISTS "Directory images: admin delete" ON storage.objects;
CREATE POLICY "Directory images: admin delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'directory-images' AND public.is_directory_admin());

-- Permissive policies are OR'ed, so a broad one elsewhere could expose this
-- bucket. These RESTRICTIVE ones are AND'ed with everything else. They are
-- always true for other buckets, so nothing else on the site changes.
DROP POLICY IF EXISTS "Directory images: restrict read" ON storage.objects;
CREATE POLICY "Directory images: restrict read" ON storage.objects
  AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (
    bucket_id <> 'directory-images'
    OR public.is_directory_admin()
    OR EXISTS (
      SELECT 1 FROM public.directory_entries e
      WHERE e.status = 'PUBLISHED' AND e.images ? objects.name
    )
  );
DROP POLICY IF EXISTS "Directory images: restrict insert" ON storage.objects;
CREATE POLICY "Directory images: restrict insert" ON storage.objects
  AS RESTRICTIVE FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id <> 'directory-images' OR public.is_directory_admin());
DROP POLICY IF EXISTS "Directory images: restrict update" ON storage.objects;
CREATE POLICY "Directory images: restrict update" ON storage.objects
  AS RESTRICTIVE FOR UPDATE TO anon, authenticated
  USING (bucket_id <> 'directory-images' OR public.is_directory_admin())
  WITH CHECK (bucket_id <> 'directory-images' OR public.is_directory_admin());
DROP POLICY IF EXISTS "Directory images: restrict delete" ON storage.objects;
CREATE POLICY "Directory images: restrict delete" ON storage.objects
  AS RESTRICTIVE FOR DELETE TO anon, authenticated
  USING (bucket_id <> 'directory-images' OR public.is_directory_admin());

COMMIT;

NOTIFY pgrst, 'reload schema';
