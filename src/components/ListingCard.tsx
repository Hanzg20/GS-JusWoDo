import { Link, useNavigate } from "react-router-dom";
import { Star, MapPin, Tag, TrendingUp, Heart, Sparkles, Layers, ChevronRight } from "lucide-react";
import { ListingMaster } from "@/types/domain";
import { useListingStore } from "@/stores/listingStore";
import { useProviderStore } from "@/stores/providerStore";
import { useConfigStore } from "@/stores/configStore";
import { VerificationBadge } from "./ui/VerificationBadge";
import { Badge } from "./ui/badge";
import { motion } from "framer-motion";
import { useState } from "react";
import { thumbUrl } from "@/lib/imageUrl";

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
        | { isPrice: true; currencySymbol: string; amount: string; prefix?: string; suffix?: string };

    const priceLabel: PriceLabel = (() => {
        const currencySymbol = language === 'zh' ? '¥' : '$';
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
        const amount = (price.amount / 100).toFixed(0);
        switch (model) {
            case 'VISIT_FEE':
                return { isPrice: true, currencySymbol, amount, prefix: language === 'zh' ? '上门费 ' : 'Visit fee ' };
            case 'HOURLY':
                return { isPrice: true, currencySymbol, amount, suffix: `/${language === 'zh' ? '时' : 'hr'}` };
            case 'DAILY':
                return { isPrice: true, currencySymbol, amount, suffix: `/${language === 'zh' ? '天' : 'day'}` };
            default:
                return unit
                    ? { isPrice: true, currencySymbol, amount, suffix: `/${unit}` }
                    : { isPrice: true, currencySymbol, amount };
        }
    })();

    // Type-based styling — 4 styles, mapped to the 3 pillars + Rental
    // (see conversation 2026-09-04: TASK/EVENT were previously falling
    // into the default "Service" badge, which misrepresented neighbor
    // requests as paid professional services)
    const getTypeConfig = () => {
        switch (item.type) {
            case 'RENTAL':
                return {
                    badge: language === 'zh' ? '租赁' : 'Rental',
                    bgClass: 'bg-gradient-to-br from-blue-500 to-blue-600',
                    glowClass: 'group-hover:shadow-blue-500/20'
                };
            case 'TASK':
            case 'EVENT':
                return {
                    badge: language === 'zh' ? '任务' : 'Task',
                    bgClass: 'bg-gradient-to-br from-orange-500 to-orange-600',
                    glowClass: 'group-hover:shadow-orange-500/20'
                };
            case 'GOODS':
                // Matches the homepage's Products vs Secondhand Market split
                // (attributes.goodsTier — which form created the listing,
                // not who posted it, see 2026-09-06) instead of one generic
                // "Market" badge for both.
                return item.attributes?.goodsTier === 'PRODUCT'
                    ? {
                        badge: language === 'zh' ? '产品' : 'Product',
                        bgClass: 'bg-gradient-to-br from-blue-500 to-blue-600',
                        glowClass: 'group-hover:shadow-blue-500/20'
                    }
                    : {
                        badge: language === 'zh' ? '闲置' : 'Secondhand',
                        bgClass: 'bg-gradient-to-br from-purple-500 to-purple-600',
                        glowClass: 'group-hover:shadow-purple-500/20'
                    };
            case 'FREE_GIVEAWAY':
            case 'WANTED':
                return {
                    badge: language === 'zh' ? '集市' : 'Market',
                    bgClass: 'bg-gradient-to-br from-green-500 to-green-600',
                    glowClass: 'group-hover:shadow-green-500/20'
                };
            case 'SERVICE':
                // Unlike GOODS, SERVICE only has one posting form/path (pro
                // hub's providerServiceFields) — no separate simple-vs-
                // professional form to key off of — so who's providing it
                // (provider.identity) is the only signal available, and the
                // correct one here (see 2026-09-06).
                return provider?.identity === 'MERCHANT'
                    ? {
                        badge: language === 'zh' ? '商户' : 'Business',
                        bgClass: 'bg-gradient-to-br from-primary to-primary/80',
                        glowClass: 'group-hover:shadow-primary/20'
                    }
                    : {
                        badge: language === 'zh' ? '达人' : 'Handyman',
                        bgClass: 'bg-gradient-to-br from-teal-500 to-teal-600',
                        glowClass: 'group-hover:shadow-teal-500/20'
                    };
            default: // CONSULTATION, OTHER
                return {
                    badge: language === 'zh' ? '服务' : 'Service',
                    bgClass: 'bg-gradient-to-br from-primary to-primary/80',
                    glowClass: 'group-hover:shadow-primary/20'
                };
        }
    };

    const typeConfig = getTypeConfig();

    // Services are about who does the work, so their cover carries the
    // provider's avatar. Not on goods (it would cover the item), and not for
    // generated placeholder avatars.
    const isService = item.type === 'SERVICE' || item.type === 'CONSULTATION';
    const coverAvatar = isService && provider?.avatar
        && !provider.avatar.includes('dicebear.com') && provider.avatar !== failedAvatar
        ? provider.avatar
        : undefined;
    // Bottom-left badges sit beside the avatar instead of under it.
    const bottomBadgeLeft = coverAvatar ? 'left-20' : 'left-3';

    return (
        <Link to={`/service/${item.id}`} className="group block h-full">
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -8, transition: { duration: 0.3 } }}
                className={`relative bg-card rounded-2xl overflow-hidden h-full flex flex-col border border-border/50 transition-all duration-300 hover:border-primary/30 hover:shadow-xl ${typeConfig.glowClass}`}
            >
                {/* Image Section with Enhanced Overlays */}
                <div className="relative aspect-video overflow-hidden bg-gradient-to-br from-muted to-muted/50">
                    {/* Skeleton loader */}
                    {!imageLoaded && (
                        <div className="absolute inset-0 bg-gradient-to-br from-muted via-muted/80 to-muted animate-pulse" />
                    )}

                    <img
                        src={thumbUrl(item.images[0], 480)}
                        alt={displayTitle}
                        onLoad={() => setImageLoaded(true)}
                        loading="lazy"
                        className={`w-full h-full object-cover group-hover:scale-110 transition-all duration-700 ${imageLoaded ? 'opacity-100' : 'opacity-0'} ${isSold ? 'grayscale' : ''}`}
                    />

                    {/* Gradient Overlay on hover */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

                    {isSold && (
                        <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                            <span className="bg-slate-900 text-white px-4 py-1.5 rounded-xl text-sm font-black uppercase tracking-widest shadow-lg -rotate-6">
                                {language === 'zh' ? '已售出' : 'Sold'}
                            </span>
                        </div>
                    )}

                    {isPending && (
                        <div className="absolute bottom-3 right-3 bg-yellow-400 text-yellow-950 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wide shadow-lg">
                            {language === 'zh' ? '待定' : 'Pending'}
                        </div>
                    )}

                    {/* Rating Badge — hidden for Tasks (a help request isn't
                        "rated") and for anything with zero real reviews yet,
                        so a brand-new listing doesn't show a fake perfect
                        score (new listings default to rating:5, reviewCount:0) */}
                    {item.type !== 'TASK' && item.type !== 'EVENT' && item.reviewCount > 0 && (
                        <motion.div
                            initial={{ scale: 0.8, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ delay: 0.2 }}
                            className="absolute top-3 right-3 bg-white/95 backdrop-blur-md px-2.5 py-1 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-lg"
                        >
                            <Star className="w-3.5 h-3.5 fill-yellow-400 text-yellow-400" />
                            <span className="text-foreground">{item.rating}</span>
                        </motion.div>
                    )}

                    <motion.div
                        initial={{ x: -20, opacity: 0 }}
                        animate={{ x: 0, opacity: 1 }}
                        transition={{ delay: 0.1 }}
                        className={`absolute top-3 left-3 ${typeConfig.bgClass} text-white px-3 py-1 rounded-xl text-xs font-bold uppercase tracking-wide shadow-lg backdrop-blur-sm`}
                    >
                        {typeConfig.badge}
                    </motion.div>

                    {/* Multiple Images Indicator */}
                    {item.images.length > 1 && (
                        <div className="absolute top-3 right-14 bg-black/50 backdrop-blur-md text-white p-1.5 rounded-lg shadow-sm z-10">
                            <Layers className="w-3.5 h-3.5" />
                        </div>
                    )}

                    {/* Favorite Button */}
                    <button
                        onClick={(e) => {
                            e.preventDefault();
                            setIsFavorited(!isFavorited);
                        }}
                        className="absolute bottom-3 right-3 w-9 h-9 bg-white/95 backdrop-blur-md rounded-full flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-all duration-300 hover:scale-110 active:scale-95"
                    >
                        <Heart className={`w-4 h-4 transition-all ${isFavorited ? 'fill-red-500 text-red-500' : 'text-muted-foreground'}`} />
                    </button>

                    {/* Provider avatar: champagne-gold ring, white inset. The
                        provider row below has the name and link. Scales down
                        on small cards (two per row on phones). */}
                    {coverAvatar && (
                        <div
                            aria-hidden="true"
                            data-cover-avatar
                            className="absolute bottom-2 left-2 sm:bottom-2.5 sm:left-2.5 w-1/5 min-w-9 max-w-14 aspect-square rounded-full p-[1.5px] bg-gradient-to-br from-[#f3e3bd] via-[#c6a15b] to-[#ecd9ab] shadow-[0_4px_14px_rgba(60,42,12,0.28)] pointer-events-none"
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

                    {/* AI Similarity Badge - 优先级最高 */}
                    {item.similarity !== undefined && item.similarity > 0.75 && (
                        <motion.div
                            initial={{ scale: 0.8, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ delay: 0.3 }}
                            className={`absolute bottom-3 ${bottomBadgeLeft} bg-gradient-to-r from-primary to-primary/80 text-white px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 shadow-lg backdrop-blur-sm`}
                        >
                            <Sparkles className="w-3 h-3 animate-pulse" />
                            {language === 'zh' ? '高度匹配' : 'High Match'}
                            <span className="ml-0.5 text-[10px] opacity-90">
                                {Math.round(item.similarity * 100)}%
                            </span>
                        </motion.div>
                    )}

                    {/* Trending indicator — requires real reviews, not just the
                        rating:5 default every new listing starts with */}
                    {item.rating > 4.5 && item.reviewCount > 0 && (!item.similarity || item.similarity <= 0.75) && (
                        <div className={`absolute bottom-3 ${bottomBadgeLeft} bg-orange-500/95 text-white px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 shadow-lg backdrop-blur-sm`}>
                            <TrendingUp className="w-3 h-3" />
                            {language === 'zh' ? '热门' : 'Hot'}
                        </div>
                    )}
                </div>
                {/* Content Section - Compact for Mobile */}
                <div className="p-3 sm:p-5 flex flex-col flex-1 min-h-0">
                    {/* Title - Strict truncation for symmetry */}
                    <div className="mb-2 sm:mb-3 h-[2.8rem] sm:h-[3.2rem] overflow-hidden">
                        <h3 className="font-extrabold text-sm sm:text-lg line-clamp-2 group-hover:text-primary transition-colors leading-[1.3]">
                            {displayTitle}
                        </h3>
                    </div>

                    {/* Provider Info - now a real tap target to their profile
                        (was inert text) — lets a browsing visitor check who
                        they'd actually be dealing with before committing to
                        open the full listing, matching how identity-driven
                        this platform's differentiation already is elsewhere.
                        stopPropagation + preventDefault so it doesn't also
                        trigger the card's own Link to the listing. */}
                    {provider && (
                        <button
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                navigate(`/provider/${provider.id}`);
                            }}
                            className="group/provider flex items-center gap-1.5 mb-2 sm:mb-3 -mx-1 px-1 py-0.5 rounded-lg hover:bg-muted/40 transition-colors text-left w-fit max-w-full"
                        >
                            <div className={`shrink-0 px-1.5 py-0.5 rounded-md text-[9px] font-black border ${provider.identity === 'MERCHANT'
                                ? 'bg-blue-50/50 text-blue-600 border-blue-100'
                                : 'bg-green-50/50 text-green-600 border-green-100'
                                }`}>
                                {provider.identity === 'MERCHANT'
                                    ? (language === 'zh' ? '商' : 'M')
                                    : (language === 'zh' ? '邻' : 'N')}
                            </div>
                            <span className="text-[10px] sm:text-xs font-bold text-muted-foreground/60 truncate group-hover/provider:text-primary transition-colors">
                                {displayBusinessName}
                            </span>
                            <ChevronRight className="w-3 h-3 text-muted-foreground/30 shrink-0 opacity-0 group-hover/provider:opacity-100 transition-opacity" />
                        </button>
                    )}

                    {/* Footer: Price Focus */}
                    <div className="flex items-center justify-between mt-auto pt-3 border-t border-border/40">
                        <div className="flex items-center gap-1 text-[10px] sm:text-xs text-muted-foreground/70 font-bold bg-muted/20 px-2 py-0.5 rounded-full">
                            <MapPin className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-primary/50" />
                            <span className="truncate max-w-[60px] sm:max-w-none font-extrabold">{item.location.city}</span>
                            {item.distanceMeters !== undefined && (
                                <span className="ml-1 text-primary/60">
                                    {item.distanceApprox && '~'}{(item.distanceMeters / 1000).toFixed(1)}km
                                </span>
                            )}
                            {/* Any item can carry a deposit (RENTAL security holds,
                                but also a SERVICE order deposit like a custom cake) —
                                kept on the same line so it doesn't grow the card past
                                its fixed row height */}
                            {cheapestPricing?.deposit && cheapestPricing.deposit.amount > 0 && (
                                <span className="ml-1 pl-1 border-l border-border/60 text-muted-foreground/70">
                                    {language === 'zh' ? '押金' : 'Dep.'} {priceLabel.isPrice ? priceLabel.currencySymbol : (language === 'zh' ? '¥' : '$')}{(cheapestPricing.deposit.amount / 100).toFixed(0)}
                                </span>
                            )}
                        </div>

                        <div className="flex items-baseline gap-0.5">
                            {priceLabel.isPrice ? (
                                <>
                                    {priceLabel.prefix && (
                                        <span className="text-[10px] text-primary/60 font-bold mr-0.5">{priceLabel.prefix}</span>
                                    )}
                                    <span className="text-[10px] text-primary/60 font-black">{priceLabel.currencySymbol}</span>
                                    <span className="text-primary font-black text-base sm:text-xl leading-none">
                                        {priceLabel.amount}
                                    </span>
                                    {priceLabel.suffix && (
                                        <span className="text-[10px] text-primary/60 font-bold">{priceLabel.suffix}</span>
                                    )}
                                </>
                            ) : (
                                <span className="text-muted-foreground text-[10px] font-black italic opacity-60">
                                    {'text' in priceLabel && priceLabel.text}
                                </span>
                            )}
                        </div>
                    </div>

                    {/* Area/neighborhood — always accurate since it comes
                        straight from node_id, unlike the distance above
                        which depends on the listing having real coordinates
                        (see 2026-09-05 node_id/distance mismatch fix) */}
                    {displayNodeName && (
                        <div className="mt-1.5 text-[9px] sm:text-[10px] font-bold text-muted-foreground/40 uppercase tracking-wider truncate">
                            {displayNodeName}
                        </div>
                    )}
                </div>

                {/* Bottom Accent Line */}
                <div className={`h-1 w-full ${typeConfig.bgClass} opacity-0 group-hover:opacity-100 transition-opacity duration-300`} />
            </motion.div>
        </Link>
    );
};
