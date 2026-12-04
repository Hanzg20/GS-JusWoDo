// Feed cards were loading full-size originals — phone photos/screenshots of
// 3–6 MB each, ~55 MB for one 邻里圈 page, ~20s to open in the Mini
// Program. thumbUrl() asks the image host for a resized copy instead.
//
// Supabase Storage: /object/public/... → /render/image/public/...?width=
// (image transformations; serves WebP automatically to browsers that accept
// it — a 4 MB PNG comes back as ~44 KB at 480px).
// Unsplash: its own w/q/auto=format query params.
// Anything else is returned unchanged.

const SUPABASE_OBJECT = '/storage/v1/object/public/';
const SUPABASE_RENDER = '/storage/v1/render/image/public/';

export const thumbUrl = (url: string, width: number, quality = 70): string => {
    if (!url) return url;
    try {
        if (url.includes(SUPABASE_OBJECT)) {
            const u = new URL(url.replace(SUPABASE_OBJECT, SUPABASE_RENDER));
            u.searchParams.set('width', String(width));
            u.searchParams.set('quality', String(quality));
            // Without this, a width-only request keeps the ORIGINAL height
            // and center-crops (default resize=cover): a 1104×1426 photo came
            // back as a 480×1426 strip. contain scales proportionally (480×620).
            u.searchParams.set('resize', 'contain');
            return u.toString();
        }
        if (url.includes('images.unsplash.com')) {
            const u = new URL(url);
            u.searchParams.set('w', String(width));
            u.searchParams.set('q', String(quality));
            u.searchParams.set('auto', 'format');
            return u.toString();
        }
    } catch {
        // Malformed URL — fall through and use it as-is.
    }
    return url;
};

/** Opaque 600×600 logo on white: transparent PNGs can show on a black background in share cards. */
export const SHARE_FALLBACK_IMAGE = 'https://justwedo.com/share-icon.jpg';

/**
 * Image for a WeChat share card: a small, absolute, JPEG/PNG copy. Cards
 * show a ~100px thumbnail, but posts pass 3–6 MB originals, which load
 * slowly or not at all. format=origin / fm=jpg keep the original format
 * instead of WebP/AVIF, which the card fetcher may not accept.
 */
export const shareImageUrl = (url: string | undefined | null, width = 500): string => {
    if (!url) return SHARE_FALLBACK_IMAGE;
    try {
        const abs = /^https?:\/\//.test(url) ? url : new URL(url, 'https://justwedo.com').toString();
        if (abs.includes(SUPABASE_OBJECT)) {
            const u = new URL(abs.replace(SUPABASE_OBJECT, SUPABASE_RENDER));
            u.searchParams.set('width', String(width));
            u.searchParams.set('quality', '75');
            u.searchParams.set('resize', 'contain');
            u.searchParams.set('format', 'origin');
            return u.toString();
        }
        if (abs.includes('images.unsplash.com')) {
            const u = new URL(abs);
            u.searchParams.set('w', String(width));
            u.searchParams.set('q', '75');
            u.searchParams.delete('auto');
            u.searchParams.set('fm', 'jpg');
            return u.toString();
        }
        return abs;
    } catch {
        return SHARE_FALLBACK_IMAGE;
    }
};
