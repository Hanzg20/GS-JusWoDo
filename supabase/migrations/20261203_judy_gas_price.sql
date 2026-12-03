-- Gas price heads-up posted as Judy (the user's own account), 2026-12-03.
-- Source: CTV News Ottawa + Canadians for Affordable Energy (Dan McTeague) forecasts. Stamped 已过期 after Friday.
BEGIN;
INSERT INTO public.community_posts (id, author_id, post_type, title, content, images, tags, node_id, status, is_pinned, is_fact, expires_at)
VALUES
('5e1a0002-2026-4c12-8d02-000000000003', 'a72cd6c1-256f-4e96-9940-51abc6e5660f', 'NOTICE',
 '⛽ 油价又涨了！明天还要涨，赶紧去加满',
 $t$据油价分析师 Dan McTeague 预测，渥太华普通汽油今天（12 月 3 日，周四）每升涨约 6 分，到 1.55 元左右，重新回到 1.50 元以上；柴油到 2.19 元左右。周五可能再涨 2–3 分。

原因是波斯湾局势再度紧张，国际油价上涨。11 月油价跌了一整个月，这是几周来第一次涨。

明天还要涨，今天能加的先加满吧。各加油站实际价格会有差别，以站上标价为准。

EN: Ottawa gas is forecast to rise about 6¢/L today (Thu, Dec 3) to around $1.55, with another 2–3¢ possible on Friday, due to renewed tension in the Persian Gulf. (Forecast by Dan McTeague, Canadians for Affordable Energy.)$t$,
 ARRAY['https://images.unsplash.com/photo-1713663825636-912ad55706ca?w=800&auto=format&fit=crop&q=60'],
 ARRAY['油价','汽车'], NULL, 'ACTIVE', false, false, '2026-12-04 23:59:00 America/Toronto')
ON CONFLICT (id) DO NOTHING;
COMMIT;
-- 2026-12-03 later: title changed to '⛽ 油价又涨了！明天还要涨，赶紧去加满' and content rewritten as HTML with two source links
-- (CTV News Ottawa, Canadians for Affordable Energy) via scratchpad dbrun/gassrc.mjs.
