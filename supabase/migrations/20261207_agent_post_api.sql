-- Agent post API (2026-12-07). Lets an outside AI tool (Muse, Wix AI, ...)
-- ask what to post (agent_brief) and publish a 邻里圈 note directly
-- (agent_publish_post), as one of the official accounts listed in
-- agent_authors. User decision 2026-12-07: early on, AI posts go live
-- without review. Safeguards instead:
--   * one key per tool, stored only as a SHA-256 hash, revocable at once
--   * a daily post limit per key (Ottawa time)
--   * only accounts in agent_authors can be used (小百灵, and Judy, the
--     owner's own account, by the owner's choice)
--   * plain text only, image hosts allow-listed, sources required
--   * every post records agent_client_id; admins hide with the usual tools
--   * every call is logged in agent_calls
-- Called over PostgREST: POST /rest/v1/rpc/agent_brief and
-- /rest/v1/rpc/agent_publish_post with the public anon key, plus the agent
-- key in the body (p_key) or the X-JWD-Agent-Key header. Safe to run again.

BEGIN;

-- 1. Keys, accounts, topics, call log. No direct access for anyone.
CREATE TABLE IF NOT EXISTS public.agent_clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  key_hint text NOT NULL,
  daily_limit int NOT NULL DEFAULT 3 CHECK (daily_limit BETWEEN 1 AND 20),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.agent_authors (
  author_id uuid PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  persona text NOT NULL,
  is_active boolean NOT NULL DEFAULT true
);

-- Seasonal ideas the brief offers. month NULL = any month.
CREATE TABLE IF NOT EXISTS public.agent_topics (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  month int CHECK (month BETWEEN 1 AND 12),
  topic text NOT NULL,
  note text,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.agent_calls (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  client_id uuid REFERENCES public.agent_clients(id) ON DELETE SET NULL,
  fn text NOT NULL,
  ok boolean NOT NULL,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agent_calls_created_idx ON public.agent_calls (created_at DESC);

ALTER TABLE public.agent_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_authors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_calls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agent_clients, public.agent_authors, public.agent_topics, public.agent_calls FROM PUBLIC, anon, authenticated;

ALTER TABLE public.community_posts ADD COLUMN IF NOT EXISTS agent_client_id uuid REFERENCES public.agent_clients(id) ON DELETE SET NULL;

-- 2. Seed: 小百灵 and Judy at launch.
INSERT INTO public.agent_authors (author_id, persona) VALUES
('9c2b0ee5-3b88-4534-aaf9-993785bffd40',
 '小百灵：邻里圈的官方小编，渥太华本地华人社区的“热心邻居”。语气亲切、简洁、靠谱，像邻居群里最会整理消息的那个人；不夸张、不卖惨、不标题党。写本地实用消息：天气与出行、政府新规、安全提醒、生活小贴士。'),
-- Judy is the site owner's own account; the owner chose to open it (2026-12-07).
('a72cd6c1-256f-4e96-9940-51abc6e5660f',
 'Judy：爱逛爱玩的渥太华本地居民，“旅行达人，每天都有不一样风景”。口吻随性、热情，像朋友圈里分享好去处的朋友。写本地活动与好去处：市集、演出、节庆、亲子活动、免费活动、油价和日常省钱提醒；活动必须写清日期、时间、地点、是否收费。')
ON CONFLICT (author_id) DO NOTHING;

INSERT INTO public.agent_topics (month, topic, note)
SELECT * FROM (VALUES
  (12, '大雪与铲雪', '停车禁令、铲雪合同注意事项、屋顶积雪'),
  (12, '圣诞与新年活动', '本地市集、灯会、免费活动，写清时间地点和是否收费'),
  (12, '冬季出行', '冬胎、路况、OC Transpo 节假日时刻'),
  (12, '年底理财与报税准备', 'RRSP/TFSA 截止日期、捐款收据，只讲官方规则，不做个人投资建议'),
  (1, '报税季准备', 'CRA 时间表、需要准备的单据'),
  (1, '冬季取暖与安全', '一氧化碳报警器、水管防冻、取暖补贴'),
  (2, '冬季活动', 'Winterlude、运河滑冰开放情况'),
  (3, '报税与春季准备', '报税截止、春季路面坑洞报修'),
  (NULL, '新移民实用信息', '健康卡、驾照、银行开户等官方流程'),
  (NULL, '防骗提醒', '本地常见骗局，引用警方或政府的公开信息')
) AS v(month, topic, note)
WHERE NOT EXISTS (SELECT 1 FROM public.agent_topics);

-- 3. Key check. Key from p_key, else the X-JWD-Agent-Key header.
CREATE OR REPLACE FUNCTION public.agent_resolve_client(p_key text)
RETURNS public.agent_clients
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_key text := nullif(btrim(coalesce(p_key, '')), '');
  r public.agent_clients;
BEGIN
  IF v_key IS NULL THEN
    BEGIN
      v_key := nullif(btrim(coalesce(current_setting('request.headers', true)::jsonb->>'x-jwd-agent-key', '')), '');
    EXCEPTION WHEN others THEN v_key := NULL;
    END;
  END IF;
  IF v_key IS NULL THEN RAISE EXCEPTION 'AGENT_KEY_MISSING' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.agent_clients
  WHERE key_hash = encode(extensions.digest(v_key, 'sha256'), 'hex') AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'AGENT_KEY_INVALID' USING ERRCODE = '42501'; END IF;
  UPDATE public.agent_clients SET last_used_at = now() WHERE id = r.id;
  RETURN r;
END;
$$;

CREATE OR REPLACE FUNCTION public.agent_posts_today(p_client uuid)
RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT count(*)::int FROM public.community_posts
  WHERE agent_client_id = p_client
    AND (created_at AT TIME ZONE 'America/Toronto')::date = (now() AT TIME ZONE 'America/Toronto')::date;
$$;

-- 4. The brief: everything an AI needs to pick and write today's note.
CREATE OR REPLACE FUNCTION public.agent_brief(p_key text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  c public.agent_clients;
  v_today date := (now() AT TIME ZONE 'America/Toronto')::date;
  v_used int;
  out jsonb;
BEGIN
  c := public.agent_resolve_client(p_key);
  v_used := public.agent_posts_today(c.id);

  out := jsonb_build_object(
    'today', v_today,
    'timezone', 'America/Toronto',
    'site', 'https://justwedo.com',
    'quota', jsonb_build_object('daily_limit', c.daily_limit, 'used_today', v_used, 'left_today', greatest(c.daily_limit - v_used, 0)),
    'authors', coalesce((
      SELECT jsonb_agg(jsonb_build_object('author_id', a.author_id, 'name', u.name, 'persona', a.persona))
      FROM public.agent_authors a JOIN public.user_profiles u ON u.id = a.author_id WHERE a.is_active), '[]'::jsonb),
    'topic_ideas', coalesce((
      SELECT jsonb_agg(jsonb_build_object('topic', t.topic, 'note', t.note) ORDER BY t.month NULLS LAST, t.id)
      FROM public.agent_topics t
      WHERE t.is_active AND (t.month IS NULL OR t.month = extract(month FROM v_today)::int
                             OR t.month = extract(month FROM v_today + 20)::int)), '[]'::jsonb),
    'neighbours_searched_but_found_nothing', coalesce((
      SELECT jsonb_agg(jsonb_build_object('query', s.query, 'times', s.n))
      FROM (SELECT query, count(*) n FROM public.search_misses
            WHERE created_at > now() - interval '30 days' GROUP BY query ORDER BY count(*) DESC LIMIT 15) s), '[]'::jsonb),
    'recent_titles_do_not_repeat', coalesce((
      SELECT jsonb_agg(p.title ORDER BY p.created_at DESC)
      FROM (SELECT title, created_at FROM public.community_posts
            WHERE status = 'ACTIVE' AND title IS NOT NULL AND created_at > now() - interval '45 days'
            ORDER BY created_at DESC LIMIT 40) p), '[]'::jsonb),
    'rules', jsonb_build_object(
      'audience', '渥太华—加蒂诺的华人邻居，也有说英文的本地居民。正文以中文为主，最后可加一行简短英文摘要（以 EN: 开头）。',
      'what_is_valuable', jsonb_build_array(
        '和渥太华本地有关、今天或近期用得上的实用信息',
        '有明确的官方或权威来源（市政府、省/联邦政府、警方、主流媒体）',
        '告诉读者具体该做什么，而不只是转述新闻'),
      'never', jsonb_build_array(
        '整篇转载或逐句翻译别人的文章：必须用自己的话重写',
        '编造数字、日期、引语或来源；网上说法不一致时写“多名”“近期”这类保守说法',
        '标题党、夸张、制造恐慌',
        '个人投资、医疗、法律建议',
        '给渥帮打广告：每篇帖子页底部会自动加渥帮引流，正文不用写',
        '政治立场、宗教、对具体个人的负面评价',
        'HTML 或 Markdown 标记：只发纯文本'),
      'title', jsonb_build_object('max_chars', 24, 'tip', '把最有用的信息放在前面，例如「托运行李先拍照｜Pearson机场换标签运毒案」。分享到朋友圈时超过 24 字会被截断。'),
      'content', jsonb_build_object(
        'min_chars', 150, 'max_chars', 1500,
        'format', '纯文本，段落之间空一行。可以用 emoji 开头的小标题，例如：🧳 发生了什么 / 🏠 和渥太华有关吗 / ✅ 你可以这样做。',
        'ending', '可以用一句轻松的互动问题收尾，例如邀请邻居在评论区分享经验。'),
      'sources', '每篇必须提供 1–5 个来源（来源名称和链接，放在 sources 字段）。正文最后写一行「参考来源：机构或媒体名称」，不要在正文里贴链接。',
      'post_types', jsonb_build_object(
        'NOTICE', '实用消息、提醒、新规（默认）',
        'MOMENT', '轻松的本地生活分享'),
      'fact_types', jsonb_build_object(
        'NEIGHBORHOOD_INFO', '一般社区信息（默认）',
        'SAFETY_ALERT', '安全提醒：诈骗、天气警报、召回等')),
    'images', jsonb_build_object(
      'required', '至少 1 张，最多 4 张；第一张是封面',
      'cover', '场景图、示意图或信息图，不要单人头像或人物大头照',
      'allowed_hosts', jsonb_build_array('images.unsplash.com', 'justwedo.com', 'fvjgmydkxklqclcyhuvl.supabase.co'),
      'tip', 'Unsplash 图片用 images.unsplash.com 的直链，可带 ?w=1200&q=75。图片要和内容真正相关，不要放有文字水印或品牌标志的图。'),
    'how_to_publish', jsonb_build_object(
      'endpoint', 'POST https://fvjgmydkxklqclcyhuvl.supabase.co/rest/v1/rpc/agent_publish_post',
      'body', jsonb_build_object(
        'p_key', '你的 agent key（也可以放在 X-JWD-Agent-Key 请求头）',
        'p_author_id', 'authors 里的 author_id',
        'p_title', '标题',
        'p_content', '正文（纯文本）',
        'p_images', '["https://images.unsplash.com/..."]',
        'p_sources', '[{"name":"City of Ottawa","url":"https://ottawa.ca/..."}]',
        'p_tags', '["出行","冬季"]（最多 5 个）',
        'p_post_type', 'NOTICE 或 MOMENT',
        'p_fact_type', 'NEIGHBORHOOD_INFO 或 SAFETY_ALERT（NOTICE 才需要）'))
  );

  INSERT INTO public.agent_calls (client_id, fn, ok) VALUES (c.id, 'brief', true);
  RETURN out;
END;
$$;

-- 5. Publish. Checks everything, then posts as the chosen official account.
CREATE OR REPLACE FUNCTION public.agent_publish_post(
  p_title text, p_content text, p_images text[], p_sources jsonb,
  p_author_id uuid DEFAULT NULL, p_tags text[] DEFAULT NULL,
  p_post_type text DEFAULT 'NOTICE', p_fact_type text DEFAULT 'NEIGHBORHOOD_INFO',
  p_key text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  c public.agent_clients;
  v_author uuid;
  v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  v_content text := btrim(replace(coalesce(p_content, ''), E'\r\n', E'\n'));
  v_images text[] := coalesce(p_images, ARRAY[]::text[]);
  v_tags text[];
  v_type text := upper(coalesce(nullif(btrim(p_post_type), ''), 'NOTICE'));
  v_fact text := upper(coalesce(nullif(btrim(p_fact_type), ''), 'NEIGHBORHOOD_INFO'));
  v_errors text[] := ARRAY[]::text[];
  v_id uuid;
  i text;
BEGIN
  c := public.agent_resolve_client(p_key);

  -- Author: must be an active official account; default when only one exists.
  IF p_author_id IS NULL THEN
    SELECT CASE WHEN count(*) = 1 THEN min(author_id::text)::uuid END INTO v_author FROM public.agent_authors WHERE is_active;
  ELSE
    SELECT author_id INTO v_author FROM public.agent_authors WHERE author_id = p_author_id AND is_active;
  END IF;
  IF v_author IS NULL THEN v_errors := array_append(v_errors, 'p_author_id must be one of the authors in agent_brief'); END IF;

  IF char_length(v_title) NOT BETWEEN 4 AND 24 THEN v_errors := array_append(v_errors, 'p_title must be 4 to 24 characters'); END IF;
  IF char_length(v_content) NOT BETWEEN 150 AND 1500 THEN v_errors := array_append(v_errors, 'p_content must be 150 to 1500 characters'); END IF;
  IF v_title ~ '<[A-Za-z/!]' OR v_content ~ '<[A-Za-z/!]' THEN v_errors := array_append(v_errors, 'plain text only: no HTML'); END IF;
  IF v_content ~* '(justwedo|渥帮)' THEN v_errors := array_append(v_errors, 'do not mention 渥帮/JustWeDo in the post: the page adds its own footer'); END IF;

  IF cardinality(v_images) NOT BETWEEN 1 AND 4 THEN v_errors := array_append(v_errors, 'p_images must have 1 to 4 URLs'); END IF;
  FOREACH i IN ARRAY v_images LOOP
    IF i !~ '^https://(images\.unsplash\.com|justwedo\.com|fvjgmydkxklqclcyhuvl\.supabase\.co/storage/v1/object/public)/' THEN
      v_errors := array_append(v_errors, ('image host not allowed: ' || left(i, 80)));
    END IF;
  END LOOP;

  IF p_sources IS NULL OR jsonb_typeof(p_sources) <> 'array' OR jsonb_array_length(p_sources) NOT BETWEEN 1 AND 5
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_sources) s
                WHERE nullif(btrim(s->>'name'), '') IS NULL OR coalesce(s->>'url', '') !~ '^https?://') THEN
    v_errors := array_append(v_errors, 'p_sources must be 1 to 5 items like {"name":"...","url":"https://..."}');
  END IF;

  IF v_type NOT IN ('NOTICE', 'MOMENT') THEN v_errors := array_append(v_errors, 'p_post_type must be NOTICE or MOMENT'); END IF;
  IF v_type = 'NOTICE' AND v_fact NOT IN ('NEIGHBORHOOD_INFO', 'SAFETY_ALERT') THEN
    v_errors := array_append(v_errors, 'p_fact_type must be NEIGHBORHOOD_INFO or SAFETY_ALERT');
  END IF;

  SELECT coalesce(array_agg(t), ARRAY[]::text[]) INTO v_tags
  FROM (SELECT DISTINCT left(btrim(x), 12) t FROM unnest(coalesce(p_tags, ARRAY[]::text[])) x
        WHERE btrim(x) <> '' LIMIT 5) q;

  IF EXISTS (SELECT 1 FROM public.community_posts WHERE title = v_title AND created_at > now() - interval '45 days') THEN
    v_errors := array_append(v_errors, 'a post with this title already exists');
  END IF;
  IF public.agent_posts_today(c.id) >= c.daily_limit THEN
    v_errors := array_append(v_errors, ('daily limit reached (' || c.daily_limit || ' posts per day, Ottawa time)'));
  END IF;

  IF cardinality(v_errors) > 0 THEN
    INSERT INTO public.agent_calls (client_id, fn, ok, detail) VALUES (c.id, 'publish', false, array_to_string(v_errors, '; '));
    RETURN jsonb_build_object('ok', false, 'errors', to_jsonb(v_errors));
  END IF;

  INSERT INTO public.community_posts (author_id, post_type, title, content, images, tags, status, is_fact, fact_data, agent_client_id)
  VALUES (v_author, v_type, v_title, v_content, v_images, v_tags, 'ACTIVE', v_type = 'NOTICE',
          CASE WHEN v_type = 'NOTICE' THEN jsonb_build_object(
            'factType', v_fact, 'occurredAt', to_char(now() AT TIME ZONE 'America/Toronto', 'YYYY-MM-DD'),
            'location', 'Ottawa', 'sources', p_sources) END,
          c.id)
  RETURNING id INTO v_id;

  INSERT INTO public.agent_calls (client_id, fn, ok, detail) VALUES (c.id, 'publish', true, v_id::text);
  RETURN jsonb_build_object('ok', true, 'post_id', v_id, 'url', 'https://justwedo.com/community/' || v_id,
                            'left_today', c.daily_limit - public.agent_posts_today(c.id));
END;
$$;

-- 6. Admin: create (key shown once), list, switch on/off.
CREATE OR REPLACE FUNCTION public.admin_create_agent_client(p_name text, p_daily_limit int DEFAULT 3)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_key text;
  v_id uuid;
BEGIN
  IF NOT public.is_directory_admin() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501'; END IF;
  IF char_length(btrim(coalesce(p_name, ''))) NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'Name must be 1 to 40 characters'; END IF;
  v_key := 'jwd_agent_' || encode(extensions.gen_random_bytes(24), 'hex');
  INSERT INTO public.agent_clients (name, key_hash, key_hint, daily_limit, created_by)
  VALUES (btrim(p_name), encode(extensions.digest(v_key, 'sha256'), 'hex'), right(v_key, 4),
          greatest(1, least(coalesce(p_daily_limit, 3), 20)), auth.uid())
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'key', v_key);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_agent_clients()
RETURNS TABLE (id uuid, name text, key_hint text, daily_limit int, is_active boolean,
               created_at timestamptz, last_used_at timestamptz, posts_total bigint, posts_today int,
               last_error text, last_error_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_directory_admin() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT a.id, a.name, a.key_hint, a.daily_limit, a.is_active, a.created_at, a.last_used_at,
           (SELECT count(*) FROM public.community_posts p WHERE p.agent_client_id = a.id),
           public.agent_posts_today(a.id),
           e.detail, e.created_at
    FROM public.agent_clients a
    LEFT JOIN LATERAL (SELECT x.detail, x.created_at FROM public.agent_calls x
                       WHERE x.client_id = a.id AND NOT x.ok ORDER BY x.created_at DESC, x.id DESC LIMIT 1) e ON true
    ORDER BY a.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_agent_client(p_id uuid, p_active boolean, p_daily_limit int DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_directory_admin() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501'; END IF;
  UPDATE public.agent_clients
  SET is_active = coalesce(p_active, is_active),
      daily_limit = coalesce(greatest(1, least(p_daily_limit, 20)), daily_limit)
  WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.agent_resolve_client(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.agent_posts_today(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.agent_brief(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agent_brief(text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.agent_publish_post(text, text, text[], jsonb, uuid, text[], text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agent_publish_post(text, text, text[], jsonb, uuid, text[], text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_create_agent_client(text, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_agent_client(text, int) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_list_agent_clients() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_agent_clients() TO authenticated;
REVOKE ALL ON FUNCTION public.admin_set_agent_client(uuid, boolean, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_agent_client(uuid, boolean, int) TO authenticated;

COMMIT;
