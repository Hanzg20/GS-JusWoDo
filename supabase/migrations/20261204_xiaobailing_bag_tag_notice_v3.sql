-- 2026-12-04 (user request): 4-step card as the cover (public/community/bagtag-4steps.jpg),
-- carousel photo second; arrest count reworded (W5 "6 in the past year" vs RCMP "5 of 16 in five years").
BEGIN;
UPDATE public.community_posts SET
 images = ARRAY['https://justwedo.com/community/bagtag-4steps.jpg',
                'https://images.unsplash.com/photo-1762965119363-af950b523dca?w=800&auto=format&fit=crop&q=60'],
 content = replace(content, 'RCMP 已逮捕 6 名机场行李员工。', 'RCMP 已逮捕多名机场行李员工。')
WHERE id = '5e1a0002-2026-4c12-8d04-000000000001';
COMMIT;
