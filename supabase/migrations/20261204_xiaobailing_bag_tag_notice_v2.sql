-- 2026-12-04 (user request): sharper title, shorter body, sources named without links.
BEGIN;
UPDATE public.community_posts SET
 title = '托运行李先拍照｜Pearson机场“换标签运毒”案，交通部长将赴国会作证',
 content = $t$🧳 发生了什么
CTV 调查节目 W5 报道：多伦多 Pearson 机场有个别员工，把旅客的托运标签撕下，贴到装满毒品的箱子上。万一被查到，标签上写的是你的名字。W5 已核实 17 起案件、找到二十多起线索，有旅客在海外被关押数月才证明清白。RCMP 已逮捕 6 名机场行李员工。

🏛️ 国会要查了
12 月 3 日，众议院交通委员会全票通过：
· 召开 4 场公开听证会
· 交通部长 MacKinnon 出席作证，Pearson 机场管理层也要到场说明
听证后，委员会会向政府提出改进建议，比如防篡改行李标签、收紧机场员工安检许可、受害者赔偿。听证不是审判，预计明年 1 月国会复会后举行。

✈️ 和渥太华有关吗？
很多从渥太华出发的国际航班在 Pearson 转机，托运行李同样经过那里。

✅ 出发前花 1 分钟
① 托运前给箱子拍照：正面、侧面、内部
② 留好托运凭证，落地前别扔
③ 用彩色绑带、贴纸，让箱子一眼认出来
④ 取行李先认箱子再核对标签，不对马上找航空公司

💚 渥帮核实
网上转载版本数字不一，本文只采用 CTV 原始报道和国会公开信息。找靠谱的人，来渥帮；邻居点评，渥帮核实。

💬 你托运行李有什么小习惯？评论区分享，也转给马上要出门的家人朋友 👇

参考来源：CTV News W5、CP24、加拿大国会公开信息

EN: Flying via Pearson? Photograph your checked bags and keep your baggage receipt. MPs have called the transport minister to testify on the bag-tag drug scheme exposed by CTV's W5.$t$
WHERE id = '5e1a0002-2026-4c12-8d04-000000000001';
COMMIT;
