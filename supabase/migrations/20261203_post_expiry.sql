-- "已过期" stamp for 邻里圈 posts (2026-12-03).
-- expires_at: when set and in the past, the post shows an 已过期 stamp. It is still visible.
-- Authors can already update their own rows (policy "Authors can manage own posts").
-- set_post_expired() also lets admins mark any post expired, or undo it.
BEGIN;

ALTER TABLE public.community_posts ADD COLUMN IF NOT EXISTS expires_at timestamptz;

CREATE OR REPLACE FUNCTION public.set_post_expired(p_post_id uuid, p_expired boolean)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_author uuid;
  v_at timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not signed in';
  END IF;
  SELECT author_id INTO v_author FROM public.community_posts WHERE id = p_post_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'post not found';
  END IF;
  IF v_author IS DISTINCT FROM auth.uid() AND NOT public.is_directory_admin() THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  UPDATE public.community_posts
     SET expires_at = CASE WHEN p_expired THEN now() ELSE NULL END
   WHERE id = p_post_id
  RETURNING expires_at INTO v_at;
  RETURN v_at;
END;
$$;

REVOKE ALL ON FUNCTION public.set_post_expired(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_post_expired(uuid, boolean) TO authenticated;

-- Already over.
UPDATE public.community_posts SET expires_at = now() WHERE id IN (
  '5c882dee-2d40-48a3-853f-7bfa508e5a31', -- Kanata 农夫市集 / Carp Fair (Sep–Oct)
  '6df2b605-dda9-48d4-b5f8-ba032f4a020b', -- OC Transpo 开学校车 (Sep)
  '4bbfd35a-ed17-43ff-a0a1-4a64db6fd6ea', -- Kanata 水上乐园审批投票 (Sep 9)
  '6cd082c5-ede2-426f-8354-20770f772015'  -- 西康武博士投票 (Oct election)
) AND expires_at IS NULL;

-- This weekend's events: stamp after they end (Ottawa time).
UPDATE public.community_posts SET expires_at = '2026-12-06 16:30:00 America/Toronto' WHERE id = '8fecc4c5-ec54-4e5d-bcb2-58f3a91be813';
UPDATE public.community_posts SET expires_at = '2026-12-06 17:00:00 America/Toronto' WHERE id = '5e1a0002-2026-4c12-8d02-000000000001';
UPDATE public.community_posts SET expires_at = '2026-12-06 16:00:00 America/Toronto' WHERE id = '5e1a0002-2026-4c12-8d02-000000000002';

COMMIT;
