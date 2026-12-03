import { CommunityPost, isPostExpired } from "@/types/community";

/** How many 邻里动态 cards the homepage shows: one row on desktop, two rows on a phone. */
export const HOME_POSTS_SHOWN = 4;
const MAX_PER_AUTHOR = 2;

/**
 * Picks the homepage 邻里动态 cards from the feed (newest first):
 * - leaves out pinned posts (the 小百灵 welcome post belongs in 邻里圈), expired posts and hidden ids
 * - at most two posts per author, so one busy account can't fill the row
 * - posts with a picture first; text-only posts only fill empty slots
 * The picked posts are shown newest first.
 */
export function pickHomePosts(posts: CommunityPost[], hiddenIds: Set<string>, count = HOME_POSTS_SHOWN, now = Date.now()): CommunityPost[] {
    const candidates = posts
        .filter(p => !p.isPinned && !hiddenIds.has(p.id) && !isPostExpired(p, now))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const picked: CommunityPost[] = [];
    const perAuthor = new Map<string, number>();
    const take = (withImages: boolean) => {
        for (const p of candidates) {
            if (picked.length >= count) return;
            if (picked.includes(p) || (p.images?.length > 0) !== withImages) continue;
            const n = perAuthor.get(p.authorId) || 0;
            if (n >= MAX_PER_AUTHOR) continue;
            perAuthor.set(p.authorId, n + 1);
            picked.push(p);
        }
    };
    take(true);
    take(false);

    return picked.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}
