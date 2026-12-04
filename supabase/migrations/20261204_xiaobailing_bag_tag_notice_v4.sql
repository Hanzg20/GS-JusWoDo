-- 2026-12-04 (user request): title short enough for WeChat Moments (23 chars; Moments cap is 24);
-- drop the in-body 渥帮 tagline now that every post page ends with a
-- 渥帮邻里圈 footer link. The sourcing note stays.
BEGIN;
UPDATE public.community_posts SET
 title = '托运行李先拍照｜Pearson机场换标签运毒案',
 content = replace(replace(content,
   E'💚 渥帮核实\n网上转载版本数字不一，本文只采用 CTV 原始报道和国会公开信息。找靠谱的人，来渥帮；邻居点评，渥帮核实。',
   E'💚 关于来源\n网上转载版本数字不一，本文只采用 CTV 原始报道和国会公开信息。'),
   E'\r\n', E'\n')
WHERE id = '5e1a0002-2026-4c12-8d04-000000000001';
COMMIT;
