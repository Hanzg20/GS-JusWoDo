-- Record-only: the GoldSky profile says only that it is a technology company
-- that develops and implements software and hardware (owner, 2026-12-06).
-- The detail lives in the five listings. Place, site and phone stay so the
-- profile matches goldsky.ca and the Google profile.
begin;
update provider_profiles set
  description_zh = '软硬件开发与实施的科技公司，位于渥太华 Kanata。官网 goldsky.ca，电话 (613) 452-0527。',
  description_en = 'A technology company that develops and implements software and hardware, based in Kanata, Ottawa. goldsky.ca · (613) 452-0527',
  updated_at = now()
where id = '79c4bfa8-0161-4c7e-9a3c-28683d6494d1';
select description_zh, description_en from provider_profiles where id = '79c4bfa8-0161-4c7e-9a3c-28683d6494d1';
commit;
