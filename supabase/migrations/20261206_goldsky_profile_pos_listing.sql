-- Record-only migration: GoldSky's own profile and POS listing on JWD, brought
-- in line with goldsky.ca (2026-12-06).
--   * name: GoldSky Technologies (the registered name; was "GOLDSKY TECH")
--   * place: Kanata, Ottawa. The owner publishes the area only, never the street.
--   * phone (613) 452-0527 and goldsky.ca, as on the site and the Google profile
--   * the POS listing describes Ourea and points to goldsky.ca/pos-ottawa
-- Facts come from goldsky.ca (/pos-ottawa, /ourea). No prices; never
-- "no monthly fees" or "no contracts".

begin;

update provider_profiles set
  business_name_en = 'GoldSky Technologies',
  business_name_zh = 'GoldSky 金宏天科技',
  location_address = 'Kanata, Ottawa, ON',
  description_zh = '渥太华本地科技公司，成立于2011年，办公室在 Kanata。主营 Ourea 餐厅与门店 POS 收银系统：柜台收银、手持点单收款、扫码点餐、自有在线点餐页面和刷卡收款，带设备上门演示，负责安装和员工培训。也做洗车房、自动售货机等无人值守支付，以及物联网控制软件和定制开发。电话 (613) 452-0527，官网 goldsky.ca',
  description_en = 'Ottawa technology company founded in 2011, based in Kanata. We build Ourea, a POS system for restaurants and shops: counter checkout, handheld ordering and payment, QR code table ordering, your own online ordering page and card payment. We demo at your store, install and train your staff. We also run unattended payment for car washes and vending, and build IoT control and custom software. Call (613) 452-0527 or visit goldsky.ca.',
  updated_at = now()
where id = '79c4bfa8-0161-4c7e-9a3c-28683d6494d1';

-- Some screens read the account name from user_profiles; keep it the same.
update user_profiles set name = 'GoldSky Technologies'
where id = 'a2bba1f1-c1ae-48d7-8e3e-8bcde01c624d';

update listing_masters set
  title_zh = 'Ourea 餐厅与门店 POS 收银系统（扫码点餐 · 在线点餐）',
  title_en = 'Ourea POS System for Ottawa Restaurants and Shops',
  description_zh = '渥太华本地团队的 POS 收银系统。柜台用 SUNMI 双屏收银机或安卓平板收银；Iris 手持终端在桌边点单、收款；Ourea Scan 扫码点餐，客人可以用中文、英文、法文或阿拉伯文点；还有自己的在线点餐页面，支持自取和外送。菜单、价格和销售报表都在 Cael 云端管理。适合快餐、堂食餐厅和扫码销售的零售店。我们带平板和刷卡机到店里演示（避开您的忙时），负责安装、录入菜单和员工培训。价格按门店和设备报价。电话 (613) 452-0527，详情见 goldsky.ca/pos-ottawa',
  description_en = 'A POS system from a local Ottawa team. Checkout at the counter on a SUNMI dual screen POS or an Android tablet; Iris handhelds take orders and payment at the table; Ourea Scan lets guests order from their own phone in English, French, Chinese or Arabic; and your own online ordering page handles pickup and delivery. Menus, prices and sales reports live in Cael, in the cloud. For quick service and dine in restaurants and shops that scan and sell. We bring a tablet and a terminal to your store outside your busy hours, then install, load your menu and train your staff. Priced by store and devices, with a written quote. Call (613) 452-0527 or see goldsky.ca/pos-ottawa',
  tags = array['POS', '收银系统', '扫码点餐', '在线点餐', '餐厅POS', 'Ottawa POS'],
  updated_at = now()
where id = '761c2cf4-3016-486b-bc9c-6bdc61981c35';

-- Check: one row each, then commit.
select business_name_en, location_address from provider_profiles where id = '79c4bfa8-0161-4c7e-9a3c-28683d6494d1';
select title_en, tags from listing_masters where id = '761c2cf4-3016-486b-bc9c-6bdc61981c35';

commit;
