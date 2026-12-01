-- Everyday words that should find a category, e.g. 修车 or "car repair" for
-- 汽车保养维修. The app reads them from extra_data.synonyms (src/lib/searchNames.ts)
-- and works without them. Safe to run again.
--
-- Only add words for the whole category. A specialty (牙医, "dentist") would
-- bring up everyone in the category, whether or not they offer it.

UPDATE public.ref_codes r
SET extra_data = coalesce(r.extra_data, '{}'::jsonb) || jsonb_build_object('synonyms', to_jsonb(v.words))
FROM (VALUES
  ('1011000', ARRAY['装潢', '翻新', '家装', 'renovations', 'renovation contractor', 'remodeling']),
  ('1010400', ARRAY['修理工', '杂活', '零活', '家具组装', '组装家具', 'furniture assembly']),
  ('1020300', ARRAY['空调', '暖气', '暖通', '修空调', '修暖气', 'air conditioning', 'heating', 'furnace repair']),
  ('1020100', ARRAY['修电', '修电路', 'electrician']),
  ('1020200', ARRAY['水管工', '修水管', '漏水', '通下水道', 'plumber']),
  ('1020400', ARRAY['修家电', '家电修理', 'appliances']),
  ('1010100', ARRAY['保洁', '打扫', '家政', '大扫除', 'cleaner', 'house cleaning']),
  ('1010500', ARRAY['搬运', '搬家公司', 'mover']),
  ('1050100', ARRAY['扫雪', '除雪', 'snow removal', 'snow plowing']),
  ('1050200', ARRAY['园丁', '割草', '剪草', '草坪', 'lawn care', 'landscaping', 'gardening', 'gardener']),
  ('1050500', ARRAY['除虫', '灭虫', '杀虫', 'exterminator']),
  ('1020800', ARRAY['房贷', '按揭', 'home loan', 'mortgage broker']),
  ('1020900', ARRAY['投保', '保险经纪', 'insurance broker']),
  ('1020500', ARRAY['地产', '中介', '买房', '卖房', '房产中介', '地产经纪', 'realtor', 'real estate agent']),
  ('1021200', ARRAY['理财师', '财务规划', 'financial advisor', 'financial planning', 'investment']),
  ('1020700', ARRAY['律师', '律所', '律师楼', 'lawyer', 'attorney', 'law firm']),
  ('1021000', ARRAY['会计师', '税务', 'accountant', 'bookkeeping', 'taxes']),
  ('1021100', ARRAY['移民顾问', '签证', 'visa', 'immigration consultant']),
  ('1020600', ARRAY['美容院', 'beauty salon']),
  ('1030800', ARRAY['诊所', 'clinic', 'healthcare']),
  ('1030900', ARRAY['解压', 'wellness']),
  ('1030300', ARRAY['推拿', 'massage therapy']),
  ('1030400', ARRAY['私教', '健身教练', 'personal trainer']),
  ('1030700', ARRAY['兴趣班', '培训班', 'lessons']),
  ('1030200', ARRAY['补习', '补课', '家教']),
  ('1030500', ARRAY['托儿', '看孩子', '带孩子', 'babysitter', 'daycare', 'nanny']),
  ('1040700', ARRAY['饭店', '餐馆', '餐厅', 'restaurant']),
  ('1040800', ARRAY['派对布置', '婚礼布置', 'event decor', 'party decor']),
  ('1010700', ARRAY['私厨', '厨师', '做饭阿姨', 'personal chef']),
  ('1011100', ARRAY['丧葬', '殡仪', '身后事', 'funeral home']),
  ('1010900', ARRAY['修车', '汽修', '保养车', '车辆保养', 'car repair', 'auto repair', 'car maintenance', 'mechanic']),
  ('1060200', ARRAY['做网站', '建网站', '网站开发', '软件开发', 'web design', 'web development', 'software development']),
  ('1060500', ARRAY['刷卡机', '收款机', '收银机', 'payment terminal', 'card reader', 'card machine']),
  ('1060600', ARRAY['营销', '推广', '打广告', 'marketing'])
) AS v(code_id, words)
WHERE r.code_id = v.code_id AND r.type = 'CATEGORY';
