import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { List, Loader2, Map as MapIcon, X } from 'lucide-react';
import type { LatLngBounds } from 'leaflet';
import SEO from '@/components/SEO';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { ListingCard } from '@/components/ListingCard';
import { SkeletonCard } from '@/components/ui/SkeletonCard';
import { useEnrichedListings } from '@/hooks/useEnrichedListings';
import { useMediaQuery } from '@/hooks/use-media-query';
import { getPin } from '@/lib/mapPin';
import { sortByTrending } from '@/lib/trending';
import { cn } from '@/lib/utils';
import { repositoryFactory } from '@/services/repositories/factory';
import { browseNodeId, useConfigStore } from '@/stores/configStore';
import { ListingMaster } from '@/types/domain';

// Loaded only when a map is actually shown, so the list on phones doesn't
// wait for it.
const DiscoveryMap = lazy(() => import('@/components/map/discovery/DiscoveryMap'));

const MAX_RESULTS = 1000;
const PAGE_SIZE = 48;

const TYPES: { id: string; zh: string; en: string; matches: (l: ListingMaster) => boolean }[] = [
    { id: 'SERVICE', zh: '服务', en: 'Services', matches: l => l.type === 'SERVICE' || l.type === 'CONSULTATION' },
    { id: 'PRODUCT', zh: '产品', en: 'Products', matches: l => l.type === 'GOODS' && l.attributes?.goodsTier === 'PRODUCT' },
    { id: 'SECONDHAND', zh: '二手', en: 'Secondhand', matches: l => l.type === 'GOODS' && l.attributes?.goodsTier !== 'PRODUCT' },
    { id: 'TASK', zh: '任务', en: 'Tasks', matches: l => l.type === 'TASK' },
    { id: 'RENTAL', zh: '租赁', en: 'Rentals', matches: l => l.type === 'RENTAL' },
];

/**
 * The homepage's "View More": everything in its feed, in the same order.
 * Wide screens show the list with a smaller map beside it. Phones and
 * tablets start on the list and can switch to the map (?view=map).
 */
const MapDiscovery = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const { language, activeNodeId } = useConfigStore();
    const isZh = language === 'zh';
    const isWide = useMediaQuery('(min-width: 1024px)');

    const [listings, setListings] = useState<ListingMaster[]>([]);
    const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
    const [attempt, setAttempt] = useState(0);
    const [type, setType] = useState('ALL');
    const [area, setArea] = useState<LatLngBounds | null>(null);
    const [shownCount, setShownCount] = useState(PAGE_SIZE);

    const query = searchParams.get('q') || undefined;
    const categoryId = searchParams.get('category') || undefined;
    const isMapView = !isWide && searchParams.get('view') === 'map';
    const showMap = isWide || isMapView;

    // No location needed, so nothing holds the list up.
    useEffect(() => {
        let isCurrent = true;
        setStatus('loading');
        setArea(null);
        repositoryFactory.getListingRepository()
            .search({ query, categoryId, nodeId: browseNodeId(activeNodeId), limit: MAX_RESULTS })
            .then(results => {
                if (!isCurrent) return;
                setListings(sortByTrending(results));
                setStatus('ready');
            })
            .catch(error => {
                console.error('Failed to load listings:', error);
                if (isCurrent) setStatus('failed');
            });
        return () => { isCurrent = false; };
    }, [query, categoryId, activeNodeId, attempt]);

    useEffect(() => {
        setShownCount(PAGE_SIZE);
    }, [listings, type, area]);

    const types = TYPES.filter(t => listings.some(t.matches));
    // Falls back to All if the new neighborhood has none of the chosen type.
    const activeType = types.find(t => t.id === type);

    const ofType = useMemo(
        () => activeType ? listings.filter(activeType.matches) : listings,
        [listings, activeType]
    );
    const pinned = useMemo(() => ofType.filter(getPin), [ofType]);

    // Listings with no pin can't be placed inside or outside an area, and
    // are mostly citywide, so they stay.
    const results = useMemo(() => !area ? ofType : ofType.filter(listing => {
        const pin = getPin(listing);
        return !pin || area.contains([pin.lat, pin.lng]);
    }), [ofType, area]);
    const shown = useMemo(() => results.slice(0, shownCount), [results, shownCount]);
    const cards = useEnrichedListings(shown);

    // Switching views keeps the visitor's place in the list.
    const listScroll = useRef(0);
    const wasMapView = useRef(isMapView);
    useLayoutEffect(() => {
        if (wasMapView.current === isMapView) return;
        wasMapView.current = isMapView;
        window.scrollTo(0, isMapView ? 0 : listScroll.current);
    }, [isMapView]);

    const toggleView = () => {
        if (!isMapView) listScroll.current = window.scrollY;
        setSearchParams(params => {
            if (isMapView) params.delete('view');
            else params.set('view', 'map');
            return params;
        }, { replace: true });
    };

    const searchArea = (bounds: LatLngBounds) => {
        listScroll.current = 0; // a different list
        setArea(bounds);
    };
    const clearArea = () => {
        listScroll.current = 0;
        setArea(null);
    };

    const chipClass = (isActive: boolean) => cn(
        "shrink-0 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap transition-colors",
        isActive ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
    );

    return (
        <div className={cn("min-h-screen bg-background", !isMapView && "pb-32 lg:pb-0")}>
            <SEO
                title={isZh ? '发现' : 'Discover'}
                description={isZh ? '浏览附近的服务、产品和邻里信息。' : 'Browse local services, products and neighbors.'}
            />
            <Header />

            <div className="sticky top-16 z-40 bg-card border-b border-border">
                <div className="container max-w-7xl px-4 sm:px-6 h-14 flex items-center gap-2 overflow-x-auto scrollbar-hide">
                    <button className={chipClass(!activeType)} onClick={() => { listScroll.current = 0; setType('ALL'); }}>
                        {isZh ? '全部' : 'All'}
                    </button>
                    {types.map(t => (
                        <button key={t.id} className={chipClass(activeType === t)} onClick={() => { listScroll.current = 0; setType(t.id); }}>
                            {isZh ? t.zh : t.en}
                        </button>
                    ))}
                    {(query || categoryId) && (
                        <button
                            className={cn(chipClass(false), "flex items-center gap-1")}
                            onClick={() => setSearchParams(isMapView ? { view: 'map' } : {}, { replace: true })}
                        >
                            {query ? `“${query}”` : (isZh ? '指定分类' : 'Category')} <X className="w-3 h-3" />
                        </button>
                    )}
                    {area && (
                        <button className={cn(chipClass(false), "flex items-center gap-1")} onClick={clearArea}>
                            {isZh ? '地图区域' : 'Map area'} <X className="w-3 h-3" />
                        </button>
                    )}
                    {status === 'ready' && (
                        <span className="ml-auto pl-2 shrink-0 text-xs text-muted-foreground" aria-live="polite">
                            {results.length} {isZh ? '个结果' : 'results'}
                        </span>
                    )}
                </div>
            </div>

            <main className={cn(!isMapView && "container max-w-7xl px-4 sm:px-6 py-5 lg:flex lg:gap-6 lg:items-start")}>
                <section className={cn("min-w-0 lg:flex-1", isMapView && "hidden")}>
                    {status === 'failed' ? (
                        <div className="text-center py-20 text-muted-foreground">
                            <p className="mb-4">{isZh ? '加载失败，请重试' : "Couldn't load this. Please try again."}</p>
                            <Button variant="outline" className="rounded-full" onClick={() => setAttempt(n => n + 1)}>
                                {isZh ? '重试' : 'Try again'}
                            </Button>
                        </div>
                    ) : status === 'ready' && results.length === 0 ? (
                        <p className="text-center py-20 text-muted-foreground">
                            {isZh ? '暂时没有内容，换个社区或条件试试' : 'Nothing here yet. Try another neighborhood or filter.'}
                        </p>
                    ) : (
                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
                            {status === 'loading'
                                ? [...Array(6)].map((_, i) => <SkeletonCard key={i} />)
                                : cards.map(item => <ListingCard key={item.id} item={item} />)}
                        </div>
                    )}
                    {status === 'ready' && results.length > shownCount && (
                        <div className="flex justify-center pt-8">
                            <Button
                                variant="outline"
                                className="rounded-full px-8"
                                onClick={() => setShownCount(count => count + PAGE_SIZE)}
                            >
                                {isZh
                                    ? `显示更多（还有 ${results.length - shownCount} 个）`
                                    : `Show more (${results.length - shownCount} left)`}
                            </Button>
                        </div>
                    )}
                </section>

                {showMap && (
                    <aside
                        aria-label={isZh ? '地图' : 'Map'}
                        className={isMapView
                            // Below the header and filters (7.75rem with borders), above
                            // the bottom nav, which is only there below md.
                            ? "h-[calc(100dvh-12.5rem-env(safe-area-inset-bottom))] md:h-[calc(100dvh-7.75rem)]"
                            : "sticky top-[8.75rem] w-[34%] shrink-0 h-[calc(100vh-10rem)] rounded-2xl overflow-hidden border border-border"}
                    >
                        <Suspense fallback={
                            <div className="h-full flex items-center justify-center bg-muted/40">
                                <Loader2 className="w-6 h-6 animate-spin text-primary" />
                            </div>
                        }>
                            <DiscoveryMap
                                listings={pinned}
                                unpinnedCount={ofType.length - pinned.length}
                                fitKey={`${status}|${activeNodeId}|${activeType?.id}|${query}|${categoryId}`}
                                onSearchArea={searchArea}
                            />
                        </Suspense>
                    </aside>
                )}
            </main>

            {!isWide && (
                <Button
                    className="fixed left-1/2 -translate-x-1/2 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] md:bottom-6 z-40 h-11 rounded-full px-6 gap-2 font-bold shadow-xl bg-foreground text-background hover:bg-foreground/90"
                    onClick={toggleView}
                >
                    {isMapView ? <List className="w-4 h-4" /> : <MapIcon className="w-4 h-4" />}
                    {isMapView ? (isZh ? '列表' : 'List') : (isZh ? '地图' : 'Map')}
                </Button>
            )}

            {!isMapView && <Footer />}
        </div>
    );
};

export default MapDiscovery;
