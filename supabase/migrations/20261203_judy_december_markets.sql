-- Two local December events posted as Judy (the user's own account), 2026-12-03.
-- Dates/addresses checked against Ottawa Tourism event pages. Images: Unsplash (free licence), checked by eye.
BEGIN;
INSERT INTO public.community_posts (id, author_id, post_type, title, content, images, tags, node_id, status, is_pinned, is_fact)
VALUES
('5e1a0002-2026-4c12-8d02-000000000001', 'a72cd6c1-256f-4e96-9940-51abc6e5660f', 'ACTION',
 '613Christmas 圣诞市集｜12月5–6日 卡尔顿大学，免费入场',
 $t$周末逛市集，挑点圣诞礼物 🎄

📅 12 月 5 日（周六）上午 10 点 – 下午 5 点
📅 12 月 6 日（周日）上午 10 点 – 下午 4 点
📍 Carleton University Fieldhouse（85 University Road）
🎟️ 免费入场（停车需付费）

本地手作、设计小店和美食摊位都有，适合一家人周末去逛逛。

EN: 613Christmas holiday market, Dec 5 (10 am–5 pm) and Dec 6 (10 am–4 pm) at Carleton University Fieldhouse, 85 University Road. Free admission; paid parking.$t$,
 ARRAY['https://images.unsplash.com/photo-1765044203136-fa42c59771ff?w=800&auto=format&fit=crop&q=60'],
 ARRAY['活动'], NULL, 'ACTIVE', false, false),
('5e1a0002-2026-4c12-8d02-000000000002', 'a72cd6c1-256f-4e96-9940-51abc6e5660f', 'ACTION',
 'Watson''s Mill 圣诞手作市集｜12月5–6日 Manotick',
 $t$在百年老磨坊里逛圣诞市集 🏡

📅 12 月 5–6 日（周末）上午 10 点 – 下午 4 点
📍 Watson's Mill（5525 Dickinson Street, Manotick）

三十多家手作摊位，分布在老磨坊周边几栋历史建筑里。老磨坊里没有暖气，记得穿暖和点。逛完还可以在 Manotick 小镇走走。

EN: Christmas craft market at historic Watson's Mill, 5525 Dickinson St, Manotick — Dec 5–6, 10 am–4 pm. The mill is unheated, so dress warmly.$t$,
 ARRAY['https://images.unsplash.com/photo-1766933330352-81ff095ad04a?w=800&auto=format&fit=crop&q=60'],
 ARRAY['活动'], NULL, 'ACTIVE', false, false)
ON CONFLICT (id) DO NOTHING;
COMMIT;
