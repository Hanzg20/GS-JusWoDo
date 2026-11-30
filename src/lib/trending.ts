import { ListingMaster } from '@/types/domain';

// 综合排序 ("comprehensive" ranking, the standard Chinese e-commerce
// default sort — Taobao/JD/Pinduoduo all default here rather than pure
// "newest" or "top-rated") — blends recency + rating + review count into
// one score instead of the previous plain insertion-order slice, which
// wasn't really "trending" at all. Weighted toward recency for now since
// real reviews are still rare platform-wide (see the review-system audit
// and the 2026-09-13 submission-bug fix) — unrated listings get a neutral
// baseline so a brand-new listing isn't buried under 0-review ones.
const trendingScore = (l: ListingMaster) => {
    const ageDays = (Date.now() - new Date(l.createdAt).getTime()) / (1000 * 60 * 60 * 24);
    const recencyScore = Math.max(0, 30 - ageDays) / 30; // full marks under 1 day old, 0 past 30 days
    const qualityScore = l.reviewCount > 0 ? l.rating / 5 : 0.6;
    const reviewBoost = Math.min(l.reviewCount, 10) / 10;
    return recencyScore * 0.5 + qualityScore * 0.35 + reviewBoost * 0.15;
};

/** Shared by the homepage feed and its "View More" page, so the order matches. */
export const sortByTrending = (listings: ListingMaster[]) =>
    [...listings].sort((a, b) => trendingScore(b) - trendingScore(a));
