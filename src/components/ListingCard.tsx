import { Link, useNavigate } from "react-router-dom";
import {
    CalendarDays, ClipboardList, Gift, Handshake, Heart, Images, KeyRound, LucideIcon, MapPin, Package,
    Sparkles, Star, Tag, TrendingUp, UserRound
} from "lucide-react";
import { ListingMaster } from "@/types/domain";
import { useListingStore } from "@/stores/listingStore";
import { useProviderStore } from "@/stores/providerStore";
import { getShownKind } from "@/lib/providerKind";
import { useConfigStore } from "@/stores/configStore";
import { motion } from "framer-motion";
import { CSSProperties, useState } from "react";
import { thumbUrl } from "@/lib/imageUrl";
import { formatPriceUnit } from "@/lib/priceUnit";
import { getCardTone } from "@/config/cardTones";
import { PROVIDER_KIND_ICONS, PROVIDER_KIND_TONES } from "@/lib/providerKindIcons";

// Every price is in Canadian dollars, whatever the language. Cents only show
// when there are some, so the card matches the listing page.
const formatDollars = (cents: number) => (cents / 100).toFixed(cents % 100 ? 2 : 0);

export const ListingCard = ({ item }: { item: ListingMaster & { similarity?: number } }) => {
    const navigate = useNavigate();
    const { listingItems } = useListingStore();
    const { getProviderById } = useProviderStore();
    const { refCodes, language } = useConfigStore();
    const [isFavorited, setIsFavorited] = useState(false);
    const [imageLoaded, setImageLoaded] = useState(false);
    const [failedAvatar, setFailedAvatar] = useState<string>();

    const provider = getProviderById(item.providerId);
    const items = listingItems.filter(li => li.masterId === item.id);
    const nodeInfo = refCodes.find(r => r.codeId === item.nodeId);

    // Helper for localized text
    const getLocalized = (en?: string, zh?: string) => {
        return language === 'zh' ? (zh || en) : (en || zh);
    };

    const displayTitle = getLocalized(item.titleEn, item.titleZh);
    const displayBusinessName = provider ? getLocalized(provider.businessNameEn, provider.businessNameZh) : '';
    // Neighborhood names are always English — see NodePicker.tsx.
    const displayNodeName = nodeInfo ? (nodeInfo.enName || nodeInfo.zhName) : undefined;

    // Cheapest item's full pricing (not just the amount) — the model field
    // is what actually tells us how to *say* the price, not just what
    // number to show.
    const cheapestPricing = items.length > 0
        ? items.reduce((min, cur) => cur.pricing.price.amount < min.pricing.price.amount ? cur : min, items[0]).pricing
        : null;

    // Secondhand GOODS only (one item each, the simplified Sell Items
    // form) — a merchant's Product catalog restocks via its own stock
    // field, it doesn't have a one-off "sold" state. Status is set from My
    // Posts directly, or via My Orders > I'm Selling > Mark as Completed
    // (see listingStore.ts's updateItemStatus / orderStore.ts's
    // updateOrderStatus).
    const isSecondhandGoods = item.type === 'GOODS' && item.attributes?.goodsTier !== 'PRODUCT';
    const isSold = isSecondhandGoods && items.length > 0 && items.every(i => i.status === 'SOLD');
    const isPending = isSecondhandGoods && !isSold && items.length > 0 && items.some(i => i.status === 'PENDING');

    // Price label driven by pricing.model — the "6 transaction models" this
    // field encodes (see product_requirements_document.md), so a task's
    // reward doesn't read like a store price, a rental shows its rate unit,
    // and free items say so instead of falling back to a vague "quote".
    type PriceLabel =
        | { isPrice: false; text: string }
        | { isPrice: true; amount: string; prefix?: string; suffix?: string };

    const priceLabel: PriceLabel = (() => {
        if (!cheapestPricing) return { isPrice: false, text: language === 'zh' ? '面议' : 'Get Quote' };
        const { model, price, unit } = cheapestPricing;
        // QUOTE/NEGOTIABLE items store amount:0 as a placeholder (no price
        // has been set), which used to fall through to the amount===0 check
        // below and read as "免费"/Free — genuinely misleading for a paid
        // professional service that just hasn't been quoted yet. Model must
        // be checked first; only a non-quote listing with a real $0 price
        // (FREE_GIVEAWAY etc.) actually means free.
        if (model === 'QUOTE' || model === 'NEGOTIABLE') {
            return { isPrice: false, text: language === 'zh' ? '面议' : 'Negotiable' };
        }
        if (price.amount === 0) return { isPrice: false, text: language === 'zh' ? '免费' : 'Free' };
        const amount = formatDollars(price.amount);
        switch (model) {
            case 'VISIT_FEE':
                return { isPrice: true, amount, prefix: language === 'zh' ? '上门费 ' : 'Visit fee ' };
            case 'HOURLY':
                return { isPrice: true, amount, suffix: `/${language === 'zh' ? '小时' : 'hr'}` };
            case 'DAILY':
                return { isPrice: true, amount, suffix: `/${language === 'zh' ? '天' : 'day'}` };
            default:
                return unit
                    ? { isPrice: true, amount, suffix: `/${formatPriceUnit(unit, language)}` }
                    : { isPrice: true, amount };
        }
    })();

    const isService = item.type === 'SERVICE' || item.type === 'CONSULTATION';
    const shownKind = provider && getShownKind(provider, isService);

    // Shown as an icon only: on a phone a word covers the middle of the
    // cover. The label is its tooltip and what screen readers say.
    const getTypeBadge = (): { icon: LucideIcon; zh: string; en: string } => {
        switch (item.type) {
            case 'RENTAL':
                return { icon: KeyRound, zh: '租赁', en: 'Rental' };
            case 'TASK':
                return { icon: ClipboardList, zh: '任务', en: 'Task' };
            case 'EVENT':
                return { icon: CalendarDays, zh: '活动', en: 'Event' };
            case 'GOODS':
                // By which form created the listing, not who posted it.
                return item.attributes?.goodsTier === 'PRODUCT'
                    ? { icon: Package, zh: '产品', en: 'Product' }
                    : { icon: Tag, zh: '闲置', en: 'Secondhand' };
            case 'FREE_GIVEAWAY':
            case 'WANTED':
                return { icon: Gift, zh: '集市', en: 'Market' };
            case 'SERVICE':
                // Who's providing it. Plain "Service" until providers load.
                if (shownKind) return { icon: PROVIDER_KIND_ICONS[shownKind.id], zh: shownKind.zh, en: shownKind.en };
            // falls through
            default: // CONSULTATION, OTHER
                return { icon: Handshake, zh: '服务', en: 'Service' };
        }
    };
    const typeBadge = getTypeBadge();
    const TypeIcon = typeBadge.icon;
    const typeLabel = language === 'zh' ? typeBadge.zh : typeBadge.en;
    const SellerIcon = shownKind ? PROVIDER_KIND_ICONS[shownKind.id] : UserRound;
    const sellerLabel = shownKind
        ? (language === 'zh' ? shownKind.zh : shownKind.en)
        : (language === 'zh' ? '邻居' : 'Neighbor');

    const tone = getCardTone(item, refCodes);

    // On services the icon's color says who it is, not which category.
    const iconTone = item.type === 'SERVICE' && shownKind ? PROVIDER_KIND_TONES[shownKind.id] : tone;

    // No neighborhood means it serves all of Ottawa.
    const areaLabel = item.nodeId ? displayNodeName : (language === 'zh' ? '全渥太华' : 'All Ottawa');

    // Services are about who does the work, so their cover carries the
    // provider's avatar. Not on goods (it would cover the item), and not for
    // generated placeholder avatars.
    const coverAvatar = isService && provider?.avatar
        && !provider.avatar.includes('dicebear.com') && provider.avatar !== failedAvatar
        ? provider.avatar
        : undefined;
    return (
        <Link to={`/service/${item.id}`} className="group block h-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -6, transition: { duration: 0.3 } }}
                // Press: shrinks a little and springs back (glass-ui v2 feel).
                whileTap={{ scale: 0.97, transition: { type: 'spring', stiffness: 600, damping: 30 } }}
                // A tinted frame around the cover, like a mat around a print.
                // Everything takes its color from --tone. Tints only share its
                // hue: fading the dark tone itself looks gray.
                style={{ '--tone': tone, '--hue': tone.split(' ')[0] } as CSSProperties}
                className="relative h-full flex flex-col p-1.5 sm:p-2 rounded-2xl bg-[linear-gradient(170deg,hsl(var(--hue)_46%_80%)_0%,hsl(var(--hue)_46%_89%)_42%,hsl(42_60%_97%)_76%,hsl(var(--hue)_42%_92%)_100%)] border border-[hsl(var(--hue)_36%_68%)] shadow-[0_10px_24px_-12px_hsl(var(--tone)/0.45)] transition-[border-color,box-shadow] duration-300 hover:border-[hsl(var(--tone)/0.7)] hover:shadow-[0_18px_36px_-14px_hsl(var(--tone)/0.6)]"
            >
                {/* Cover. Badges stay in the corners, clear of the middle. */}
                <div className="relative aspect-video overflow-hidden rounded-[10px] bg-muted ring-[1.5px] ring-white shadow-[0_3px_10px_-3px_hsl(var(--tone)/0.4)]">
                    {!imageLoaded && (
                        <div className="absolute inset-0 bg-gradient-to-br from-muted via-muted/80 to-muted animate-pulse" />
                    )}

                    <img
                        src={thumbUrl(item.images[0], 480)}
                        alt={displayTitle}
                        onLoad={() => setImageLoaded(true)}
                        loading="lazy"
                        className={`w-full h-full object-cover group-hover:scale-105 transition-all duration-700 ${imageLoaded ? 'opacity-100' : 'opacity-0'} ${isSold ? 'grayscale' : ''}`}
                    />

                    {isSold && (
                        <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                            <span className="bg-slate-900 text-white px-4 py-1.5 rounded-xl text-sm font-black uppercase tracking-widest shadow-lg -rotate-6">
                                {language === 'zh' ? '已售出' : 'Sold'}
                            </span>
                        </div>
                    )}

                    <span
                        role="img"
                        aria-label={typeLabel}
                        title={typeLabel}
                        data-type-icon
                        style={{ backgroundColor: `hsl(${iconTone})` }}
                        className="absolute top-1 left-1 sm:top-2 sm:left-2 w-6 h-6 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-white ring-2 ring-white shadow-md"
                    >
                        <TypeIcon className="w-3.5 h-3.5 sm:w-[18px] sm:h-[18px]" strokeWidth={2.25} />
                    </span>

                    {/* Rating — hidden for Tasks (a help request isn't
                        "rated") and for anything with zero real reviews yet,
                        so a brand-new listing doesn't show a fake perfect
                        score (new listings default to rating:5, reviewCount:0) */}
                    {item.type !== 'TASK' && item.type !== 'EVENT' && item.reviewCount > 0 && (
                        <div className="absolute top-1 right-1 sm:top-2 sm:right-2 jwd-glass-chip h-6 px-2 rounded-full text-[11px] font-bold flex items-center gap-1">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                            {item.rating}
                        </div>
                    )}

                    <div className="absolute bottom-1 left-1 right-1 sm:bottom-2 sm:left-2 sm:right-2 flex items-end gap-1.5 pointer-events-none">
                        {/* Provider avatar: champagne-gold ring, white inset.
                            The provider row below has the name and link.
                            Scales down on small cards (two per row on phones). */}
                        {coverAvatar && (
                            <div
                                aria-hidden="true"
                                data-cover-avatar
                                className="w-1/5 min-w-9 max-w-14 shrink-0 aspect-square rounded-full p-[1.5px] bg-gradient-to-br from-[#f3e3bd] via-[#c6a15b] to-[#ecd9ab] shadow-[0_4px_14px_rgba(60,42,12,0.28)]"
                            >
                                <img
                                    src={thumbUrl(coverAvatar, 160)}
                                    alt=""
                                    loading="lazy"
                                    onError={() => setFailedAvatar(coverAvatar)}
                                    className="w-full h-full rounded-full object-cover bg-white border-2 border-white"
                                />
                            </div>
                        )}

                        {item.similarity !== undefined && item.similarity > 0.75 ? (
                            <div
                                title={language === 'zh' ? '高度匹配' : 'High Match'}
                                className="h-6 px-2 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center gap-1 shadow-md"
                            >
                                <Sparkles className="w-3 h-3" />
                                <span className="sr-only sm:not-sr-only">{language === 'zh' ? '高度匹配' : 'High Match'}</span>
                                {Math.round(item.similarity * 100)}%
                            </div>
                        ) : item.rating > 4.5 && item.reviewCount > 0 && (
                            // Requires real reviews, not just the rating:5
                            // default every new listing starts with
                            <div
                                title={language === 'zh' ? '热门' : 'Hot'}
                                className="h-6 px-1.5 sm:px-2 rounded-full bg-orange-700 text-white text-[10px] font-bold flex items-center gap-1 shadow-md"
                            >
                                <TrendingUp className="w-3 h-3" />
                                {/* Next to an avatar, phones only have room for the icon */}
                                <span className={coverAvatar ? 'sr-only sm:not-sr-only' : undefined}>
                                    {language === 'zh' ? '热门' : 'Hot'}
                                </span>
                            </div>
                        )}

                        <div className="ml-auto shrink-0 flex items-center gap-1">
                            {isPending && (
                                <div className="h-6 px-2 rounded-full bg-yellow-400 text-yellow-950 text-[10px] font-black flex items-center shadow-md">
                                    {language === 'zh' ? '待定' : 'Pending'}
                                </div>
                            )}
                            {item.images.length > 1 && (
                                <div className={`jwd-glass-chip h-5 px-1.5 rounded-full text-[10px] font-bold items-center gap-1 ${isPending ? 'hidden sm:flex' : 'flex'}`}>
                                    <Images className="w-3 h-3" aria-hidden="true" />
                                    {item.images.length}
                                    <span className="sr-only">{language === 'zh' ? '张图片' : 'photos'}</span>
                                </div>
                            )}
                            {/* Only where there's a mouse: on touch screens it was
                                an invisible button that swallowed taps. */}
                            <button
                                aria-label={language === 'zh' ? '收藏' : 'Favorite'}
                                aria-pressed={isFavorited}
                                onClick={(e) => {
                                    e.preventDefault();
                                    setIsFavorited(!isFavorited);
                                }}
                                className="hidden [@media(hover:hover)]:group-hover:flex pointer-events-auto w-8 h-8 min-h-0 bg-white/95 rounded-full items-center justify-center shadow-md hover:scale-110 active:scale-95 transition-transform"
                            >
                                <Heart className={`w-4 h-4 ${isFavorited ? 'fill-red-500 text-red-500' : 'text-slate-500'}`} />
                            </button>
                        </div>
                    </div>
                </div>

                <div className="px-1.5 pt-2.5 pb-1 sm:px-2 sm:pt-3 flex flex-col flex-1 min-h-0">
                    <h3 className="font-extrabold text-sm sm:text-[17px] leading-[1.35] line-clamp-2 text-foreground">
                        {displayTitle}
                    </h3>

                    {/* Opens the provider's profile, not the listing. Shorter
                        than the 44px phones give every button, which left a
                        gap in the middle of the card. */}
                    {provider && (
                        <button
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                navigate(`/provider/${provider.id}`);
                            }}
                            className="group/provider flex items-center gap-1 min-h-8 w-fit max-w-full text-left"
                        >
                            {/* On a service the cover icon already says this. */}
                            {!isService && (
                                <span role="img" aria-label={sellerLabel} title={sellerLabel} className="shrink-0 text-[hsl(var(--tone))]">
                                    <SellerIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                                </span>
                            )}
                            <span className="text-[11px] sm:text-[13px] font-semibold text-foreground/85 truncate group-hover/provider:text-[hsl(var(--tone))] transition-colors">
                                {displayBusinessName}
                            </span>
                        </button>
                    )}

                    {/* A long price drops to its own line instead of
                        squeezing out the area. */}
                    <div className="mt-auto pt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                        {/* The area comes straight from node_id. Distance is
                            only there for listings with real coordinates. */}
                        <div className="min-w-8 flex-1 flex items-center gap-1 text-[10px] sm:text-xs font-semibold text-foreground/85">
                            {(areaLabel || item.distanceMeters !== undefined) && (
                                <MapPin className="w-3 h-3 shrink-0 text-[hsl(var(--tone))]" aria-hidden="true" />
                            )}
                            <span className="truncate">
                                {[
                                    areaLabel,
                                    item.distanceMeters !== undefined
                                        && `${item.distanceApprox ? '~' : ''}${(item.distanceMeters / 1000).toFixed(1)}km`,
                                ].filter(Boolean).join(' · ')}
                            </span>
                        </div>

                        {priceLabel.isPrice ? (
                            <div data-price className="ml-auto min-w-0 max-w-full h-6 sm:h-7 px-2 sm:px-2.5 rounded-full flex items-center gap-px text-white bg-[hsl(var(--tone))]">
                                {priceLabel.prefix && <span className="min-w-0 truncate text-[9px] sm:text-[10px] font-semibold mr-0.5">{priceLabel.prefix}</span>}
                                <span className="text-[10px] font-bold">$</span>
                                <span className="text-sm sm:text-base font-black leading-none">{priceLabel.amount}</span>
                                {priceLabel.suffix && <span className="text-[9px] sm:text-[10px] font-semibold">{priceLabel.suffix}</span>}
                            </div>
                        ) : (
                            <div data-price className="ml-auto shrink-0 h-6 sm:h-7 px-2 sm:px-2.5 rounded-full flex items-center text-[10px] sm:text-xs font-bold bg-white text-[hsl(var(--tone))] border border-[hsl(var(--tone)/0.45)]">
                                {'text' in priceLabel && priceLabel.text}
                            </div>
                        )}
                    </div>

                    {/* Any item can carry a deposit (RENTAL security holds,
                        but also a SERVICE order deposit like a custom cake) */}
                    {cheapestPricing?.deposit && cheapestPricing.deposit.amount > 0 && (
                        <div className="mt-1 text-right text-[10px] font-semibold text-foreground/85">
                            {language === 'zh' ? '押金' : 'Deposit'} ${formatDollars(cheapestPricing.deposit.amount)}
                        </div>
                    )}
                </div>
            </motion.div>
        </Link>
    );
};
