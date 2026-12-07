/**
 * JWD edge worker (Cloudflare Workers, in front of the static SPA build).
 *
 * Why: the site is a client-rendered SPA, so every URL used to return the
 * same index.html with the homepage title. AI crawlers (ChatGPT, Perplexity,
 * Claude…) mostly don't run JS, and Google renders it late, so to them the
 * whole site looked like one page. This worker:
 *   1. 301s www.justwedo.com → justwedo.com (the bare host is the one
 *      registered with WeChat, see src/lib/wechatAuth.ts);
 *   2. serves a live /sitemap.xml built from the database, with hreflang;
 *   3. rewrites each page's HTML with its own title, description, canonical,
 *      hreflang, Open Graph tags, JSON-LD and a plain-HTML summary of the
 *      content inside #root (React replaces it on mount, so people see the
 *      normal app; the summary is the same content, never different text);
 *   4. marks private pages noindex and returns a real 404 for missing items.
 *
 * Languages: `?lang=zh` is the Chinese page and `?lang=en` the English page
 * (each self-canonical, linked to each other with hreflang). The bare URL is
 * the x-default: the app picks the visitor's language there, as it always
 * has, and this worker renders it in Chinese. 46 of 47 listings and 39 of 40
 * provider descriptions have their own English text, so the English pages
 * are real content, not a copy.
 *
 * Database reads use the public key (the same one shipped in the app bundle)
 * and only columns guests can already read. Every lookup is cached at the
 * edge for 5 minutes and gives up after 1.5 s, falling back to the plain
 * page, so a slow database never slows the site down.
 */

// Cloudflare runtime global (no @cloudflare/workers-types dependency needed).
declare const HTMLRewriter: any;

interface Env {
    ASSETS: { fetch: (req: Request) => Promise<Response> };
    SUPABASE_URL: string;
    SUPABASE_ANON_KEY: string;
}

type Lang = 'zh' | 'en';

const SITE = 'https://justwedo.com';
const PROD_HOSTS = new Set(['justwedo.com', 'www.justwedo.com']);
const DEFAULT_IMAGE = `${SITE}/share-icon.jpg`;
const LOOKUP_TIMEOUT_MS = 1500;
const CACHE_TTL_S = 300;
/** Stars only show in search results once a listing has this many reviews. */
const MIN_REVIEWS_FOR_RATING = 3;

const ORG = {
    '@type': 'Organization',
    '@id': `${SITE}/#org`,
    name: '渥帮 JWD (JustWeDo)',
    alternateName: ['渥帮', 'JWD', 'JustWeDo'],
    url: SITE,
    logo: `${SITE}/logo.png`,
    description: "Ottawa–Gatineau's neighbour-trusted guide: neighbour reviews, licences checked by JWD, rankings never for sale.",
    areaServed: { '@type': 'City', name: 'Ottawa' },
    parentOrganization: { '@type': 'Organization', name: 'GoldSky Technologies', url: 'https://goldsky.ca' },
};
const WEBSITE = { '@type': 'WebSite', '@id': `${SITE}/#website`, name: '渥帮 JWD', url: SITE, publisher: { '@id': `${SITE}/#org` }, inLanguage: ['zh-CN', 'en-CA'] };

// Pages people only see signed in, or that hold no public content.
const PRIVATE = /^\/(profile|chat|messages|login|register|forgot-password|reset-password|auth|admin|orders|publish|post-gig|settings|notifications|my-listings|provider\/(dashboard|orders)$|review|leave-review|wallet|addresses|cart|checkout|scan|payment-success|favorites|verification|user)(\/|$)/;

interface PageMeta {
    title: string;
    description: string;
    image?: string;
    type?: 'website' | 'article' | 'product' | 'profile';
    jsonLd?: object[];
    body?: string;
    noindex?: boolean;
    status?: number;
}

/** Everything a page builder needs to know about the request's language. */
interface Ctx {
    env: Env;
    lang: Lang;          // language the page is rendered in
    q: string;           // '?lang=xx' to carry on internal links, or ''
    t: (zh: string, en: string) => string;
    pick: (zh?: string | null, en?: string | null) => string;
}

// ---------- helpers ----------
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const stripHtml = (s: string) => String(s || '')
    .replace(/<(br|\/p|\/h[1-6]|\/li|\/blockquote)\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const first = (...v: (string | null | undefined)[]) => v.map(x => (x || '').trim()).find(Boolean) || '';
const abs = (u?: string | null) => (!u ? undefined : /^https?:\/\//.test(u) ? u : `${SITE}${u.startsWith('/') ? '' : '/'}${u}`);
/** og:image: a 1200px copy instead of the 3–6 MB uploads (share previews time out on those). */
const ogImage = (u?: string | null) => {
    const a = abs(u);
    if (!a || !a.includes('/storage/v1/object/public/')) return a;
    const url = new URL(a.replace('/storage/v1/object/public/', '/storage/v1/render/image/public/'));
    url.searchParams.set('width', '1200');
    url.searchParams.set('quality', '80');
    url.searchParams.set('resize', 'contain');
    url.searchParams.set('format', 'origin');
    return url.toString();
};
const paras = (text: string, max = 2500) => clip(text, max).split('\n').filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');
const money = (cents: number) => `$${(cents / 100).toFixed(2).replace(/\.00$/, '')}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function db<T = any>(env: Env, path: string): Promise<T> {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
        headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, Accept: 'application/json' },
        cf: { cacheTtl: CACHE_TTL_S, cacheEverything: true },
    } as RequestInit);
    if (!res.ok) throw new Error(`db ${res.status}`);
    return res.json() as Promise<T>;
}

const withTimeout = <T>(p: Promise<T>, ms: number) =>
    Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

const breadcrumb = (c: Ctx, items: [string, string][]) => ({
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${url}${c.q}` })),
});
const linkList = (c: Ctx, heading: string, links: [string, string][]) =>
    links.length ? `<h2>${esc(heading)}</h2><ul>${links.map(([href, t]) => `<li><a href="${esc(href + c.q)}">${esc(t)}</a></li>`).join('')}</ul>` : '';
const factList = (facts: string[]) => `<ul>${facts.map(f => `<li>${f}</li>`).join('')}</ul>`;
const postTitle = (p: any) => (p.title || '').trim() || clip(oneLine(stripHtml(p.content || '')), 30);

const SITE_NAME = (c: Ctx) => c.t('渥帮 JWD', 'JustWeDo (JWD)');
const DEFAULT_META = (c: Ctx): PageMeta => ({
    // Same copy as index.html / SEO.tsx (chosen by the user on 2026-12-02).
    title: c.t('找靠谱的人，来渥帮 | 连接邻里 · 发现专业', 'JustWeDo (JWD) · Find someone reliable in Ottawa | Connect · Help · Grow'),
    description: c.t(
        '首都地区的邻里口碑圈：找服务看邻居点评和渥帮人工核实的资质，也能问邻居、淘二手。不卖排名。',
        "Ottawa–Gatineau's neighbour-trusted guide: find services with neighbour reviews and licences checked by JWD, ask neighbours, or buy second-hand. Rankings are never for sale.",
    ),
});

const TYPE_LABEL: Record<string, [string, string]> = {
    service: ['找服务', 'Services'],
    goods: ['淘二手', 'Second-hand'],
    secondhand: ['淘二手', 'Second-hand'],
    products: ['本地好物', 'Local products'],
    task: ['邻里互助', 'Neighbour help'],
    rental: ['租闲置', 'Rentals'],
};
const GOODS_KEYS = new Set(['goods', 'secondhand', 'products']);
/** Service languages: id → [zh, en, BCP 47]. Mirrors src/config/serviceLanguages.ts. */
const LANGS: Record<string, [string, string, string]> = {
    cmn: ['普通话', 'Mandarin', 'cmn'], yue: ['粤语', 'Cantonese', 'yue'], en: ['英语', 'English', 'en'], fr: ['法语', 'French', 'fr'],
};

// ---------- per-route content ----------
async function listingPage(c: Ctx, id: string): Promise<PageMeta> {
    const { env, t, pick } = c;
    const cols = 'id,title_zh,title_en,description_zh,description_en,images,type,category_id,rating,review_count,location_address,updated_at,status,provider_id,attributes';
    const [rows, items, reviews] = await Promise.all([
        db<any[]>(env, `listing_masters?id=eq.${id}&status=eq.PUBLISHED&select=${cols}`),
        db<any[]>(env, `listing_items?master_id=eq.${id}&select=name_zh,name_en,price_amount,price_currency,price_unit,status&order=sort_order.asc&limit=20`),
        db<any[]>(env, `reviews?listing_id=eq.${id}&select=rating,content,created_at&order=created_at.desc&limit=5`),
    ]);
    const m = rows[0];
    if (!m) return notFound(c);
    const [provider] = m.provider_id ? await db<any[]>(env, `provider_profiles?id=eq.${m.provider_id}&select=id,business_name_zh,business_name_en,is_verified,location_address,service_radius_km`) : [];

    const title = pick(m.title_zh, m.title_en);
    const desc = stripHtml(pick(m.description_zh, m.description_en));
    const providerName = provider ? pick(provider.business_name_zh, provider.business_name_en) : '';
    const area = m.location_address || provider?.location_address || 'Ottawa';
    const prices = items.filter(i => i.price_amount > 0 && i.status !== 'ARCHIVED');
    const minPrice = prices.length ? Math.min(...prices.map(i => i.price_amount)) : null;
    const currency = prices[0]?.price_currency || 'CAD';
    const isGoods = m.type === 'GOODS';
    const typeKey = isGoods ? 'goods' : 'service';
    const image = ogImage(m.images?.[0]);
    const reviewCount = Number(m.review_count) || 0;
    const url = `${SITE}/service/${m.id}`;
    const withText = reviews.filter(r => r.content);
    // Same ids as src/config/serviceLanguages.ts. "Mandarin-speaking plumber" is exactly the kind of fact AI answers look for.
    const langs = (Array.isArray(m.attributes?.languages) ? m.attributes.languages : []).map((id: string) => LANGS[id]).filter(Boolean) as [string, string, string][];

    const facts: string[] = [];
    if (providerName) facts.push(`${t('提供者', 'Provider')}: <a href="/provider/${esc(provider.id)}${c.q}">${esc(providerName)}</a>`);
    facts.push(`${t('地区', 'Area')}: ${esc(area)}`);
    if (minPrice != null) facts.push(`${t('价格', 'Price')}: ${esc(currency)} ${money(minPrice)}${prices.length > 1 ? '+' : ''}`);
    if (reviewCount > 0) facts.push(`${t('邻居点评', 'Neighbour reviews')}: ${reviewCount} · ${Number(m.rating).toFixed(1)}/5`);
    if (langs.length) facts.push(`${t('服务语言', 'Languages')}: ${langs.map(l => t(l[0], l[1])).join(t('、', ', '))}`);
    if (provider?.is_verified) facts.push(t('资质：渥帮已核实', 'Licence checked by JWD'));
    if (m.updated_at) facts.push(`${t('信息更新', 'Updated')}: ${String(m.updated_at).slice(0, 10)}`);

    const node: any = {
        '@type': isGoods ? 'Product' : 'Service',
        '@id': url,
        name: title,
        description: clip(oneLine(desc), 500),
        url: url + c.q,
        inLanguage: c.lang === 'en' ? 'en-CA' : 'zh-CN',
        ...(image ? { image } : {}),
        ...(isGoods ? {} : { areaServed: { '@type': 'Place', name: area }, serviceType: m.category_id || undefined }),
        ...(langs.length && !isGoods ? { availableLanguage: langs.map(l => ({ '@type': 'Language', name: l[1], alternateName: l[2] })) } : {}),
        ...(provider ? {
            [isGoods ? 'brand' : 'provider']: {
                '@type': isGoods ? 'Brand' : 'LocalBusiness', '@id': `${SITE}/provider/${provider.id}`, name: providerName, url: `${SITE}/provider/${provider.id}${c.q}`,
                ...(isGoods ? {} : { address: { '@type': 'PostalAddress', addressLocality: provider.location_address || 'Ottawa', addressRegion: 'ON', addressCountry: 'CA' } }),
            },
        } : {}),
        ...(minPrice != null ? { offers: { '@type': 'Offer', price: minPrice / 100, priceCurrency: currency, url: url + c.q, ...(isGoods ? { availability: 'https://schema.org/InStock' } : {}) } } : {}),
    };
    if (reviewCount >= MIN_REVIEWS_FOR_RATING && Number(m.rating) > 0) {
        node.aggregateRating = { '@type': 'AggregateRating', ratingValue: Number(m.rating).toFixed(1), reviewCount, bestRating: 5, worstRating: 1 };
        node.review = withText.map(r => ({ '@type': 'Review', reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5 }, reviewBody: clip(oneLine(stripHtml(r.content)), 300), datePublished: r.created_at?.slice(0, 10), author: { '@type': 'Person', name: t('邻居', 'Neighbour') } }));
    }

    const itemHtml = items.length > 1
        ? `<h2>${t('项目', 'Options')}</h2><ul>${items.map(i => `<li>${esc(pick(i.name_zh, i.name_en))}${i.price_amount > 0 ? ` · ${money(i.price_amount)}${i.price_unit && i.price_unit !== 'item' ? ' / ' + esc(i.price_unit) : ''}` : ''}</li>`).join('')}</ul>` : '';
    const reviewHtml = withText.length
        ? `<h2>${t('邻居点评', 'Neighbour reviews')}</h2><ul>${withText.map(r => `<li>${esc(r.rating)}/5 · ${esc(clip(oneLine(stripHtml(r.content)), 300))}</li>`).join('')}</ul>` : '';
    const [zhT, enT] = TYPE_LABEL[typeKey];

    return {
        title: `${title}${providerName && !title.includes(providerName) ? ' · ' + providerName : ''} | ${SITE_NAME(c)}`,
        description: clip(oneLine(desc) || `${title} · ${area}`, 155),
        image, type: isGoods ? 'product' : 'website',
        jsonLd: [node, breadcrumb(c, [[SITE_NAME(c), '/'], [t(zhT, enT), `/category/${typeKey}`], [title, `/service/${m.id}`]])],
        body: `<article><h1>${esc(title)}</h1>${factList(facts)}${paras(desc)}${itemHtml}${reviewHtml}</article>`,
    };
}

async function providerPage(c: Ctx, id: string): Promise<PageMeta> {
    const { env, t, pick } = c;
    const [rows, listings] = await Promise.all([
        db<any[]>(env, `provider_profiles?id=eq.${id}&status=eq.ACTIVE&select=id,business_name_zh,business_name_en,description_zh,description_en,is_verified,location_address,service_radius_km,created_at,updated_at`),
        db<any[]>(env, `listing_masters?provider_id=eq.${id}&status=eq.PUBLISHED&select=id,title_zh,title_en,images,rating,review_count&order=created_at.desc&limit=50`),
    ]);
    const p = rows[0];
    if (!p) return notFound(c);
    const name = pick(p.business_name_zh, p.business_name_en);
    const desc = stripHtml(pick(p.description_zh, p.description_en));
    const area = p.location_address || 'Ottawa';
    const image = ogImage(listings.find(l => l.images?.length)?.images[0]);
    const reviewTotal = listings.reduce((n, l) => n + (Number(l.review_count) || 0), 0);
    const ratingAvg = reviewTotal ? listings.reduce((s, l) => s + (Number(l.rating) || 0) * (Number(l.review_count) || 0), 0) / reviewTotal : 0;
    const url = `${SITE}/provider/${p.id}`;

    const node: any = {
        '@type': 'LocalBusiness',
        '@id': url,
        name, url: url + c.q,
        description: clip(oneLine(desc), 500),
        ...(image ? { image } : {}),
        address: { '@type': 'PostalAddress', addressLocality: area, addressRegion: 'ON', addressCountry: 'CA' },
        areaServed: { '@type': 'Place', name: area },
        makesOffer: listings.slice(0, 20).map(l => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: pick(l.title_zh, l.title_en), url: `${SITE}/service/${l.id}${c.q}` } })),
    };
    if (reviewTotal >= MIN_REVIEWS_FOR_RATING && ratingAvg > 0) {
        node.aggregateRating = { '@type': 'AggregateRating', ratingValue: ratingAvg.toFixed(1), reviewCount: reviewTotal, bestRating: 5, worstRating: 1 };
    }
    const facts = [`${t('地区', 'Area')}: ${esc(area)}`, `${t('服务', 'Services')}: ${listings.length}`];
    if (reviewTotal) facts.push(`${t('邻居点评', 'Neighbour reviews')}: ${reviewTotal} · ${ratingAvg.toFixed(1)}/5`);
    if (p.is_verified) facts.push(t('资质：渥帮已核实', 'Licence checked by JWD'));
    if (p.updated_at) facts.push(`${t('信息更新', 'Updated')}: ${String(p.updated_at).slice(0, 10)}`);

    return {
        title: `${name} | ${SITE_NAME(c)}`,
        description: clip(oneLine(desc) || `${name} · ${area}`, 155),
        image, type: 'profile',
        jsonLd: [node, breadcrumb(c, [[SITE_NAME(c), '/'], [t('找服务', 'Services'), '/category/service'], [name, `/provider/${p.id}`]])],
        body: `<article><h1>${esc(name)}</h1>${factList(facts)}${paras(desc)}${linkList(c, t('服务', 'Services'), listings.map(l => [`/service/${l.id}`, pick(l.title_zh, l.title_en)]))}</article>`,
    };
}

async function postPage(c: Ctx, id: string): Promise<PageMeta> {
    const { env, t } = c;
    const rows = await db<any[]>(env, `community_posts?id=eq.${id}&status=in.(ACTIVE,RESOLVED)&select=id,title,content,images,post_type,created_at,updated_at,expires_at,author:user_profiles!author_id(name)`);
    const p = rows[0];
    if (!p) return notFound(c);
    // Posts are written in one language (by design); only the labels change.
    const text = stripHtml(p.content || '');
    const title = postTitle(p);
    const image = ogImage(p.images?.[0]);
    const author = p.author?.name || t('邻居', 'Neighbour');
    const expired = !!p.expires_at && new Date(p.expires_at).getTime() <= Date.now();
    const url = `${SITE}/community/${p.id}`;
    // Links the author put in the post (sources) stay crawlable.
    const links = [...String(p.content || '').matchAll(/<a\s[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)].slice(0, 10)
        .map(([, href, txt]) => `<li><a href="${esc(href)}" rel="nofollow noopener">${esc(stripHtml(txt) || href)}</a></li>`).join('');

    return {
        title: `${title} | ${t('渥帮邻里圈', 'JWD Neighbours')}`,
        description: clip(oneLine(text) || title, 155),
        image, type: 'article',
        jsonLd: [{
            '@type': 'DiscussionForumPosting',
            '@id': url,
            headline: clip(title, 110),
            text: clip(oneLine(text), 1000),
            url: url + c.q,
            datePublished: p.created_at,
            dateModified: p.updated_at || p.created_at,
            ...(image ? { image } : {}),
            author: { '@type': 'Person', name: author },
            publisher: { '@id': `${SITE}/#org` },
        }, breadcrumb(c, [[SITE_NAME(c), '/'], [t('邻里圈', 'Neighbours'), '/community'], [clip(title, 60), `/community/${p.id}`]])],
        body: `<article><h1>${esc(title)}</h1><p>${esc(author)} · <time datetime="${esc(p.created_at)}">${esc(String(p.created_at).slice(0, 10))}</time>${expired ? ` · ${t('已过期', 'Expired')}` : ''}</p>${paras(text, 4000)}${links ? `<h2>${t('来源', 'Sources')}</h2><ul>${links}</ul>` : ''}</article>`,
    };
}

async function feedPage(c: Ctx): Promise<PageMeta> {
    const { t } = c;
    const posts = await db<any[]>(c.env, `community_posts?status=in.(ACTIVE,RESOLVED)&select=id,title,content&order=created_at.desc&limit=30`);
    return {
        title: t('邻里圈 · 渥太华邻居的真实分享 | 渥帮 JWD', 'Neighbours · Real tips from Ottawa neighbours | JustWeDo (JWD)'),
        description: t(
            '渥太华邻居分享的生活经验、本地活动和实用提醒：冬季防冻、铲雪、市集活动、油价动态……来自真实邻居，也欢迎你来分享。',
            'Life tips, local events and heads-ups from Ottawa neighbours: winter prep, snow clearing, markets, gas prices and more. Real neighbours, and you can share too.',
        ),
        jsonLd: [breadcrumb(c, [[SITE_NAME(c), '/'], [t('邻里圈', 'Neighbours'), '/community']])],
        body: `<h1>${t('邻里圈', 'Neighbours')}</h1>${linkList(c, t('最新分享', 'Latest'), posts.map(p => [`/community/${p.id}`, postTitle(p)]))}`,
    };
}

async function listPage(c: Ctx, typeKey: string): Promise<PageMeta> {
    // Numeric keys are ref_codes: an INDUSTRY (its child CATEGORY rows hang off
    // parent_id) or a single CATEGORY. Pillar words (service, goods…) are types.
    if (/^\d+$/.test(typeKey)) return categoryPage(c, typeKey);
    const { t, pick } = c;
    const dbType = GOODS_KEYS.has(typeKey) ? 'GOODS' : typeKey === 'service' ? 'SERVICE' : null;
    const label = TYPE_LABEL[typeKey];
    const rows = await db<any[]>(c.env, `listing_masters?status=eq.PUBLISHED${dbType ? `&type=eq.${dbType}` : ''}&select=id,title_zh,title_en&order=created_at.desc&limit=100`);
    const name = label ? t(label[0], label[1]) : t('发现', 'Discover');
    const path = label ? `/category/${typeKey}` : '/discover';
    const goods = dbType === 'GOODS';
    return {
        title: label ? t(`${label[0]} · 渥太华 ${label[1]} | 渥帮 JWD`, `${label[1]} in Ottawa | JustWeDo (JWD)`) : t('发现渥太华本地服务和二手 | 渥帮 JWD', 'Discover local services and second-hand in Ottawa | JustWeDo (JWD)'),
        description: goods
            ? t('渥太华邻居的二手闲置和本地好物，直接和卖家聊。', 'Second-hand finds and local goods from Ottawa neighbours. Chat with the seller directly.')
            : t('渥太华本地服务：看邻居点评和渥帮核实的资质，直接联系商家。不卖排名。', 'Local services in Ottawa with neighbour reviews and licences checked by JWD. Contact businesses directly. Rankings are never for sale.'),
        jsonLd: [breadcrumb(c, [[SITE_NAME(c), '/'], [name, path]])],
        body: `<h1>${esc(name)}</h1>${linkList(c, goods ? t('最新二手', 'Latest listings') : t('服务列表', 'Services'), rows.map(r => [`/service/${r.id}`, pick(r.title_zh, r.title_en)]))}`,
    };
}

async function categoryPage(c: Ctx, code: string): Promise<PageMeta> {
    const { env, t, pick } = c;
    const [ref] = await db<any[]>(env, `ref_codes?code_id=eq.${code}&select=code_id,type,zh_name,en_name`);
    if (!ref) return notFound(c);
    const children = ref.type === 'INDUSTRY' ? await db<any[]>(env, `ref_codes?parent_id=eq.${code}&type=eq.CATEGORY&select=code_id,zh_name,en_name&order=sort_order.asc`) : [];
    const ids = [code, ...children.map(x => x.code_id)];
    const rows = await db<any[]>(env, `listing_masters?status=eq.PUBLISHED&category_id=in.(${ids.join(',')})&select=id,title_zh,title_en,provider_id,review_count&order=created_at.desc&limit=100`);
    const name = pick(ref.zh_name, ref.en_name);
    const sub = children.map(x => pick(x.zh_name, x.en_name)).filter(Boolean).slice(0, 8).join(t('、', ', '));
    const providers = new Set(rows.map(r => r.provider_id).filter(Boolean)).size;
    const reviews = rows.reduce((n, r) => n + (Number(r.review_count) || 0), 0);
    const facts = [`${t('服务', 'Services')}: ${rows.length}`, `${t('商家', 'Businesses')}: ${providers}`];
    if (reviews) facts.push(`${t('邻居点评', 'Neighbour reviews')}: ${reviews}`);
    return {
        title: t(`${ref.zh_name || name} · 渥太华 ${ref.en_name || name} | 渥帮 JWD`, `${ref.en_name || name} in Ottawa | JustWeDo (JWD)`),
        description: clip(t(
            `渥太华${name}服务${sub ? `：${sub}` : ''}。共 ${providers} 家商家，看邻居点评和渥帮核实的资质，直接联系。不卖排名。`,
            `${name} in Ottawa${sub ? `: ${sub}` : ''}. ${providers} local ${providers === 1 ? 'business' : 'businesses'} with neighbour reviews and licences checked by JWD. Rankings are never for sale.`,
        ), 155),
        jsonLd: [breadcrumb(c, [[SITE_NAME(c), '/'], [t('找服务', 'Services'), '/category/service'], [name, `/category/${code}`]])],
        body: `<h1>${esc(name)}</h1>${factList(facts)}${sub ? `<p>${esc(sub)}</p>` : ''}${linkList(c, t('服务列表', 'Services'), rows.map(r => [`/service/${r.id}`, pick(r.title_zh, r.title_en)]))}`,
        // A category with nothing in it yet is a thin page: keep it out of the index.
        noindex: rows.length === 0,
    };
}

async function homePage(c: Ctx): Promise<PageMeta> {
    const { t, pick } = c;
    const [listings, posts] = await Promise.all([
        db<any[]>(c.env, `listing_masters?status=eq.PUBLISHED&select=id,title_zh,title_en&order=created_at.desc&limit=24`),
        db<any[]>(c.env, `community_posts?status=in.(ACTIVE,RESOLVED)&select=id,title,content&order=created_at.desc&limit=8`),
    ]);
    const d = DEFAULT_META(c);
    return {
        ...d,
        jsonLd: [ORG, WEBSITE],
        body: `<h1>${t('找靠谱的人，来渥帮', 'Find someone reliable? Come to JWD.')}</h1><p>${esc(d.description)}</p>`
            + linkList(c, t('热门服务', 'Popular services'), listings.map(r => [`/service/${r.id}`, pick(r.title_zh, r.title_en)]))
            + linkList(c, t('邻里动态', 'From neighbours'), posts.map(p => [`/community/${p.id}`, postTitle(p)])),
    };
}

const STATIC_PAGES: Record<string, [string, string, string, string]> = {
    '/about': ['关于渥帮', '渥帮是渥太华的邻里口碑圈：邻居点评，渥帮核实资质，不卖排名。', 'About JWD', "JWD is Ottawa's neighbour-trusted guide: neighbour reviews, licences checked by JWD, rankings never for sale."],
    '/help': ['帮助中心', '渥帮使用帮助：怎么找服务、写点评、发帖和联系商家。', 'Help centre', 'How to find services, write reviews, post and contact businesses on JWD.'],
    '/contact': ['联系我们', '联系渥帮团队。', 'Contact us', 'Get in touch with the JWD team.'],
    '/become-provider': ['免费入驻渥帮', '渥太华本地商家和达人免费入驻渥帮，让邻居找到你。不卖排名，靠真实点评说话。', 'List your business free', 'Ottawa businesses and pros list on JWD for free. No paid rankings: real neighbour reviews do the talking.'],
    '/legal/privacy': ['隐私政策', '渥帮隐私政策。', 'Privacy policy', 'JWD privacy policy.'],
    '/legal/terms': ['服务条款', '渥帮服务条款。', 'Terms of service', 'JWD terms of service.'],
};

function notFound(c: Ctx): PageMeta {
    return { title: c.t('页面不存在 | 渥帮 JWD', 'Page not found | JustWeDo (JWD)'), description: DEFAULT_META(c).description, noindex: true, status: 404 };
}

async function pageMeta(c: Ctx, path: string): Promise<PageMeta> {
    if (PRIVATE.test(path)) return { ...DEFAULT_META(c), noindex: true };
    if (path === '/') return homePage(c);
    if (path === '/community') return feedPage(c);
    if (path === '/discover' || path === '/search') return listPage(c, 'all');
    const s = STATIC_PAGES[path];
    if (s) return { title: `${c.t(s[0], s[2])} | ${SITE_NAME(c)}`, description: c.t(s[1], s[3]) };
    let m: RegExpMatchArray | null;
    if ((m = path.match(/^\/service\/([^/]+)$/))) return UUID.test(m[1]) ? listingPage(c, m[1]) : notFound(c);
    if ((m = path.match(/^\/provider\/([^/]+)$/))) return UUID.test(m[1]) ? providerPage(c, m[1]) : notFound(c);
    if ((m = path.match(/^\/community\/([^/]+)$/))) return UUID.test(m[1]) ? postPage(c, m[1]) : notFound(c);
    if ((m = path.match(/^\/category\/([^/]+)$/))) return listPage(c, m[1].toLowerCase());
    return notFound(c);
}

// ---------- HTML rewriting ----------
function rewrite(res: Response, meta: PageMeta, path: string, c: Ctx): Response {
    const canonical = `${SITE}${path}${c.q}`;
    const image = meta.image || DEFAULT_IMAGE;
    const graph = meta.jsonLd?.length ? JSON.stringify({ '@context': 'https://schema.org', '@graph': meta.jsonLd }).replace(/</g, '\\u003c') : '';
    const setContent = (v: string) => ({ element(el: any) { el.setAttribute('content', v); } });
    const alt = (hreflang: string, q: string) => `<link rel="alternate" hreflang="${hreflang}" href="${esc(`${SITE}${path}${q}`)}">`;

    const head = [
        `<link rel="canonical" href="${esc(canonical)}">`,
        // Language versions of this page (indexable pages only).
        ...(meta.noindex ? [] : [alt('zh-CN', '?lang=zh'), alt('en-CA', '?lang=en'), alt('x-default', '')]),
        `<meta property="og:url" content="${esc(canonical)}">`,
        `<meta property="og:locale" content="${c.lang === 'en' ? 'en_CA' : 'zh_CN'}">`,
        `<meta name="twitter:description" content="${esc(meta.description)}">`,
        meta.noindex ? '<meta name="robots" content="noindex, follow">' : '<meta name="robots" content="index, follow, max-image-preview:large">',
        graph ? `<script type="application/ld+json">${graph}</script>` : '',
    ].join('');

    const out = new HTMLRewriter()
        .on('html', { element(el: any) { el.setAttribute('lang', c.lang === 'en' ? 'en-CA' : 'zh-CN'); } })
        .on('title', { element(el: any) { el.setInnerContent(meta.title); } })
        .on('meta[name="description"]', setContent(meta.description))
        .on('meta[property="og:title"]', setContent(meta.title))
        .on('meta[name="twitter:title"]', setContent(meta.title))
        .on('meta[property="og:description"]', setContent(meta.description))
        .on('meta[property="og:image"]', setContent(image))
        .on('meta[name="twitter:image"]', setContent(image))
        .on('meta[property="og:type"]', setContent(meta.type || 'website'))
        .on('meta[property="og:site_name"]', setContent(SITE_NAME(c)))
        .on('head', { element(el: any) { el.append(head, { html: true }); } })
        .on('div#root', { element(el: any) { if (meta.body) el.setInnerContent(`<div data-ssr-summary>${meta.body}</div>`, { html: true }); } })
        .transform(res);

    const headers = new Headers(out.headers);
    headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
    headers.delete('content-length');
    if (meta.noindex) headers.set('X-Robots-Tag', 'noindex');
    return new Response(out.body, { status: meta.status || res.status, headers });
}

// ---------- sitemap ----------
async function sitemap(env: Env): Promise<Response> {
    const [listings, providers, posts] = await Promise.all([
        db<any[]>(env, 'listing_masters?status=eq.PUBLISHED&select=id,updated_at,provider_id,category_id&order=updated_at.desc&limit=5000'),
        db<any[]>(env, 'provider_profiles?status=eq.ACTIVE&select=id,updated_at&limit=5000'),
        db<any[]>(env, 'community_posts?status=in.(ACTIVE,RESOLVED)&select=id,updated_at,created_at&order=created_at.desc&limit=5000'),
    ]);
    const cats = await db<any[]>(env, 'ref_codes?type=in.(INDUSTRY,CATEGORY)&select=code_id,type,parent_id');
    // Only providers with at least one live listing have a page worth indexing.
    const withListings = new Set(listings.map(l => l.provider_id));
    // Category pages only when they hold something (empty ones are noindex).
    const used = new Set(listings.map(l => l.category_id).filter(Boolean));
    const catPaths = cats.filter(x => used.has(x.code_id) || (x.type === 'INDUSTRY' && cats.some(ch => ch.parent_id === x.code_id && used.has(ch.code_id))))
        .map(x => `/category/${x.code_id}`);
    const day = (s?: string) => (s ? String(s).slice(0, 10) : undefined);
    const newest = (rows: any[]) => rows.map(r => day(r.updated_at || r.created_at)).filter(Boolean).sort().pop();
    const pages: [string, string | undefined][] = [
        ['/', newest([...listings, ...posts])],
        ['/category/service', newest(listings)],
        ['/category/goods', newest(listings)],
        ['/discover', newest(listings)],
        ['/community', newest(posts)],
        ['/about', undefined], ['/help', undefined], ['/become-provider', undefined],
        ...catPaths.map(p => [p, newest(listings)] as [string, string | undefined]),
        ...listings.map(l => [`/service/${l.id}`, day(l.updated_at)] as [string, string | undefined]),
        ...providers.filter(p => withListings.has(p.id)).map(p => [`/provider/${p.id}`, day(p.updated_at)] as [string, string | undefined]),
        ...posts.map(p => [`/community/${p.id}`, day(p.updated_at || p.created_at)] as [string, string | undefined]),
    ];
    // Each page in its three versions, each listing all three as alternates.
    const variants: [string, string][] = [['x-default', ''], ['zh-CN', '?lang=zh'], ['en-CA', '?lang=en']];
    const alts = (p: string) => variants.map(([h, q]) => `<xhtml:link rel="alternate" hreflang="${h}" href="${SITE}${p}${q}"/>`).join('');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n`
        + pages.flatMap(([p, d]) => variants.map(([, q]) => `  <url><loc>${SITE}${p}${q}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}${alts(p)}</url>`)).join('\n')
        + '\n</urlset>\n';
    return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}

// ---------- entry ----------
export default {
    async fetch(req: Request, env: Env): Promise<Response> {
        const url = new URL(req.url);

        // One host: www → bare domain, path and query kept.
        if (url.hostname === 'www.justwedo.com') {
            return Response.redirect(`${SITE}${url.pathname}${url.search}`, 301);
        }

        if (url.pathname === '/sitemap.xml') {
            try { return await withTimeout(sitemap(env), 8000); }
            catch { return env.ASSETS.fetch(req); }
        }

        const isPage = (req.method === 'GET' || req.method === 'HEAD') && !/\.[a-z0-9]{2,8}$/i.test(url.pathname);
        const res = await env.ASSETS.fetch(req);
        if (!isPage || !(res.headers.get('content-type') || '').includes('text/html')) return res;

        const param = url.searchParams.get('lang');
        const explicit: Lang | null = param === 'en' || param === 'zh' ? param : null;
        const lang: Lang = explicit || 'zh';
        const c: Ctx = {
            env, lang,
            q: explicit ? `?lang=${explicit}` : '',
            t: (zh, en) => (lang === 'en' ? en : zh),
            pick: (zh, en) => (lang === 'en' ? first(en, zh) : first(zh, en)),
        };
        const path = url.pathname.replace(/\/+$/, '') || '/';

        let meta: PageMeta;
        try { meta = await withTimeout(pageMeta(c, path), LOOKUP_TIMEOUT_MS); }
        catch { meta = DEFAULT_META(c); }
        // Off production (workers.dev previews) nothing should be indexed.
        if (!PROD_HOSTS.has(url.hostname) && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') meta = { ...meta, noindex: true };
        return rewrite(res, meta, path, c);
    },
};
