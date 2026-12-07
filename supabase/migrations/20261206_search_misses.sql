-- 2026-12-06: record searches that found nothing, so staff can see what
-- neighbours look for that JWD doesn't have yet (which merchants to recruit).
-- Anyone (guests too) can log a miss through log_search_miss(); only
-- directory admins can read, through admin_search_misses(). No user id is
-- stored: the keyword is all we need. Safe to run again.
BEGIN;

CREATE TABLE IF NOT EXISTS public.search_misses (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  query text NOT NULL,
  page text,
  lang text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS search_misses_created_idx ON public.search_misses (created_at DESC);
ALTER TABLE public.search_misses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.search_misses FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.log_search_miss(p_query text, p_page text DEFAULT NULL, p_lang text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_q text := lower(regexp_replace(btrim(coalesce(p_query, '')), '\s+', ' ', 'g'));
BEGIN
  IF char_length(v_q) NOT BETWEEN 1 AND 60 THEN RETURN; END IF;
  -- Flood guard: a bot can't fill the table.
  IF (SELECT count(*) FROM public.search_misses WHERE created_at > now() - interval '1 hour') >= 500 THEN RETURN; END IF;
  INSERT INTO public.search_misses (query, page, lang)
  VALUES (v_q, left(p_page, 40), CASE WHEN p_lang IN ('zh', 'en') THEN p_lang END);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_search_misses(p_days int DEFAULT 30)
RETURNS TABLE (query text, times bigint, last_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_directory_admin() THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT s.query, count(*)::bigint, max(s.created_at)
    FROM public.search_misses s
    WHERE s.created_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)))
    GROUP BY s.query
    ORDER BY count(*) DESC, max(s.created_at) DESC
    LIMIT 200;
END;
$$;

REVOKE ALL ON FUNCTION public.log_search_miss(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_search_miss(text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_search_misses(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_search_misses(int) TO authenticated;

COMMIT;
