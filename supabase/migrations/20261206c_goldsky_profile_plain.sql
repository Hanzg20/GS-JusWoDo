-- Record-only: the GoldSky profile is a plain account of the business and what
-- it can do, with no branch or history line (owner, 2026-12-06).
begin;
update provider_profiles set
  description_zh = replace(description_zh, '渥太华本地科技公司，办公室在 Kanata；中国分公司哈尔滨金宏天成立于2011年。', '渥太华本地科技公司，办公室在 Kanata。'),
  description_en = replace(description_en, 'Ottawa technology company based in Kanata, with a China branch in Harbin operating since 2011.', 'Ottawa technology company based in Kanata.'),
  updated_at = now()
where id = '79c4bfa8-0161-4c7e-9a3c-28683d6494d1';
select description_zh, description_en from provider_profiles where id = '79c4bfa8-0161-4c7e-9a3c-28683d6494d1';
commit;
