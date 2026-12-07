-- Record-only: 2011 is when the China branch (哈尔滨金宏天, Harbin) was founded,
-- not GoldSky Technologies Inc. in Ottawa (owner, 2026-12-06). The profile no
-- longer says the Ottawa company was founded in 2011.
begin;
update provider_profiles set
  description_zh = replace(description_zh, '渥太华本地科技公司，成立于2011年，办公室在 Kanata。', '渥太华本地科技公司，办公室在 Kanata；中国分公司哈尔滨金宏天成立于2011年。'),
  description_en = replace(description_en, 'Ottawa technology company founded in 2011, based in Kanata.', 'Ottawa technology company based in Kanata, with a China branch in Harbin operating since 2011.'),
  updated_at = now()
where id = '79c4bfa8-0161-4c7e-9a3c-28683d6494d1';
select left(description_zh, 45) as zh, left(description_en, 95) as en from provider_profiles where id = '79c4bfa8-0161-4c7e-9a3c-28683d6494d1';
commit;
