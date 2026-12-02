-- Review rules (2026-12-02).
--
-- Who may write a review for a listing:
--   * ORDER  - the reviewer has an order for this listing, or
--   * CHAT   - the reviewer and the provider have both written in a JWD chat, or
--   * INVITE - the reviewer came through the provider's review QR code, which
--              carries a per-listing invite code.
-- Every review records which of these it came from, and the page shows it.
-- Reviews older than these rules are marked LEGACY.
--
-- Reviews are written only through submit_review(). Buyers can still read
-- everything and delete their own review; nobody edits a review in place.
--
-- Bean reward for a neighbor story: the same for any star rating, at most
-- once per reviewer per listing (deleting and posting again earns nothing),
-- and at most 3 rewarded reviews per reviewer per calendar month.
-- Safe to run again.

BEGIN;

-- 1. Where each review came from.
ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS source text;
UPDATE public.reviews SET source = 'LEGACY' WHERE source IS NULL;
ALTER TABLE public.reviews ALTER COLUMN source SET NOT NULL;
ALTER TABLE public.reviews DROP CONSTRAINT IF EXISTS reviews_source_check;
ALTER TABLE public.reviews ADD CONSTRAINT reviews_source_check
  CHECK (source IN ('ORDER', 'CHAT', 'INVITE', 'LEGACY'));

-- 2. Per-listing invite codes for the review QR code. No direct access.
CREATE TABLE IF NOT EXISTS public.review_invite_codes (
  listing_id uuid PRIMARY KEY REFERENCES public.listing_masters(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.review_invite_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.review_invite_codes FROM PUBLIC, anon, authenticated;

-- The listing's provider (or a directory admin) gets the code, made on first use.
CREATE OR REPLACE FUNCTION public.get_review_invite_code(p_listing_id uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_code text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.listing_masters m
    JOIN public.provider_profiles p ON p.id = m.provider_id
    WHERE m.id = p_listing_id AND (p.user_id = auth.uid() OR public.is_directory_admin())
  ) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  SELECT code INTO v_code FROM public.review_invite_codes WHERE listing_id = p_listing_id;
  IF v_code IS NULL THEN
    v_code := encode(extensions.gen_random_bytes(9), 'hex');
    INSERT INTO public.review_invite_codes (listing_id, code) VALUES (p_listing_id, v_code)
    ON CONFLICT (listing_id) DO NOTHING;
    SELECT code INTO v_code FROM public.review_invite_codes WHERE listing_id = p_listing_id;
  END IF;
  RETURN v_code;
END;
$$;

-- 3. Which ways the current user may review this listing. Used by the page
--    to explain, and by submit_review() to decide.
CREATE OR REPLACE FUNCTION public.review_eligibility(p_listing_id uuid, p_invite_code text DEFAULT NULL, p_order_id uuid DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_provider_user uuid;
BEGIN
  IF v_me IS NULL THEN RETURN 'LOGIN'; END IF;
  SELECT p.user_id INTO v_provider_user
  FROM public.listing_masters m JOIN public.provider_profiles p ON p.id = m.provider_id
  WHERE m.id = p_listing_id;
  IF NOT FOUND THEN RETURN 'NOT_FOUND'; END IF;
  IF v_provider_user = v_me THEN RETURN 'OWN'; END IF;

  IF p_order_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.orders o WHERE o.id = p_order_id AND o.buyer_id = v_me AND o.master_id = p_listing_id
  ) THEN RETURN 'ORDER'; END IF;

  IF v_provider_user IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE ((c.participant_a = v_me AND c.participant_b = v_provider_user)
        OR (c.participant_b = v_me AND c.participant_a = v_provider_user))
    AND EXISTS (SELECT 1 FROM public.messages x WHERE x.conversation_id = c.id AND x.sender_id = v_me AND NOT coalesce(x.is_recalled, false))
    AND EXISTS (SELECT 1 FROM public.messages x WHERE x.conversation_id = c.id AND x.sender_id = v_provider_user AND NOT coalesce(x.is_recalled, false))
  ) THEN RETURN 'CHAT'; END IF;

  IF nullif(btrim(p_invite_code), '') IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.review_invite_codes i WHERE i.listing_id = p_listing_id AND i.code = btrim(p_invite_code)
  ) THEN RETURN 'INVITE'; END IF;

  RETURN 'NOT_ELIGIBLE';
END;
$$;

-- 4. The only way to write a review.
CREATE OR REPLACE FUNCTION public.submit_review(
  p_listing_id uuid, p_rating int, p_dimensions jsonb, p_content text, p_media text[],
  p_is_neighbor_story boolean, p_invite_code text DEFAULT NULL, p_order_id uuid DEFAULT NULL)
RETURNS public.reviews
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_source text;
  v_provider uuid;
  v_media text[] := coalesce(p_media, ARRAY[]::text[]);
  v_dims jsonb := '{}'::jsonb;
  k text;
  r public.reviews;
BEGIN
  v_source := public.review_eligibility(p_listing_id, p_invite_code, p_order_id);
  IF v_source = 'LOGIN' THEN RAISE EXCEPTION 'Log in first' USING ERRCODE = '42501'; END IF;
  IF v_source = 'NOT_FOUND' THEN RAISE EXCEPTION 'Listing not found'; END IF;
  IF v_source = 'OWN' THEN RAISE EXCEPTION 'You cannot review your own listing' USING ERRCODE = '42501'; END IF;
  IF v_source = 'NOT_ELIGIBLE' THEN RAISE EXCEPTION 'NOT_ELIGIBLE' USING ERRCODE = '42501'; END IF;

  IF p_rating IS NULL OR p_rating NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Rating must be 1 to 5'; END IF;
  IF char_length(btrim(coalesce(p_content, ''))) NOT BETWEEN 5 AND 2000 THEN
    RAISE EXCEPTION 'Review must be 5 to 2000 characters';
  END IF;
  IF cardinality(v_media) > 3 THEN RAISE EXCEPTION 'At most 3 photos'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_media) u
             WHERE u NOT LIKE 'https://fvjgmydkxklqclcyhuvl.supabase.co/storage/v1/object/public/review-media/%') THEN
    RAISE EXCEPTION 'Photos must be uploaded through JWD';
  END IF;
  FOREACH k IN ARRAY ARRAY['Quality', 'Communication', 'Value'] LOOP
    IF p_dimensions ? k AND jsonb_typeof(p_dimensions->k) = 'number'
       AND (p_dimensions->>k)::numeric BETWEEN 1 AND 5 THEN
      v_dims := v_dims || jsonb_build_object(k, round((p_dimensions->>k)::numeric));
    END IF;
  END LOOP;

  SELECT provider_id INTO v_provider FROM public.listing_masters WHERE id = p_listing_id;

  INSERT INTO public.reviews (order_id, listing_id, buyer_id, provider_id, rating, rating_dimensions,
                              content, media, is_neighbor_story, source)
  VALUES (CASE WHEN v_source = 'ORDER' THEN p_order_id END, p_listing_id, auth.uid(), v_provider,
          p_rating, v_dims, btrim(p_content), v_media, coalesce(p_is_neighbor_story, false), v_source)
  RETURNING * INTO r;
  RETURN r;
END;
$$;

REVOKE ALL ON FUNCTION public.get_review_invite_code(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_eligibility(uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_review(uuid, int, jsonb, text, text[], boolean, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_review_invite_code(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_eligibility(uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_review(uuid, int, jsonb, text, text[], boolean, text, uuid) TO authenticated;

-- 5. Direct table access: read, and delete your own review. No inserts or edits.
REVOKE INSERT, UPDATE, TRUNCATE, REFERENCES, TRIGGER ON public.reviews FROM PUBLIC, anon, authenticated;
REVOKE DELETE ON public.reviews FROM PUBLIC, anon;
DROP POLICY IF EXISTS "Buyers can manage own reviews" ON public.reviews;
DROP POLICY IF EXISTS "Buyers can delete own reviews" ON public.reviews;
CREATE POLICY "Buyers can delete own reviews" ON public.reviews
  FOR DELETE TO authenticated USING (auth.uid() = buyer_id);

-- 6. Providers reply only under reviews of their own listings.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.review_replies FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.review_replies FROM PUBLIC, anon;
DROP POLICY IF EXISTS "Providers can manage own replies" ON public.review_replies;
CREATE POLICY "Providers can manage own replies" ON public.review_replies
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.provider_profiles p WHERE p.id = review_replies.provider_id AND p.user_id = auth.uid()))
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.provider_profiles p WHERE p.id = review_replies.provider_id AND p.user_id = auth.uid())
    AND EXISTS (SELECT 1 FROM public.reviews rv WHERE rv.id = review_replies.review_id AND rv.provider_id = review_replies.provider_id));

REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.review_reactions FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.review_reactions FROM PUBLIC, anon;

-- 7. Bean reward.
CREATE OR REPLACE FUNCTION public.process_review_bean_reward()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_reward int;
  v_month_start timestamptz := date_trunc('month', now() AT TIME ZONE 'America/Toronto') AT TIME ZONE 'America/Toronto';
BEGIN
  IF NOT NEW.is_neighbor_story OR NEW.source = 'LEGACY' OR NEW.buyer_id IS NULL THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('review_reward:' || NEW.buyer_id::text));
  IF EXISTS (SELECT 1 FROM public.bean_transactions b
             WHERE b.user_id = NEW.buyer_id AND b.type = 'REVIEW' AND b.metadata->>'listing_id' = NEW.listing_id::text) THEN
    RETURN NEW;
  END IF;
  IF (SELECT count(*) FROM public.bean_transactions b
      WHERE b.user_id = NEW.buyer_id AND b.type = 'REVIEW' AND b.created_at >= v_month_start) >= 3 THEN
    RETURN NEW;
  END IF;
  v_reward := public.get_bean_rule_amount('REVIEW_REWARD');
  IF v_reward > 0 THEN
    PERFORM public.record_bean_transaction(NEW.buyer_id, v_reward, 'REVIEW',
      '发布邻里故事奖励', 'Neighbor Story reward', NEW.order_id,
      jsonb_build_object('listing_id', NEW.listing_id, 'review_id', NEW.id));
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.update_listing_rating() SET search_path = '';

-- 8. Listings that show a rating with no reviews behind it.
UPDATE public.listing_masters m SET rating = 0
WHERE coalesce(m.review_count, 0) = 0 AND coalesce(m.rating, 0) <> 0
  AND NOT EXISTS (SELECT 1 FROM public.reviews r WHERE r.listing_id = m.id);

NOTIFY pgrst, 'reload schema';

COMMIT;

SELECT '完成：点评规则已就绪' AS result;
