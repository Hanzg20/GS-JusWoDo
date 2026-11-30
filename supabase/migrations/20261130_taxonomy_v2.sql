-- Services taxonomy v2: 10 groups, 36 categories. Record of the category part
-- of the 2026-11-30 update, run by hand together with the listing changes
-- (those are merchant data, so they're kept outside the repo).
--
-- Deploy the frontend first (useShownRefCodes): the Mini Program reads the same
-- rows, and without it would show finance, legal and health groups whose
-- listings are all hidden there.
--
-- Codes never change when a category is renamed or moved. Use parent_id, not
-- the code's prefix, to find its group.

INSERT INTO public.ref_codes (code_id, parent_id, type, zh_name, en_name, sort_order, is_active, extra_data) VALUES
  ('1070000', 'PILLAR_SERVICE', 'INDUSTRY', '装修维修', 'Home Improvement & Repair', 1, true, '{}'::jsonb),
  ('1010000', 'PILLAR_SERVICE', 'INDUSTRY', '居家宠物', 'Home & Pets', 2, true, '{}'::jsonb),
  ('1020000', 'PILLAR_SERVICE', 'INDUSTRY', '房产金融', 'Property & Finance', 3, true, '{}'::jsonb),
  ('1100000', 'PILLAR_SERVICE', 'INDUSTRY', '法律财税', 'Legal & Tax', 4, true, '{}'::jsonb),
  ('1080000', 'PILLAR_SERVICE', 'INDUSTRY', '美容健康', 'Beauty & Health', 5, true, '{}'::jsonb),
  ('1030000', 'PILLAR_SERVICE', 'INDUSTRY', '教育亲子', 'Education & Kids', 6, true, '{}'::jsonb),
  ('1040000', 'PILLAR_SERVICE', 'INDUSTRY', '美食活动', 'Food & Events', 7, true, '{}'::jsonb),
  ('1090000', 'PILLAR_SERVICE', 'INDUSTRY', '社区关怀', 'Community Care', 8, true, '{}'::jsonb),
  ('1050000', 'PILLAR_SERVICE', 'INDUSTRY', '汽车出行', 'Auto', 9, true, '{}'::jsonb),
  ('1060000', 'PILLAR_SERVICE', 'INDUSTRY', '企业科技', 'Business & Tech', 10, true, '{}'::jsonb),
  ('1011000', '1070000', 'CATEGORY', '装修建材', 'Renovation & Materials', 1, true, '{}'::jsonb),
  ('1010400', '1070000', 'CATEGORY', '小修组装', 'Handyman & Assembly', 2, true, '{}'::jsonb),
  ('1020300', '1070000', 'CATEGORY', '冷暖', 'HVAC', 3, true, '{}'::jsonb),
  ('1020100', '1070000', 'CATEGORY', '电工', 'Electrical', 4, true, '{}'::jsonb),
  ('1020200', '1070000', 'CATEGORY', '水管', 'Plumbing', 5, true, '{}'::jsonb),
  ('1020400', '1070000', 'CATEGORY', '家电维修', 'Appliance Repair', 6, true, '{}'::jsonb),
  ('1030100', '1010000', 'CATEGORY', '宠物服务', 'Pet Services', 7, true, '{}'::jsonb),
  ('1010100', '1010000', 'CATEGORY', '清洁清运', 'Cleaning & Junk Removal', 8, true, '{}'::jsonb),
  ('1010500', '1010000', 'CATEGORY', '搬家跑腿', 'Moving & Errands', 9, true, '{}'::jsonb),
  ('1050100', '1010000', 'CATEGORY', '铲雪', 'Snow Clearing', 10, true, '{}'::jsonb),
  ('1050200', '1010000', 'CATEGORY', '园艺养护', 'Yard & Gutter Care', 11, true, '{}'::jsonb),
  ('1050500', '1010000', 'CATEGORY', '驱虫', 'Pest Control', 12, true, '{}'::jsonb),
  ('1020800', '1020000', 'CATEGORY', '房屋贷款', 'Mortgages', 13, true, '{}'::jsonb),
  ('1020900', '1020000', 'CATEGORY', '保险', 'Insurance', 14, true, '{}'::jsonb),
  ('1020500', '1020000', 'CATEGORY', '房产经纪', 'Real Estate', 15, true, '{}'::jsonb),
  ('1021200', '1020000', 'CATEGORY', '理财投资', 'Wealth & Investing', 16, true, '{}'::jsonb),
  ('1020700', '1100000', 'CATEGORY', '法律', 'Legal', 17, true, '{}'::jsonb),
  ('1021000', '1100000', 'CATEGORY', '会计报税', 'Accounting & Tax', 18, true, '{}'::jsonb),
  ('1021100', '1100000', 'CATEGORY', '移民留学', 'Immigration & Study', 19, true, '{}'::jsonb),
  ('1020600', '1080000', 'CATEGORY', '美容', 'Beauty', 20, true, '{}'::jsonb),
  ('1030800', '1080000', 'CATEGORY', '健康医疗', 'Health Care', 21, true, '{}'::jsonb),
  ('1030900', '1080000', 'CATEGORY', '身心放松', 'Relaxation', 22, true, '{}'::jsonb),
  ('1030300', '1080000', 'CATEGORY', '按摩理疗', 'Massage', 23, true, '{}'::jsonb),
  ('1030400', '1080000', 'CATEGORY', '健身', 'Fitness', 24, true, '{}'::jsonb),
  ('1030700', '1030000', 'CATEGORY', '兴趣课程', 'Classes & Activities', 25, true, '{}'::jsonb),
  ('1030200', '1030000', 'CATEGORY', '学习辅导', 'Tutoring', 26, true, '{}'::jsonb),
  ('1030500', '1030000', 'CATEGORY', '儿童托管', 'Child Care', 27, true, '{}'::jsonb),
  ('1040700', '1040000', 'CATEGORY', '餐饮烘焙', 'Food & Bakery', 28, true, '{}'::jsonb),
  ('1040800', '1040000', 'CATEGORY', '活动布置', 'Event Décor', 29, true, '{}'::jsonb),
  ('1010700', '1040000', 'CATEGORY', '上门做饭', 'Private Chef', 30, true, '{}'::jsonb),
  ('1010800', '1090000', 'CATEGORY', '社区资源', 'Community Resources', 31, true, '{}'::jsonb),
  ('1011100', '1090000', 'CATEGORY', '殡葬规划', 'Funeral Planning', 32, true, '{}'::jsonb),
  ('1010900', '1050000', 'CATEGORY', '汽车保养维修', 'Auto Service', 33, true, '{}'::jsonb),
  ('1060200', '1060000', 'CATEGORY', '软件与数据', 'Software & Data', 34, true, '{}'::jsonb),
  ('1060500', '1060000', 'CATEGORY', '支付收银', 'Payments & POS', 35, true, '{}'::jsonb),
  ('1060600', '1060000', 'CATEGORY', '广告媒体', 'Advertising & Media', 36, true, '{}'::jsonb)
ON CONFLICT (code_id) DO UPDATE SET
  parent_id = EXCLUDED.parent_id, zh_name = EXCLUDED.zh_name, en_name = EXCLUDED.en_name,
  sort_order = EXCLUDED.sort_order, is_active = EXCLUDED.is_active;

-- Merged, paused, or never assigned to a group. Hidden, not deleted.
UPDATE public.ref_codes SET is_active = false WHERE code_id IN (
  '1010200', '1010300', '1010600', '1030600', '1040300', '1040400', '1040500', '1040600', '1050300', '1050400', '1050600', '1050700', '1060100', '1060300', '1060400'
);

-- How the provider presents themselves. NULL = not chosen. It never implies
-- verification, and is never derived from identity: createListing gives any
-- seller a NEIGHBOR profile.
ALTER TABLE public.provider_profiles ADD COLUMN IF NOT EXISTS provider_kind text
  CONSTRAINT provider_profiles_provider_kind_check
  CHECK (provider_kind IN ('BUSINESS', 'ORGANIZATION', 'PROFESSIONAL', 'INDEPENDENT'));
