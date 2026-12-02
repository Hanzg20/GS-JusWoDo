import { Helmet } from 'react-helmet-async';
import { useConfigStore } from '@/stores/configStore';
import { useLocation } from 'react-router-dom';

interface SEOProps {
    title?: string;
    description?: string;
    image?: string;
    type?: 'website' | 'article' | 'product' | 'profile';
    keywords?: string[];
    noindex?: boolean;
}

const SEO = ({
    title,
    description,
    image,
    type = 'website',
    keywords = [],
    noindex = false
}: SEOProps) => {
    const { language } = useConfigStore();
    const location = useLocation();

    // Defaults
    const siteName = language === 'zh' ? '渥帮 JWD' : 'JustWeDo Ottawa & Kanata';
    // Brand copy chosen by the user on 2026-12-02. index.html repeats it for
    // crawlers that don't run JS; keep both in sync.
    const defaultTitle = language === 'zh'
        ? '找靠谱的人，来渥帮 | 连接邻里 · 发现专业'
        : 'JustWeDo (JWD) · Find someone reliable in Ottawa | Connect · Help · Grow';
    const defaultDescription = language === 'zh'
        ? '首都地区的邻里口碑圈：找服务看邻居点评和渥帮人工核实的资质，也能问邻居、淘二手。不卖排名。'
        : "Ottawa–Gatineau's neighbour-trusted guide: find services with neighbour reviews and licences checked by JWD, ask neighbours, or buy second-hand. Rankings are never for sale.";
    const defaultImage = 'https://www.justwedo.com/pwa-icons/icon-512x512.png';
    const siteUrl = 'https://www.justwedo.com';

    const defaultKeywords = [
        'Ottawa local services', 'Kanata handyman', 'Kanata Lakes cleaning',
        '渥太华本地服务', 'Kanata 邻里互助', '渥太华清洁', '渥太华维修',
        '渥太华铲雪', 'Ottawa community help', 'JustWeDo', '渥帮',
        'Gatineau community services', 'Ottawa-Gatineau', 'National Capital Region services',
        '加蒂诺', '渥太华点评', 'Ottawa reviews'
    ];

    const allKeywords = Array.from(new Set([...defaultKeywords, ...keywords]));
    const fullTitle = title ? `${title} | ${siteName}` : defaultTitle;
    const fullDescription = description || defaultDescription;
    const fullImage = image || defaultImage;
    const fullUrl = `${siteUrl}${location.pathname}`;

    // Schema.org LocalBusiness / Community Organization
    const jsonLdSchema = {
        "@context": "https://schema.org",
        "@type": "LocalBusiness",
        "name": "渥帮 JWD (JustWeDo)",
        "url": siteUrl,
        "logo": `${siteUrl}/logo.png`,
        "image": fullImage,
        "description": fullDescription,
        "address": {
            "@type": "PostalAddress",
            "addressLocality": "Ottawa",
            "addressRegion": "ON",
            "addressCountry": "CA"
        },
        "areaServed": [
            { "@type": "AdministrativeArea", "name": "Ottawa" },
            { "@type": "AdministrativeArea", "name": "Kanata" },
            { "@type": "AdministrativeArea", "name": "Kanata Lakes" },
            { "@type": "AdministrativeArea", "name": "Stittsville" },
            { "@type": "AdministrativeArea", "name": "Barrhaven" },
            { "@type": "AdministrativeArea", "name": "Nepean" },
            // Forward-looking per the 2026-09-15 Ottawa–Gatineau brand
            // decision — real node coverage is still 1/37 as of this
            // writing, so this is aspirational positioning, not a claim
            // that Gatineau service coverage is already built out.
            { "@type": "AdministrativeArea", "name": "Gatineau" }
        ],
        "knowsLanguage": ["zh-CN", "en-CA"]
    };

    return (
        <Helmet>
            {/* Standard Metadata */}
            <title>{fullTitle}</title>
            <meta name="description" content={fullDescription} />
            <meta name="keywords" content={allKeywords.join(', ')} />
            <link rel="canonical" href={fullUrl} />
            <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=5" />

            {/* Robots */}
            {noindex && <meta name="robots" content="noindex, nofollow" />}

            {/* Open Graph / Facebook */}
            <meta property="og:type" content={type} />
            <meta property="og:title" content={title || defaultTitle} />
            <meta property="og:description" content={fullDescription} />
            <meta property="og:image" content={fullImage} />
            <meta property="og:url" content={fullUrl} />
            <meta property="og:site_name" content={siteName} />
            <meta property="og:locale" content={language === 'zh' ? 'zh_CN' : 'en_CA'} />

            {/* Twitter */}
            <meta name="twitter:card" content="summary_large_image" />
            <meta name="twitter:title" content={title || defaultTitle} />
            <meta name="twitter:description" content={fullDescription} />
            <meta name="twitter:image" content={fullImage} />

            {/* JSON-LD Local Business Schema */}
            <script type="application/ld+json">
                {JSON.stringify(jsonLdSchema)}
            </script>
        </Helmet>
    );
};

export default SEO;
