import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import SEO from "@/components/SEO";
import { useListingStore, getTranslation } from "@/stores/listingStore";
import { useProviderStore } from "@/stores/providerStore";
import { useConfigStore } from "@/stores/configStore";
import { useAuthStore } from "@/stores/authStore";
import { useMessageStore } from "@/stores/messageStore";
import { toast } from "sonner";
import { ListingMaster, ListingItem } from "@/types/domain";
import { repositoryFactory } from "@/services/repositories/factory";
import { useServiceAreaMonitor } from "@/hooks/useGeofencing";
import { PAYMENTS_ENABLED } from "@/config/launchFlags";
import { configWxShare, isWeChatBrowser } from "@/lib/wechatShare";

// Sub-components
import { ServiceHero } from "@/components/service-detail/ServiceHero";
import { ServiceInfo } from "@/components/service-detail/ServiceInfo";
import { ServiceProviderCard } from "@/components/service-detail/ServiceProviderCard";
import { ServiceSkuPicker } from "@/components/service-detail/ServiceSkuPicker";
import { ServiceConfiguration } from "@/components/service-detail/ServiceConfiguration";
import { ServiceActions } from "@/components/service-detail/ServiceActions";

// Complex Views/Flows
import { InstantPayFlow } from "@/components/checkout/InstantPayFlow";
import { QuoteRequestFlow } from "@/components/checkout/QuoteRequestFlow";
import { GoodsDetailView } from "@/components/checkout/GoodsDetailView";
import { TaskDetailView } from "@/components/checkout/TaskDetailView";
import { EventDetailView } from "@/components/events/EventDetailView";
import { EnhancedReviewList } from "@/components/reviews/EnhancedReviewList";
import { promptLogin } from "@/components/common/LoginRequired";
import { AdminListingBar } from "@/components/admin/AdminBars";
import { shareImageUrl } from "@/lib/imageUrl";
import { trackPage } from "@/lib/pageStats";

const ServiceDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { listings } = useListingStore();
  const { getProviderById } = useProviderStore();
  const { refCodes, language } = useConfigStore();
  const { currentUser } = useAuthStore();

  const [master, setMaster] = useState<ListingMaster | null>(null);
  const [items, setItems] = useState<ListingItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<ListingItem | null>(null);
  const [provider, setProvider] = useState<any>(null);

  // Flow States
  const [isInstantPayOpen, setIsInstantPayOpen] = useState(false);
  const [isQuoteOpen, setIsQuoteOpen] = useState(false);
  const [isLiked, setIsLiked] = useState(false);

  // Operations stats (/admin/stats): opens, and every way into the quote/booking form.
  useEffect(() => { trackPage('listing', id); }, [id]);
  useEffect(() => { if (isQuoteOpen) trackPage('listing', id, 'quote'); }, [isQuoteOpen, id]);

  // Rental/Consultation States
  const [dateRange, setDateRange] = useState<{ from: Date; to?: Date } | undefined>(undefined);
  const [consultHours, setConsultHours] = useState(1);

  // Geofencing
  const { isInArea, distance } = useServiceAreaMonitor(
    master?.location?.coordinates?.lat || 0,
    master?.location?.coordinates?.lng || 0,
    master?.metadata?.serviceRadiusKm || 10,
    getTranslation(master || {}, 'title')
  );

  const t = {
    notFound: language === 'zh' ? '未找到服务...' : 'Listing not found...',
    shareTitle: language === 'zh' ? '分享' : 'Share',
  };

  useEffect(() => {
    // Logic to fetch Master, Items, and Provider
    // (Consolidated from original)
    const loadData = async () => {
      let foundMaster = listings.find(l => l.id === id);
      if (!foundMaster && id) {
        const repo = repositoryFactory.getListingRepository();
        foundMaster = await repo.getById(id);
      }

      if (foundMaster) {
        setMaster(foundMaster);

        // Fetch Items
        const itemRepo = repositoryFactory.getListingItemRepository();
        const loadedItems = await itemRepo.getByMaster(foundMaster.id);
        setItems(loadedItems);
        if (loadedItems.length > 0) setSelectedItem(loadedItems[0]);

        // Fetch Provider
        let foundProvider: any = getProviderById(foundMaster.providerId);
        if (!foundProvider) {
          const pRepo = repositoryFactory.getProviderRepository();
          foundProvider = await pRepo.getById(foundMaster.providerId);
        }
        setProvider(foundProvider);
      }
    };

    loadData();
  }, [id, listings, getProviderById]);

  // Configures WeChat's native "···" share menu for this specific listing
  // (title/price/photo) — without this, tapping "···" showed whatever the
  // last-configured page was (or App.tsx's generic site-wide default), not
  // this listing. Mirrors CommunityPostDetail.tsx's same pattern.
  useEffect(() => {
    if (!master || !isWeChatBrowser()) return;

    const title = getTranslation(master, 'title');
    const priceSuffix = selectedItem && selectedItem.pricing.model !== 'QUOTE' && selectedItem.pricing.model !== 'NEGOTIABLE'
      ? ` | $${selectedItem.pricing.price.amount / 100}`
      : '';

    configWxShare({
      title: `${title}${priceSuffix}`,
      description: getTranslation(master, 'description').substring(0, 100),
      imageUrl: shareImageUrl(master.images?.[0]),
      url: window.location.href,
    });
  }, [master, selectedItem]);

  if (!master) return <div className="p-8 text-center text-muted-foreground">{t.notFound}</div>;

  // Every "Chat" button on this page used to just navigate('/chat') with no
  // conversation ever created — the provider then never showed up in the
  // visitor's chat list, since nothing had linked them. This creates (or
  // reuses, createConversation already dedupes) a real conversation with
  // the provider's actual auth user id — provider.userId, NOT
  // master.providerId, which is provider_profiles.id and fails the FK
  // constraint on conversations.participant_a/b (both reference
  // auth.users(id)) if used directly. Same fix applied to
  // QuoteRequestFlow.tsx, which had this exact bug already (silently
  // swallowed by its own try/catch, so quote-flow conversations were
  // failing to create too).
  const handleChat = async () => {
    trackPage('listing', id, 'chat');
    // Logged out: offer login instead of bouncing there — WeChat review
    // rejects forced-login jumps, and the visitor keeps their place here.
    if (!currentUser) {
      promptLogin(navigate, language === 'zh', language === 'zh' ? '登录后就能和TA聊天啦' : 'Log in to start chatting');
      return;
    }
    if (!provider?.userId) {
      toast.error(language === 'zh' ? '暂时无法联系该商家' : 'Unable to contact this provider right now');
      return;
    }
    try {
      await useMessageStore.getState().createConversation(currentUser.id, provider.userId);
      navigate('/chat');
    } catch (err) {
      console.error('Failed to start conversation:', err);
      toast.error(language === 'zh' ? '发起聊天失败，请重试' : 'Failed to start chat, please try again');
    }
  };

  // Quote/Book/Buy all funnel through the same QuoteRequestFlow modal while
  // payments are disabled (see src/config/launchFlags.ts) — it creates the
  // order+conversation pair that both "review after contact, no payment
  // required" (OrderDetail.tsx) and provider follow-up depend on. Rendered
  // once below so it's available to every specialized view, not just the
  // default one.
  const categoryInfo = refCodes.find(r => r.codeId === master.categoryId);

  // Animation Variants
  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
        delayChildren: 0.2
      }
    }
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 30 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.6, ease: "easeOut" as const }
    }
  };

  return (
    <>
      {master.type === 'GOODS' && selectedItem ? (
        <>
          <SEO
            title={`${getTranslation(master, 'title')} | $${selectedItem.pricing.price.amount / 100}`}
            description={getTranslation(master, 'description').substring(0, 160)}
            image={master.images[0]}
            type="product"
          />
          <GoodsDetailView
            master={master}
            item={selectedItem}
            items={items}
            provider={provider}
            onBuy={() => PAYMENTS_ENABLED ? navigate(`/checkout?item_id=${selectedItem.id}`) : setIsQuoteOpen(true)}
            onChat={handleChat}
            onSelect={setSelectedItem}
          />
        </>
      ) : master.type === 'TASK' && selectedItem ? (
        <>
          <SEO
            title={`${getTranslation(master, 'title')} | $${selectedItem.pricing.price.amount / 100}`}
            description={getTranslation(master, 'description').substring(0, 160)}
            image={master.images[0]}
          />
          <TaskDetailView
            master={master}
            item={selectedItem}
            author={provider}
            onQuote={() => setIsQuoteOpen(true)}
            onChat={handleChat}
          />
        </>
      ) : master.type === 'EVENT' && selectedItem ? (
        <>
          <SEO
            title={getTranslation(master, 'title')}
            description={getTranslation(master, 'description').substring(0, 160)}
            image={master.images[0]}
          />
          <EventDetailView
            master={master}
            item={selectedItem}
            provider={provider}
            onChat={handleChat}
          />
        </>
      ) : (
        <div className="min-h-screen bg-background pb-32">
          <SEO
            title={`${getTranslation(master, 'title')}${selectedItem && selectedItem.pricing.model !== 'QUOTE' && selectedItem.pricing.model !== 'NEGOTIABLE' ? ` | $${selectedItem.pricing.price.amount / 100}` : ''}`}
            description={getTranslation(master, 'description').substring(0, 160)}
            image={master.images[0]}
            type="product"
          />

          <ServiceHero
            listingId={master.id}
            images={master.images}
            title={getTranslation(master, 'title')}
            description={getTranslation(master, 'description')}
            providerName={provider ? (provider.businessNameEn || provider.businessNameZh || provider.name) : undefined}
            providerId={provider?.id}
            isLiked={isLiked}
            onLikeToggle={() => setIsLiked(!isLiked)}
          />

          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="container max-w-4xl px-4 -mt-6 relative z-10"
          >
            <AdminListingBar
              listing={{ id: master.id, status: master.status, providerId: master.providerId }}
              onChanged={async () => {
                const fresh = await repositoryFactory.getListingRepository().getById(master.id);
                if (fresh) setMaster(fresh);
              }}
            />

            <motion.div variants={itemVariants}>
              <ServiceProviderCard
                provider={provider}
                master={master}
                distance={distance}
                isInArea={isInArea}
                onChat={handleChat}
              />
            </motion.div>

            <motion.div variants={itemVariants}>
              <ServiceInfo
                master={master}
                categoryName={categoryInfo ? getTranslation(categoryInfo, 'name') : undefined}
              />
            </motion.div>

            <motion.div variants={itemVariants}>
              <ServiceSkuPicker
                items={items}
                selectedItem={selectedItem}
                onSelect={setSelectedItem}
              />
            </motion.div>

            {(master.type === 'RENTAL' || master.type === 'CONSULTATION') && (
              <motion.div variants={itemVariants} className="mt-6">
                <ServiceConfiguration
                  master={master}
                  dateRange={dateRange}
                  setDateRange={setDateRange}
                  consultHours={consultHours}
                  setConsultHours={setConsultHours}
                />
              </motion.div>
            )}

            <motion.div variants={itemVariants} className="mt-8">
              {/* Enhanced Review List is internally loaded */}
              <EnhancedReviewList listingId={master.id} providerUserId={provider?.userId} />
            </motion.div>
          </motion.div>

          <ServiceActions
            master={master}
            selectedItem={selectedItem}
            onChat={handleChat}
            onAction={() => {
              if (master.attributes?.pricingMode === 'QUOTE') {
                setIsQuoteOpen(true);
              } else if (PAYMENTS_ENABLED) {
                // Book Now / Rent Now
                if (master.type === 'RENTAL' || master.type === 'SERVICE' || master.type === 'CONSULTATION') {
                  setIsInstantPayOpen(true);
                } else {
                  // Fallback to URL nav if not using wizard
                  const params = new URLSearchParams();
                  params.append('item_id', selectedItem?.id || '');
                  if (dateRange?.from) params.append('start', dateRange.from.toISOString());
                  navigate(`/checkout?${params.toString()}`);
                }
              } else {
                // Payments deferred to v2 — same request+chat flow as the QUOTE
                // pricing mode instead of the (real-money-free but misleadingly
                // "PAID") InstantPayFlow wizard or a live Stripe checkout.
                setIsQuoteOpen(true);
              }
            }}
          />
        </div>
      )}

      {/* Modals — always available so GOODS/TASK views can open them too */}
      {PAYMENTS_ENABLED && selectedItem && (
        <InstantPayFlow
          isOpen={isInstantPayOpen}
          onClose={() => setIsInstantPayOpen(false)}
          master={master}
          item={selectedItem}
          dateRange={dateRange}
          consultHours={consultHours}
        />
      )}

      {selectedItem && (
        <QuoteRequestFlow
          isOpen={isQuoteOpen}
          onClose={() => setIsQuoteOpen(false)}
          master={master}
          item={selectedItem}
          providerUserId={provider?.userId}
        />
      )}
    </>
  );
};

export default ServiceDetail;
