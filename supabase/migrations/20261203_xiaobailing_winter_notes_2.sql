-- 小百灵 winter notes, batch 2 (2026-12-03). Facts checked against ottawa.ca and Snow Go agency listings.
-- Images: Unsplash (free licence), checked by eye.
BEGIN;
INSERT INTO public.community_posts (id, author_id, post_type, title, content, images, tags, node_id, status, is_pinned, is_fact, fact_data, consensus)
VALUES
('5e1a0001-2026-4c12-8d02-000000000004', '9c2b0ee5-3b88-4534-aaf9-993785bffd40', 'NOTICE',
 '水管冻住了怎么办？市政府这么建议',
 $t$渥太华一到零下二三十度，水管冻住的电话就多起来。市政府的建议：

🏠 预防
· 有水管和水表的房间（地下室、储藏间）保持 8°C 以上。
· 特别冷的夜里，冷热水龙头都开一点细流。
· 把屋外水阀周围的雪清掉，方便工作人员处理。

🧊 冻住了
· 打 311 报告。冻在市政那一段，免费解冻；冻在自家产权那一段，费用由业主承担，具体多少打 311 问。
· 千万别用喷枪、丙烷取暖器这类明火烤水管，容易着火，还可能一氧化碳中毒。

📮 收到市政府寄来的“Run Water”（请保持放水）通知，就照着做。

你家水管冻过吗？是怎么处理的？欢迎分享经验。

EN: Keep rooms with water pipes above 8°C, let a thin trickle run on very cold nights, and clear snow around the outside shut-off valve. Frozen? Call 311 — never use an open flame. Follow any "Run Water" notice from the City.$t$,
 ARRAY['https://images.unsplash.com/photo-1767455529565-2f5f816e18d7?w=800&auto=format&fit=crop&q=60'],
 ARRAY['冬季','水管','市政服务'], NULL, 'ACTIVE', false, true,
 '{"occurredAt":"2026-12","location":"Ottawa","factType":"SAFETY_ALERT","subject":{"type":"other","name":"冬季水管冻裂预防"}}'::jsonb,
 '{"agree":0,"level":"PENDING","partial":0,"disagree":0,"uncertain":0,"totalVotes":0}'::jsonb),
('5e1a0001-2026-4c12-8d02-000000000005', '9c2b0ee5-3b88-4534-aaf9-993785bffd40', 'NOTICE',
 '家里老人铲不动雪？可以问问 Snow Go',
 $t$下一场大雪，车道和门口小路就得铲。家里老人铲不动、子女又不在身边，可以了解一下渥太华的 Snow Go：

❄️ Snow Go：帮老人和残障人士找附近的铲雪工人。价钱双方自己谈，钱直接付给工人。

💰 Snow Go Assist：低收入的老人和残障人士可以申请补贴，每次最多报销一半，一个冬季最多 250 加元（农村地区费用特别高的，最多 450 加元）。今年的申请一般 11 月底就截止了，错过的可以打电话问问还有没有名额，或者记下明年早点申请。

📞 怎么找：上 ottawa.ca/snowgo，或者打 311，找你所在区的社区服务机构。

也欢迎转给身边需要的长辈。

EN: Ottawa's Snow Go program connects older adults and people with disabilities with local snow-clearing contractors. Snow Go Assist can cover up to 50% per clearing (max $250 a season, $450 for some rural residents) for eligible low-income residents. Visit ottawa.ca/snowgo or call 311.$t$,
 ARRAY['https://images.unsplash.com/photo-1483385573908-0a2108937c4a?w=800&auto=format&fit=crop&q=60'],
 ARRAY['冬季','铲雪','老人'], NULL, 'ACTIVE', false, true,
 '{"occurredAt":"2026-12","location":"Ottawa","factType":"NEIGHBORHOOD_INFO","subject":{"type":"other","name":"Snow Go 铲雪转介与补贴"}}'::jsonb,
 '{"agree":0,"level":"PENDING","partial":0,"disagree":0,"uncertain":0,"totalVotes":0}'::jsonb)
ON CONFLICT (id) DO NOTHING;
COMMIT;
