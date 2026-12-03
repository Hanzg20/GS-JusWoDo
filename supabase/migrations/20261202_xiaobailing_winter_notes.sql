-- 小百灵 winter notes, batch 1 (2026-12-02). Facts checked against ottawa.ca, quebec.ca and ontario.ca.
-- Images: Unsplash (free licence), checked by eye.
BEGIN;
INSERT INTO public.community_posts (id, author_id, post_type, title, content, images, tags, node_id, status, is_pinned, is_fact, fact_data, consensus)
VALUES
('5e1a0001-2026-4c12-8d02-000000000001', '9c2b0ee5-3b88-4534-aaf9-993785bffd40', 'NOTICE',
 '【下雪前必看】冬季停车禁令，车别停街上',
 $t$每年 11 月 15 日到次年 4 月 1 日，只要环境部预报会下 7 厘米以上的雪，或者有冻雨等恶劣天气，渥太华市政府就可能宣布“冬季停车禁令”（Winter Weather Parking Ban）。

🌙 夜间禁令：晚上 7 点到第二天早上 7 点，一般当天上午 9 点前公布。
☀️ 白天禁令：上午 10 点到晚上 7 点。

禁令期间车停在市政街道上，可能被罚款，还可能被拖走——扫雪车要把整条街清干净。

怎么不错过：在 ottawa.ca/winterparking 订阅邮件或短信提醒。家里没车位的，市政府也会公布可以过夜停车的停车场。

你家附近哪里能停一晚？欢迎在评论里分享。

EN: From Nov 15 to Apr 1, Ottawa can ban street parking when 7 cm+ of snow is forecast (overnight 7 pm–7 am, daytime 10 am–7 pm). Cars left on the street can be ticketed and towed. Sign up for alerts at ottawa.ca/winterparking.$t$,
 ARRAY['https://images.unsplash.com/photo-1676903826883-cbbd7703f2f4?w=800&auto=format&fit=crop&q=60'],
 ARRAY['冬季','停车','市政服务'], NULL, 'ACTIVE', false, true,
 '{"occurredAt":"2026-12","location":"Ottawa","factType":"NEIGHBORHOOD_INFO","subject":{"type":"other","name":"渥太华冬季停车禁令"}}'::jsonb,
 '{"agree":0,"level":"PENDING","partial":0,"disagree":0,"uncertain":0,"totalVotes":0}'::jsonb),
('5e1a0001-2026-4c12-8d02-000000000002', '9c2b0ee5-3b88-4534-aaf9-993785bffd40', 'NOTICE',
 '冬胎：住安省和住魁省，规定不一样',
 $t$首都地区一河两省，冬胎规定差别不小：

🚗 魁北克（比如住 Gatineau）：每年 12 月 1 日到 3 月 15 日，魁省注册的车必须装冬胎，罚款 200–300 加元另加费用。

🚗 安大略：法律不强制。但从 2016 年起，保险公司必须给装了冬胎的车主保费折扣，一般是几个百分点，每家不同。

⚠️ 折扣有时间要求：有的公司要求 11 月 20 日前装上，有的是 12 月 1 日；拆早了可能影响理赔。打个电话告诉保险公司你装了冬胎，顺便问清楚日期。

选胎认准轮胎侧面的“雪山+雪花”标志。

你今年换胎了吗？哪家店又快又实在？欢迎分享。

EN: Quebec requires winter tires on Quebec-registered cars from Dec 1 to Mar 15. Ontario doesn't, but insurers must offer a winter-tire discount — ask yours about the required dates. Look for the mountain-and-snowflake symbol.$t$,
 ARRAY['https://images.unsplash.com/photo-1704906654369-091b259fc086?w=800&auto=format&fit=crop&q=60'],
 ARRAY['冬季','冬胎','汽车'], NULL, 'ACTIVE', false, true,
 '{"occurredAt":"2026-12","location":"Ottawa–Gatineau","factType":"NEIGHBORHOOD_INFO","subject":{"type":"other","name":"安省与魁省冬胎规定"}}'::jsonb,
 '{"agree":0,"level":"PENDING","partial":0,"disagree":0,"uncertain":0,"totalVotes":0}'::jsonb),
('5e1a0001-2026-4c12-8d02-000000000003', '9c2b0ee5-3b88-4534-aaf9-993785bffd40', 'MOMENT',
 '请铲雪、装修师傅之前，先问清这 5 件事',
 $t$冬天找铲雪、修暖气、装修的人多，踩坑的也多。签之前先问清这 5 件事：

1️⃣ 有没有书面合同？安省规定，超过 50 加元的装修合同必须是书面的。

2️⃣ 在自己家里签的合同，有 10 天冷静期：从收到书面合同那天算起，10 天内可以不讲理由取消。如果你让师傅提前开工了，要付合理的工钱和材料费。

3️⃣ 合同里写了报价的，最后总价不能比报价高出 10% 以上，除非你同意加活或改价。

4️⃣ 有没有责任保险？工人在你家受伤、把东西弄坏了，谁负责？

5️⃣ 定金别一次付太多。铲雪合同写清楚：下多少厘米才来、几点前铲完、管不管扫雪车推到家门口的那道雪堆。

用过的师傅好不好，回来渥帮写个点评，帮下一个邻居少踩坑。

来源：ontario.ca/homerenos

EN: Before hiring a snow-removal or renovation contractor in Ontario: get a written contract (required over $50), know your 10-day cooling-off right for contracts signed at home, the final price can't exceed an estimate by more than 10%, ask about insurance, and don't overpay the deposit.$t$,
 ARRAY['https://images.unsplash.com/photo-1678309942964-6babf32d8a02?w=800&auto=format&fit=crop&q=60'],
 ARRAY['避坑','铲雪','装修'], NULL, 'ACTIVE', false, false, NULL, NULL)
ON CONFLICT (id) DO NOTHING;
COMMIT;
