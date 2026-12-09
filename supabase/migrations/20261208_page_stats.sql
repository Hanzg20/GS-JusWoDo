-- 2026-12-08 (user request): our own open/click counts for 邻里圈 notes,
-- services and merchant pages, as basic operations data (/admin/stats).
--
-- One row per visitor, per day, per thing, per action: a page opened ten
-- times by the same person on one day counts once. "visitor" is a random id
-- kept in the browser's localStorage, not a user id, name or IP. Logging is
-- open to everyone through log_page_event; reading is admin-only.
BEGIN;

CREATE TABLE IF NOT EXISTS public.page_events (
  id bigserial PRIMARY KEY,
  day date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Toronto')::date,
  kind text NOT NULL CHECK (kind IN ('post', 'listing', 'provider')),
  target_id uuid NOT NULL,
  action text NOT NULL DEFAULT 'view' CHECK (action IN ('view', 'chat', 'quote', 'share')),
  source text NOT NULL DEFAULT 'web' CHECK (source IN ('web', 'wechat', 'wechat_share', 'miniprogram')),
  visitor text NOT NULL CHECK (visitor ~ '^[a-z0-9]{8,40}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS page_events_once_a_day
  ON public.page_events (day, kind, target_id, action, visitor);
CREATE INDEX IF NOT EXISTS page_events_day ON public.page_events (day);
CREATE INDEX IF NOT EXISTS page_events_target ON public.page_events (kind, target_id);

ALTER TABLE public.page_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.page_events FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.log_page_event(
  p_kind text, p_target uuid, p_action text DEFAULT 'view',
  p_source text DEFAULT 'web', p_visitor text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_exists boolean;
BEGIN
  IF p_kind NOT IN ('post', 'listing', 'provider')
     OR coalesce(p_action, 'view') NOT IN ('view', 'chat', 'quote', 'share')
     OR p_target IS NULL
     OR p_visitor IS NULL OR p_visitor !~ '^[a-z0-9]{8,40}$' THEN
    RETURN;
  END IF;
  -- Flood cap: a runaway script cannot fill the table.
  IF (SELECT count(*) FROM public.page_events WHERE created_at > now() - interval '1 hour') >= 20000 THEN
    RETURN;
  END IF;
  -- Only things that exist.
  IF p_kind = 'post' THEN
    v_exists := EXISTS (SELECT 1 FROM public.community_posts WHERE id = p_target);
  ELSIF p_kind = 'listing' THEN
    v_exists := EXISTS (SELECT 1 FROM public.listing_masters WHERE id = p_target);
  ELSE
    v_exists := EXISTS (SELECT 1 FROM public.provider_profiles WHERE id = p_target);
  END IF;
  IF NOT v_exists THEN
    RETURN;
  END IF;
  INSERT INTO public.page_events (kind, target_id, action, source, visitor)
  VALUES (p_kind, p_target, coalesce(p_action, 'view'),
          CASE WHEN p_source IN ('web', 'wechat', 'wechat_share', 'miniprogram') THEN p_source ELSE 'web' END,
          p_visitor)
  ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.log_page_event(text, uuid, text, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.log_page_event(text, uuid, text, text, text) TO anon, authenticated;

-- Admin report for the last p_days days (Ottawa dates, today included).
CREATE OR REPLACE FUNCTION public.admin_page_stats(p_days int DEFAULT 7)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_from date := (now() AT TIME ZONE 'America/Toronto')::date - (greatest(1, least(coalesce(p_days, 7), 365)) - 1);
  v jsonb;
BEGIN
  IF NOT public.is_directory_admin() THEN
    RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE = '42501';
  END IF;

  WITH e AS (SELECT * FROM public.page_events WHERE day >= v_from),
  per AS (
    SELECT kind, target_id,
           count(*) FILTER (WHERE action = 'view') AS views,
           count(DISTINCT visitor) FILTER (WHERE action = 'view') AS people,
           count(*) FILTER (WHERE action = 'chat') AS chats,
           count(*) FILTER (WHERE action = 'quote') AS quotes,
           count(*) FILTER (WHERE action = 'share') AS shares,
           count(*) FILTER (WHERE action = 'view' AND source = 'wechat_share') AS from_share
    FROM e GROUP BY kind, target_id
  )
  SELECT jsonb_build_object(
    'from', v_from,
    'to', (now() AT TIME ZONE 'America/Toronto')::date,
    'totals', (SELECT jsonb_build_object(
        'views', count(*) FILTER (WHERE action = 'view'),
        'people', count(DISTINCT visitor),
        'chats', count(*) FILTER (WHERE action = 'chat'),
        'quotes', count(*) FILTER (WHERE action = 'quote'),
        'shares', count(*) FILTER (WHERE action = 'share')) FROM e),
    'by_day', coalesce((SELECT jsonb_agg(d ORDER BY d->>'day') FROM (
        SELECT jsonb_build_object('day', day,
          'views', count(*) FILTER (WHERE action = 'view'),
          'people', count(DISTINCT visitor),
          'contacts', count(*) FILTER (WHERE action IN ('chat', 'quote'))) AS d
        FROM e GROUP BY day) x), '[]'::jsonb),
    'by_source', coalesce((SELECT jsonb_object_agg(source, n) FROM (
        SELECT source, count(*) AS n FROM e WHERE action = 'view' GROUP BY source) x), '{}'::jsonb),
    'posts', coalesce((SELECT jsonb_agg(r ORDER BY (r->>'views')::int DESC, r->>'title') FROM (
        SELECT jsonb_build_object('id', p.target_id, 'title', coalesce(nullif(cp.title, ''), left(cp.content, 30)),
          'author', up.name, 'is_ai', cp.agent_client_id IS NOT NULL, 'created_at', cp.created_at,
          'views', p.views, 'people', p.people, 'shares', p.shares, 'from_share', p.from_share,
          'total_views', cp.view_count) AS r
        FROM per p JOIN public.community_posts cp ON cp.id = p.target_id
        LEFT JOIN public.user_profiles up ON up.id = cp.author_id
        WHERE p.kind = 'post' ORDER BY p.views DESC LIMIT 100) x), '[]'::jsonb),
    'listings', coalesce((SELECT jsonb_agg(r ORDER BY (r->>'views')::int DESC, r->>'title') FROM (
        SELECT jsonb_build_object('id', p.target_id, 'title', coalesce(nullif(lm.title_zh, ''), lm.title_en),
          'provider', coalesce(nullif(pp.business_name_zh, ''), pp.business_name_en), 'type', lm.type,
          'views', p.views, 'people', p.people, 'chats', p.chats, 'quotes', p.quotes, 'shares', p.shares,
          'from_share', p.from_share) AS r
        FROM per p JOIN public.listing_masters lm ON lm.id = p.target_id
        LEFT JOIN public.provider_profiles pp ON pp.id = lm.provider_id
        WHERE p.kind = 'listing' ORDER BY p.views DESC LIMIT 100) x), '[]'::jsonb),
    'providers', coalesce((SELECT jsonb_agg(r ORDER BY (r->>'views')::int DESC, r->>'name') FROM (
        SELECT jsonb_build_object('id', p.target_id, 'name', coalesce(nullif(pp.business_name_zh, ''), pp.business_name_en),
          'views', p.views, 'people', p.people, 'chats', p.chats) AS r
        FROM per p JOIN public.provider_profiles pp ON pp.id = p.target_id
        WHERE p.kind = 'provider' ORDER BY p.views DESC LIMIT 100) x), '[]'::jsonb)
  ) INTO v;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.admin_page_stats(int) FROM public;
GRANT EXECUTE ON FUNCTION public.admin_page_stats(int) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
