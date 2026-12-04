/**
 * JWD edge worker (Cloudflare Workers, in front of the static SPA build).
 *
 * Why: the site is a client-rendered SPA, so every URL used to return the
 * same index.html with the homepage title. AI crawlers (ChatGPT, Perplexity,
 * Claude…) mostly don't run JS, and Google renders it late, so to them the
 * whole site looked like one page. This worker:
 *   1. 301s www.justwedo.com → justwedo.com (the bare host is the one
 *      registered with WeChat, see src/lib/wechatAuth.ts);
 *   2. serves a live /sitemap.xml built from the database;
 *   3. rewrites each page's HTML with its own title, description, canonical,
 *      Open Graph tags, JSON-LD and a plain-HTML summary of the content inside
 *      #root (React replaces it on mount, so people see the normal app; the
 *      summary is the same content, never different text for bots);
 *   4. marks private pages noindex and returns a real 404 for missing items.
 * Database reads use the public anon key (the same one shipped in the app
 * bundle) and only columns guests can already read. Every lookup is cached
 * at the edge for 5 minutes and gives up after 1.5 s, falling back to the
 * plain page, so a slow database never slows the site down.
 */

// Cloudflare runtime global (no @cloudflare/workers-types dependency needed).
declare const HTMLRewriter: any;

interface Env {
    ASSETS: { fetch: (req: Request) => Promise<Response> };
    SUPABASE_URL: string;
    SUPABASE_ANON_KEY: string;
}

const SITE = 'https://justwedo.com';
const PROD_HOSTS = new Set(['justwedo.com', 'www.justwedo.com']);
const DEFAULT_IMAGE = `${SITE}/pwa-icons/icon-512x512.png`;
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
    lang?: string;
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
const hasCjk = (s: string) => /[㐀-鿿]/.test(s);
const pick = (zh?: string | null, en?: string | null) => (zh && zh.trim()) || (en && en.trim()) || '';
const abs = (u?: string | null) => (!u ? undefined : /^https?:\/\//.test(u) ? u : `${SITE}${u.startsWith('/') ? '' : '/'}${u}`);
const paras = (text: string, max = 2500) => clip(text, max).split('\n').filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');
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

const breadcrumb = (items: [string, string][]) => ({
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${url}` })),
});
const linkList = (heading: string, links: [string, string][]) =>
    links.length ? `<h2>${esc(heading)}</h2><ul>${links.map(([href, t]) => `<li><a href="${esc(href)}">${esc(t)}</a></li>`).join('')}</ul>` : '';

const DEFAULT_META: PageMeta = {
    title: '找靠谱的人，来渥帮 | 连接邻里 · 发现专业',
    description: '首都地区的邻里口碑圈：找服务看邻居点评和渥帮人工核实的资质，也能问邻居、淘二手。不卖排名。',
};

const TYPE_LABEL: Record<string, [string, string]> = {
    service: ['找服务', 'Services'],
    goods: ['淘二手', 'Second-hand'],
    secondhand: ['淘二手', 'Second-hand'],
    products: ['本地好物', 'Local products'],
    task: ['邻里互助', 'Neighbour help'],
    rental: ['租闲置', 'Rentals'],
};
const GOODS_KEYS = new Set(['goods', 'secondhand', 'products']);

// ---------- per-route content ----------
async function listingPage(env: Env, id: string): Promise<PageMeta> {
    const cols = 'id,title_zh,title_en,description_zh,description_en,images,type,category_id,rating,review_count,location_address,updated_at,status,provider_id';
    const [rows, items, reviews] = await Promise.all([
        db<any[]>(env, `listing_masters?id=eq.${id}&status=eq.PUBLISHED&select=${cols}`),
        db<any[]>(env, `listing_items?master_id=eq.${id}&select=name_zh,name_en,price_amount,price_currency,price_unit,status&order=sort_order.asc&limit=20`),
        db<any[]>(env, `reviews?listing_id=eq.${id}&select=rating,content,created_at&order=created_at.desc&limit=5`),
    ]);
    const m = rows[0];
    if (!m) return { ...notFound() };
    const [provider] = m.provider_id ? await db<any[]>(env, `provider_profiles?id=eq.${m.provider_id}&select=id,business_name_zh,business_name_en,is_verified,location_address,service_radius_km`) : [];

    const title = pick(m.title_zh, m.title_en);
    const desc = stripHtml(pick(m.description_zh, m.description_en));
    const providerName = provider ? pick(provider.business_name_zh, provider.business_name_en) : '';
    const area = m.location_address || provider?.location_address || 'Ottawa';
    const prices = items.filter(i => i.price_amount > 0 && i.status !== 'ARCHIVED');
    const minPrice = prices.length ? Math.min(...prices.map(i => i.price_amount)) / 100 : null;
    const currency = prices[0]?.price_currency || 'CAD';
    const isGoods = m.type === 'GOODS';
    const typeKey = isGoods ? 'goods' : 'service';
    const image = abs(m.images?.[0]);
    const reviewCount = Number(m.review_count) || 0;

    const facts: string[] = [];
    if (providerName) facts.push(`${hasCjk(title) ? '提供者' : 'Provider'}: <a href="/provider/${esc(provider.id)}">${esc(providerName)}</a>`);
    facts.push(`${hasCjk(title) ? '地区' : 'Area'}: ${esc(area)}`);
    if (minPrice != null) facts.push(`${hasCjk(title) ? '价格' : 'Price'}: ${esc(currency)} $${minPrice.toFixed(2).replace(/\.00$/, '')}${prices.length > 1 ? '+' : ''}`);
    if (reviewCount > 0) facts.push(`${hasCjk(title) ? '邻居点评' : 'Neighbour reviews'}: ${reviewCount} · ${Number(m.rating).toFixed(1)}/5`);
    if (provider?.is_verified) facts.push(hasCjk(title) ? '资质：渥帮已核实' : 'Licence checked by JWD');

    const node: any = {
        '@type': isGoods ? 'Product' : 'Service',
        '@id': `${SITE}/service/${m.id}`,
        name: title,
        description: clip(oneLine(desc), 500),
        url: `${SITE}/service/${m.id}`,
        ...(image ? { image } : {}),
        ...(isGoods ? {} : { areaServed: { '@type': 'Place', name: area }, serviceType: m.category_id || undefined }),
        ...(provider ? {
            [isGoods ? 'brand' : 'provider']: {
                '@type': isGoods ? 'Brand' : 'LocalBusiness', name: providerName, url: `${SITE}/provider/${provider.id}`,
                ...(isGoods ? {} : { address: { '@type': 'PostalAddress', addressLocality: provider.location_address || 'Ottawa', addressRegion: 'ON', addressCountry: 'CA' } }),
            },
        } : {}),
        ...(minPrice != null ? { offers: { '@type': 'Offer', price: minPrice, priceCurrency: currency, url: `${SITE}/service/${m.id}`, ...(isGoods ? { availability: 'https://schema.org/InStock' } : {}) } } : {}),
    };
    if (reviewCount >= MIN_REVIEWS_FOR_RATING && Number(m.rating) > 0) {
        node.aggregateRating = { '@type': 'AggregateRating', ratingValue: Number(m.rating).toFixed(1), reviewCount, bestRating: 5, worstRating: 1 };
        node.review = reviews.filter(r => r.content).map(r => ({ '@type': 'Review', reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5 }, reviewBody: clip(oneLine(stripHtml(r.content)), 300), datePublished: r.created_at?.slice(0, 10), author: { '@type': 'Person', name: hasCjk(title) ? '邻居' : 'Neighbour' } }));
    }

    const reviewHtml = reviews.filter(r => r.content).length
        ? `<h2>${hasCjk(title) ? '邻居点评' : 'Neighbour reviews'}</h2><ul>${reviews.filter(r => r.content).map(r => `<li>${esc(r.rating)}/5 · ${esc(clip(oneLine(stripHtml(r.content)), 300))}</li>`).join('')}</ul>` : '';
    const itemHtml = items.length > 1 ? `<h2>${hasCjk(title) ? '项目' : 'Options'}</h2><ul>${items.map(i => `<li>${esc(pick(i.name_zh, i.name_en))}${i.price_amount > 0 ? ` · $${(i.price_amount / 100).toFixed(2).replace(/\.00$/, '')}${i.price_unit && i.price_unit !== 'item' ? ' / ' + esc(i.price_unit) : ''}` : ''}</li>`).join('')}</ul>` : '';
    const [zhT, enT] = TYPE_LABEL[typeKey];

    return {
        title: `${title}${providerName && !title.includes(providerName) ? ' · ' + providerName : ''} | 渥帮 JWD`,
        description: clip(oneLine(desc) || `${title} · ${area}`, 155),
        image, type: isGoods ? 'product' : 'website', lang: hasCjk(title + desc) ? 'zh-CN' : 'en-CA',
        jsonLd: [node, breadcrumb([['渥帮 JWD', '/'], [hasCjk(title) ? zhT : enT, `/category/${typeKey}`], [title, `/service/${m.id}`]])],
        body: `<article><h1>${esc(title)}</h1><ul>${facts.map(f => `<li>${f}</li>`).join('')}</ul>${paras(desc)}${itemHtml}${reviewHtml}</article>`,
    };
}

async function providerPage(env: Env, id: string): Promise<PageMeta> {
    const [rows, listings] = await Promise.all([
        db<any[]>(env, `provider_profiles?id=eq.${id}&status=eq.ACTIVE&select=id,business_name_zh,business_name_en,description_zh,description_en,is_verified,location_address,service_radius_km,updated_at`),
        db<any[]>(env, `listing_masters?provider_id=eq.${id}&status=eq.PUBLISHED&select=id,title_zh,title_en,images,rating,review_count&order=created_at.desc&limit=50`),
    ]);
    const p = rows[0];
    if (!p) return notFound();
    const name = pick(p.business_name_zh, p.business_name_en);
    const desc = stripHtml(pick(p.description_zh, p.description_en));
    const zh = hasCjk(name + desc);
    const area = p.location_address || 'Ottawa';
    const image = abs(listings.find(l => l.images?.length)?.images[0]);
    const reviewTotal = listings.reduce((n, l) => n + (Number(l.review_count) || 0), 0);
    const ratingAvg = reviewTotal ? listings.reduce((s, l) => s + (Number(l.rating) || 0) * (Number(l.review_count) || 0), 0) / reviewTotal : 0;

    const node: any = {
        '@type': 'LocalBusiness',
        '@id': `${SITE}/provider/${p.id}`,
        name, url: `${SITE}/provider/${p.id}`,
        description: clip(oneLine(desc), 500),
        ...(image ? { image } : {}),
        address: { '@type': 'PostalAddress', addressLocality: area, addressRegion: 'ON', addressCountry: 'CA' },
        areaServed: { '@type': 'Place', name: area },
        makesOffer: listings.slice(0, 20).map(l => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: pick(l.title_zh, l.title_en), url: `${SITE}/service/${l.id}` } })),
    };
    if (reviewTotal >= MIN_REVIEWS_FOR_RATING && ratingAvg > 0) {
        node.aggregateRating = { '@type': 'AggregateRating', ratingValue: ratingAvg.toFixed(1), reviewCount: reviewTotal, bestRating: 5, worstRating: 1 };
    }
    const facts = [`${zh ? '地区' : 'Area'}: ${esc(area)}`];
    if (reviewTotal) facts.push(`${zh ? '邻居点评' : 'Neighbour reviews'}: ${reviewTotal} · ${ratingAvg.toFixed(1)}/5`);
    if (p.is_verified) facts.push(zh ? '资质：渥帮已核实' : 'Licence checked by JWD');

    return {
        title: `${name} | 渥帮 JWD`,
        description: clip(oneLine(desc) || `${name} · ${area}`, 155),
        image, type: 'profile', lang: zh ? 'zh-CN' : 'en-CA',
        jsonLd: [node, breadcrumb([['渥帮 JWD', '/'], [zh ? '找服务' : 'Services', '/category/service'], [name, `/provider/${p.id}`]])],
        body: `<article><h1>${esc(name)}</h1><ul>${facts.map(f => `<li>${f}</li>`).join('')}</ul>${paras(desc)}${linkList(zh ? '服务' : 'Services', listings.map(l => [`/service/${l.id}`, pick(l.title_zh, l.title_en)]))}</article>`,
    };
}

async function postPage(env: Env, id: string): Promise<PageMeta> {
    const rows = await db<any[]>(env, `community_posts?id=eq.${id}&status=in.(ACTIVE,RESOLVED)&select=id,title,content,images,post_type,created_at,updated_at,expires_at,author:user_profiles!author_id(name)`);
    const p = rows[0];
    if (!p) return notFound();
    const text = stripHtml(p.content || '');
    const title = (p.title || '').trim() || clip(oneLine(text), 30);
    const zh = hasCjk(title + text);
    const image = abs(p.images?.[0]);
    const author = p.author?.name || (zh ? '邻居' : 'Neighbour');
    const expired = !!p.expires_at && new Date(p.expires_at).getTime() <= Date.now();
    // Links the author put in the post (sources) stay crawlable.
    const links = [...String(p.content || '').matchAll(/<a\s[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)].slice(0, 10)
        .map(([, href, t]) => `<li><a href="${esc(href)}" rel="nofollow noopener">${esc(stripHtml(t) || href)}</a></li>`).join('');

    return {
        title: `${title} | 渥帮邻里圈`,
        description: clip(oneLine(text) || title, 155),
        image, type: 'article', lang: zh ? 'zh-CN' : 'en-CA',
        jsonLd: [{
            '@type': 'DiscussionForumPosting',
            '@id': `${SITE}/community/${p.id}`,
            headline: clip(title, 110),
            text: clip(oneLine(text), 1000),
            url: `${SITE}/community/${p.id}`,
            datePublished: p.created_at,
            dateModified: p.updated_at || p.created_at,
            ...(image ? { image } : {}),
            author: { '@type': 'Person', name: author },
            publisher: { '@id': `${SITE}/#org` },
            inLanguage: zh ? 'zh-CN' : 'en-CA',
        }, breadcrumb([['渥帮 JWD', '/'], [zh ? '邻里圈' : 'Neighbours', '/community'], [clip(title, 60), `/community/${p.id}`]])],
        body: `<article><h1>${esc(title)}</h1><p>${esc(author)} · <time datetime="${esc(p.created_at)}">${esc(String(p.created_at).slice(0, 10))}</time>${expired ? (zh ? ' · 已过期' : ' · Expired') : ''}</p>${paras(text, 4000)}${links ? `<h2>${zh ? '来源' : 'Sources'}</h2><ul>${links}</ul>` : ''}</article>`,
    };
}

async function feedPage(env: Env): Promise<PageMeta> {
    const posts = await db<any[]>(env, `community_posts?status=in.(ACTIVE,RESOLVED)&select=id,title,content&order=created_at.desc&limit=30`);
    return {
        title: '邻里圈 · 渥太华邻居的真实分享 | 渥帮 JWD',
        description: '渥太华邻居分享的生活经验、本地活动和实用提醒：冬季防冻、铲雪、市集活动、油价动态……来自真实邻居，也欢迎你来分享。',
        jsonLd: [breadcrumb([['渥帮 JWD', '/'], ['邻里圈', '/community']])],
        body: `<h1>邻里圈</h1>${linkList('最新分享', posts.map(p => [`/community/${p.id}`, (p.title || '').trim() || clip(oneLine(stripHtml(p.content || '')), 30)]))}`,
    };
}

async function listPage(env: Env, typeKey: string): Promise<PageMeta> {
    // Numeric keys are ref_codes: an INDUSTRY (its child CATEGORY rows hang off
    // parent_id) or a single CATEGORY. Pillar words (service, goods…) are types.
    if (/^\d+$/.test(typeKey)) return categoryPage(env, typeKey);
    const dbType = GOODS_KEYS.has(typeKey) ? 'GOODS' : typeKey === 'service' ? 'SERVICE' : null;
    const label = TYPE_LABEL[typeKey];
    const q = `listing_masters?status=eq.PUBLISHED${dbType ? `&type=eq.${dbType}` : ''}&select=id,title_zh,title_en&order=created_at.desc&limit=100`;
    const rows = await db<any[]>(env, q);
    const name = label ? label[0] : '发现';
    const path = label ? `/category/${typeKey}` : '/discover';
    return {
        title: label ? `${name} · 渥太华 ${label[1]} | 渥帮 JWD` : '发现渥太华本地服务和二手 | 渥帮 JWD',
        description: dbType === 'GOODS'
            ? '渥太华邻居的二手闲置和本地好物，直接和卖家聊。'
            : '渥太华本地服务：看邻居点评和渥帮核实的资质，直接联系商家。不卖排名。',
        jsonLd: [breadcrumb([['渥帮 JWD', '/'], [name, path]])],
        body: `<h1>${esc(name)}</h1>${linkList(dbType === 'GOODS' ? '最新二手' : '服务列表', rows.map(r => [`/service/${r.id}`, pick(r.title_zh, r.title_en)]))}`,
    };
}

async function categoryPage(env: Env, code: string): Promise<PageMeta> {
    const [ref] = await db<any[]>(env, `ref_codes?code_id=eq.${code}&select=code_id,type,zh_name,en_name`);
    if (!ref) return notFound();
    const children = ref.type === 'INDUSTRY' ? await db<any[]>(env, `ref_codes?parent_id=eq.${code}&type=eq.CATEGORY&select=code_id,zh_name`) : [];
    const ids = [code, ...children.map(c => c.code_id)];
    const rows = await db<any[]>(env, `listing_masters?status=eq.PUBLISHED&category_id=in.(${ids.join(',')})&select=id,title_zh,title_en&order=created_at.desc&limit=100`);
    const zhName = ref.zh_name || ref.en_name, enName = ref.en_name || ref.zh_name;
    const sub = children.map(c => c.zh_name).filter(Boolean).slice(0, 8).join('、');
    return {
        title: `${zhName} · 渥太华 ${enName} | 渥帮 JWD`,
        description: clip(`渥太华${zhName}服务${sub ? `：${sub}` : ''}。看邻居点评和渥帮核实的资质，直接联系商家。不卖排名。`, 155),
        jsonLd: [breadcrumb([['渥帮 JWD', '/'], ['找服务', '/category/service'], [zhName, `/category/${code}`]])],
        body: `<h1>${esc(zhName)} · ${esc(enName)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}${linkList('服务列表', rows.map(r => [`/service/${r.id}`, pick(r.title_zh, r.title_en)]))}`,
        // A category with nothing in it yet is a thin page: keep it out of the index.
        noindex: rows.length === 0,
    };
}

async function homePage(env: Env): Promise<PageMeta> {
    const [listings, posts] = await Promise.all([
        db<any[]>(env, `listing_masters?status=eq.PUBLISHED&select=id,title_zh,title_en&order=created_at.desc&limit=24`),
        db<any[]>(env, `community_posts?status=in.(ACTIVE,RESOLVED)&select=id,title,content&order=created_at.desc&limit=8`),
    ]);
    return {
        ...DEFAULT_META,
        jsonLd: [ORG, WEBSITE],
        body: `<h1>找靠谱的人，来渥帮</h1><p>${esc(DEFAULT_META.description)}</p>`
            + linkList('热门服务', listings.map(r => [`/service/${r.id}`, pick(r.title_zh, r.title_en)]))
            + linkList('邻里动态', posts.map(p => [`/community/${p.id}`, (p.title || '').trim() || clip(oneLine(stripHtml(p.content || '')), 30)])),
    };
}

const STATIC_PAGES: Record<string, PageMeta> = {
    '/about': { title: '关于渥帮 | 渥帮 JWD', description: '渥帮是渥太华的邻里口碑圈：邻居点评，渥帮核实资质，不卖排名。' },
    '/help': { title: '帮助中心 | 渥帮 JWD', description: '渥帮使用帮助：怎么找服务、写点评、发帖和联系商家。' },
    '/contact': { title: '联系我们 | 渥帮 JWD', description: '联系渥帮团队。' },
    '/become-provider': { title: '免费入驻渥帮 | 渥帮 JWD', description: '渥太华本地商家和达人免费入驻渥帮，让邻居找到你。不卖排名，靠真实点评说话。' },
    '/legal/privacy': { title: '隐私政策 | 渥帮 JWD', description: '渥帮隐私政策。' },
    '/legal/terms': { title: '服务条款 | 渥帮 JWD', description: '渥帮服务条款。' },
};

function notFound(): PageMeta {
    return { title: '页面不存在 | 渥帮 JWD', description: DEFAULT_META.description, noindex: true, status: 404 };
}

async function pageMeta(url: URL, env: Env): Promise<PageMeta> {
    const path = url.pathname.replace(/\/+$/, '') || '/';
    if (PRIVATE.test(path)) return { ...DEFAULT_META, noindex: true };
    if (path === '/') return homePage(env);
    if (path === '/community') return feedPage(env);
    if (path === '/discover' || path === '/search') return listPage(env, 'all');
    if (STATIC_PAGES[path]) return STATIC_PAGES[path];
    let m: RegExpMatchArray | null;
    if ((m = path.match(/^\/service\/([^/]+)$/))) return UUID.test(m[1]) ? listingPage(env, m[1]) : notFound();
    if ((m = path.match(/^\/provider\/([^/]+)$/))) return UUID.test(m[1]) ? providerPage(env, m[1]) : notFound();
    if ((m = path.match(/^\/community\/([^/]+)$/))) return UUID.test(m[1]) ? postPage(env, m[1]) : notFound();
    if ((m = path.match(/^\/category\/([^/]+)$/))) return listPage(env, m[1].toLowerCase());
    return notFound();
}

// ---------- HTML rewriting ----------
function rewrite(res: Response, meta: PageMeta, url: URL): Response {
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const canonical = `${SITE}${path === '/' ? '/' : path}`;
    const image = meta.image || DEFAULT_IMAGE;
    const graph = meta.jsonLd?.length ? JSON.stringify({ '@context': 'https://schema.org', '@graph': meta.jsonLd }).replace(/</g, '\\u003c') : '';
    const setContent = (v: string) => ({ element(el: any) { el.setAttribute('content', v); } });

    const head = [
        `<link rel="canonical" href="${esc(canonical)}">`,
        `<meta property="og:url" content="${esc(canonical)}">`,
        `<meta name="twitter:description" content="${esc(meta.description)}">`,
        meta.noindex ? '<meta name="robots" content="noindex, follow">' : '<meta name="robots" content="index, follow, max-image-preview:large">',
        graph ? `<script type="application/ld+json">${graph}</script>` : '',
    ].join('');

    const out = new HTMLRewriter()
        .on('html', { element(el: any) { if (meta.lang) el.setAttribute('lang', meta.lang); } })
        .on('title', { element(el: any) { el.setInnerContent(meta.title); } })
        .on('meta[name="description"]', setContent(meta.description))
        .on('meta[property="og:title"]', setContent(meta.title))
        .on('meta[name="twitter:title"]', setContent(meta.title))
        .on('meta[property="og:description"]', setContent(meta.description))
        .on('meta[property="og:image"]', setContent(image))
        .on('meta[name="twitter:image"]', setContent(image))
        .on('meta[property="og:type"]', setContent(meta.type || 'website'))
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
        db<any[]>(env, 'listing_masters?status=eq.PUBLISHED&select=id,updated_at,provider_id&order=updated_at.desc&limit=5000'),
        db<any[]>(env, 'provider_profiles?status=eq.ACTIVE&select=id,updated_at&limit=5000'),
        db<any[]>(env, 'community_posts?status=in.(ACTIVE,RESOLVED)&select=id,updated_at,created_at&order=created_at.desc&limit=5000'),
    ]);
    // Only providers with at least one live listing have a page worth indexing.
    const withListings = new Set(listings.map(l => l.provider_id));
    const day = (s?: string) => (s ? String(s).slice(0, 10) : undefined);
    const newest = (rows: any[]) => rows.map(r => day(r.updated_at || r.created_at)).filter(Boolean).sort().pop();
    const urls: [string, string | undefined][] = [
        ['/', newest([...listings, ...posts])],
        ['/category/service', newest(listings)],
        ['/category/goods', newest(listings)],
        ['/discover', newest(listings)],
        ['/community', newest(posts)],
        ['/about', undefined], ['/help', undefined], ['/become-provider', undefined],
        ...listings.map(l => [`/service/${l.id}`, day(l.updated_at)] as [string, string | undefined]),
        ...providers.filter(p => withListings.has(p.id)).map(p => [`/provider/${p.id}`, day(p.updated_at)] as [string, string | undefined]),
        ...posts.map(p => [`/community/${p.id}`, day(p.updated_at || p.created_at)] as [string, string | undefined]),
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`
        + urls.map(([u, d]) => `  <url><loc>${SITE}${u}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}</url>`).join('\n')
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

        let meta: PageMeta;
        try { meta = await withTimeout(pageMeta(url, env), LOOKUP_TIMEOUT_MS); }
        catch { meta = { ...DEFAULT_META }; }
        // Off production (workers.dev previews) nothing should be indexed.
        if (!PROD_HOSTS.has(url.hostname) && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') meta = { ...meta, noindex: true };
        return rewrite(res, meta, url);
    },
};
