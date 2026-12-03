import { useState, useEffect, useMemo } from "react";
import SEO from "@/components/SEO";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { useListingStore } from "@/stores/listingStore";
import { useCommunity } from "@/context/CommunityContext";
import { useConfigStore, browseNodeId } from "@/stores/configStore";
import { ArrowRight, ClipboardList, Flame, Handshake, KeyRound, MessagesSquare, Package, Sparkles, Tag } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { HomeSection } from "@/components/home/HomeSection";
import { ServiceCategories } from "@/components/home/ServiceCategories";
import { MasonryGrid } from "@/components/Community/MasonryGrid";
import { pickHomePosts } from "@/lib/homePosts";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { repositoryFactory } from "@/services/repositories/factory";
import { motion } from "framer-motion";
import { BentoHero } from "@/components/home/BentoHero";
import { useEnrichedListings } from "@/hooks/useEnrichedListings";
import { sortByTrending } from "@/lib/trending";
import { getShownKind, PROVIDER_KINDS } from "@/lib/providerKind";
import { PROVIDER_KIND_ICONS, PROVIDER_KIND_TONES } from "@/lib/providerKindIcons";
import { DEFAULT_TONE, PRODUCT_TONE, SECONDHAND_TONE, TYPE_TONES } from "@/config/cardTones";
import { isWeChatMiniProgramWebview } from "@/lib/wechatShare";
import { useProviderStore } from "@/stores/providerStore";
import { useCommunityPostStore } from "@/stores/communityPostStore";
import { HOME_HIDDEN_CATEGORY_IDS, HOME_HIDDEN_POST_IDS } from "@/config/homeHiddenPosts";
import { ListingMaster } from "@/types/domain";

const CARDS_PER_SECTION = 4;
// Same widths as the listing cards above: 4 across on desktop, 2 on phones.
const HOME_POST_COLUMNS = { default: 4, 1024: 3, 768: 2 };
const HOT_TONE = '8 78% 44%';

const isSecondhand = (l: ListingMaster) => l.type === 'GOODS' && l.attributes?.goodsTier !== 'PRODUCT';

const Index = () => {
  const navigate = useNavigate();
  const { listings, setListings } = useListingStore();
  const { activeNodeId } = useCommunity();
  const { refCodes, setRefCodes, language } = useConfigStore();
  const { providers } = useProviderStore();
  const { posts, fetchFeed } = useCommunityPostStore();
  const [isLoading, setIsLoading] = useState(true);
  const [refCodesFailed, setRefCodesFailed] = useState(false);

  const isZh = language === 'zh';

  // Localization Dictionary
  const t = {
    emptyTitle: isZh ? 'Ottawa & Kanata 社区建设中' : 'Community Under Construction',
    emptyDesc: isZh ? '欢迎发布第一条本地服务或需求帖' : 'Be the first to post a local service or need',
    beFirst: isZh ? '发布需求或服务' : 'Post a Need or Service',
  };

  // Load ref codes on mount
  useEffect(() => {
    const loadRefCodes = async () => {
      try {
        const refCodeRepo = repositoryFactory.getRefCodeRepository();
        const codes = await refCodeRepo.getAll();
        setRefCodes(codes);
      } catch (error) {
        console.error('Failed to load ref codes:', error);
        setRefCodesFailed(true);
      }
    };

    if (refCodes.length === 0) {
      loadRefCodes();
    }
  }, [refCodes.length, setRefCodes]);

  // Load listings for current node
  useEffect(() => {
    let isCurrent = true; // false once the neighborhood changes or the visitor leaves
    const loadNodeListings = async () => {
      setIsLoading(true);
      try {
        const listingRepo = repositoryFactory.getListingRepository();
        const nodeListings = await listingRepo.getByNode(browseNodeId(activeNodeId));
        if (isCurrent) setListings(nodeListings);
      } catch (error) {
        console.error('Failed to load node listings:', error);
      } finally {
        if (isCurrent) setIsLoading(false);
      }
    };

    loadNodeListings();
    return () => { isCurrent = false; };
  }, [activeNodeId, setListings]);

  // Neighbor posts. Not in the Mini Program, whose review treats a social
  // feed as a category we don't hold.
  const showPosts = !isWeChatMiniProgramWebview();
  useEffect(() => {
    if (showPosts) fetchFeed({ nodeId: browseNodeId(activeNodeId), scope: 'nearby' });
  }, [showPosts, activeNodeId, fetchFeed]);
  // Four fresh posts, picked by pickHomePosts (no pinned or expired posts, max two per author, pictures first).
  const homePosts = useMemo(() => pickHomePosts(posts, HOME_HIDDEN_POST_IDS), [posts]);
  const homeListings = useMemo(() => listings.filter(l => !HOME_HIDDEN_CATEGORY_IDS.has(l.categoryId)), [listings]);

  // Trending, then one section per provider identity and listing type, so a
  // batch of new services can't push everything else off the page. Cards
  // aren't repeated. A section that can show all its cards keeps them, or
  // Trending could take its only one. Sections with nothing are left out.
  const sections = useMemo(() => {
    const ranked = sortByTrending(homeListings);
    const kindOf = new Map(providers.map(p => [p.id, getShownKind(p, true)?.id]));
    const isService = (l: ListingMaster) => l.type === 'SERVICE' || l.type === 'CONSULTATION';
    const join = { label: isZh ? '入驻展示你的服务' : 'List your services', to: '/become-provider' };

    const categories = [
      ...PROVIDER_KINDS.map(kind => ({
        title: isZh ? kind.zh : kind.en,
        icon: PROVIDER_KIND_ICONS[kind.id],
        tone: PROVIDER_KIND_TONES[kind.id],
        to: `/category/service?kind=${kind.id}`,
        matches: (l: ListingMaster) => isService(l) && kindOf.get(l.providerId) === kind.id,
        cta: join,
      })),
      {
        // Only until providers load, or if they can't.
        title: isZh ? '本地服务' : 'Services', icon: Handshake, tone: DEFAULT_TONE, to: '/category/service',
        matches: (l: ListingMaster) => isService(l) && !kindOf.get(l.providerId), cta: join,
      },
      {
        title: isZh ? '产品' : 'Products', icon: Package, tone: PRODUCT_TONE, to: '/category/products',
        matches: (l: ListingMaster) => l.type === 'GOODS' && !isSecondhand(l),
        cta: { label: isZh ? '入驻展示你的产品' : 'List your products', to: '/become-provider' },
      },
      {
        title: isZh ? '闲置' : 'Secondhand', icon: Tag, tone: SECONDHAND_TONE, to: '/category/secondhand',
        matches: isSecondhand,
        cta: { label: isZh ? '发布你的闲置' : 'Sell something', to: '/publish?type=GOODS' },
      },
      {
        title: isZh ? '租赁' : 'Rentals', icon: KeyRound, tone: TYPE_TONES.RENTAL, to: '/category/rental',
        matches: (l: ListingMaster) => l.type === 'RENTAL',
        cta: { label: isZh ? '发布租赁' : 'List a rental', to: '/publish?type=RENTAL' },
      },
      {
        title: isZh ? '任务' : 'Tasks', icon: ClipboardList, tone: TYPE_TONES.TASK, to: '/community',
        matches: (l: ListingMaster) => l.type === 'TASK',
        cta: { label: isZh ? '发布任务' : 'Post a task', to: '/publish' },
      },
    ];

    const groups = categories.map(({ matches, ...section }) => ({ section, all: ranked.filter(matches) }));
    const kept = new Set(groups.filter(g => g.all.length <= CARDS_PER_SECTION).flatMap(g => g.all));
    const trending = ranked.filter(l => !kept.has(l)).slice(0, CARDS_PER_SECTION);

    return [
      { title: isZh ? '热门推荐' : 'Trending', icon: Flame, tone: HOT_TONE, to: '/discover', cta: undefined, items: trending },
      ...groups.map(({ section, all }) => ({
        ...section,
        items: all.filter(l => !trending.includes(l)).slice(0, CARDS_PER_SECTION),
      })),
    ].filter(section => section.items.length > 0);
  }, [homeListings, providers, isZh]);

  // One call for every section: it fetches the cards' prices.
  const shownListings = useMemo(() => sections.flatMap(section => section.items), [sections]);
  const enrichedListings = useEnrichedListings(shownListings);
  const enrichedById = new Map(enrichedListings.map(l => [l.id, l]));

  const neighbourPosts = showPosts && homePosts.length > 0 ? (
    <HomeSection
      key="neighbour-posts"
      title={isZh ? '邻里动态' : 'From Neighbors'}
      icon={MessagesSquare}
      tone={DEFAULT_TONE}
      to="/community"
    >
      <div data-home-neighbour-posts className="space-y-3">
        <MasonryGrid posts={homePosts} columns={HOME_POST_COLUMNS} />
        <Link
          to="/community"
          className="flex items-center justify-center gap-1.5 rounded-2xl border border-primary/20 bg-primary/5 py-2.5 text-sm font-bold text-primary hover:bg-primary/10 transition-colors"
        >
          {isZh ? '看更多邻里动态' : 'More from neighbours'}
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </HomeSection>
  ) : null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-secondary/5 pb-20">
      <SEO />
      <Header />

      {/* Streamlined Hero Header */}
      <div className="pt-3 pb-1 sm:pb-4 max-w-7xl mx-auto px-4 sm:px-6">
        <BentoHero />
      </div>

      <main className="container max-w-7xl px-4 sm:px-6 space-y-6 sm:space-y-8">
        {/* `dense` lets small sections pair up around the wide ones. */}
        <div className="grid grid-cols-1 md:grid-cols-2 md:[grid-auto-flow:dense] gap-x-6 gap-y-8">
          <ServiceCategories
            listings={homeListings}
            isLoading={isLoading || (refCodes.length === 0 && !refCodesFailed)}
          />
          {isLoading ? (
            <div className="md:col-span-2 grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
              {[...Array(8)].map((_, i) => (
                <SkeletonCard key={i} />
              ))}
            </div>
          ) : sections.length > 0 ? (
            // 邻里动态 sits right after 热门推荐 (second screenful): services stay first,
            // and the freshest content on the site is seen without scrolling far.
            sections.flatMap((section, i) => {
              const out = [
                <HomeSection
                  key={section.title}
                  {...section}
                  items={section.items.map(l => enrichedById.get(l.id) || l)}
                />,
              ];
              if (i === 0 && neighbourPosts) out.push(neighbourPosts);
              return out;
            })
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              className="md:col-span-2 text-center py-12 bg-card rounded-2xl border border-border/50 p-6"
            >
              <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-primary/10 flex items-center justify-center">
                <Sparkles className="w-10 h-10 text-primary" />
              </div>
              <h3 className="text-lg font-bold mb-1">{t.emptyTitle}</h3>
              <p className="text-xs text-muted-foreground mb-4">{t.emptyDesc}</p>
              <button
                onClick={() => navigate('/publish')}
                className="px-5 py-2.5 bg-primary text-primary-foreground rounded-xl font-bold text-xs hover:shadow-md transition-all"
              >
                {t.beFirst}
              </button>
            </motion.div>
          )}

          {/* With no listing sections yet, the posts still show at the end. */}
          {!isLoading && sections.length === 0 && neighbourPosts}
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default Index;