import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import { renderToString } from 'react-dom/server';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Loader2, LocateFixed } from 'lucide-react';
import { toast } from 'sonner';
import MarkerCluster from '@/components/map/MarkerCluster';
import { MapController } from '@/components/map/discovery/MapController';
import { OTTAWA_CENTER } from '@/lib/mapPin';
import { thumbUrl } from '@/lib/imageUrl';
import { useConfigStore } from '@/stores/configStore';
import { ListingMaster, ListingType } from '@/types/domain';

// Custom Icons for different types — avoiding blue/green entirely since
// OpenStreetMap tiles are themselves blue (water) and green (parks), which
// made markers nearly invisible against the basemap.
const getIcon = (type: ListingType) => {
    let color = '#dc2626'; // Default: crimson
    if (type === 'GOODS') color = '#db2777'; // Magenta
    if (type === 'TASK') color = '#f59e0b'; // Amber
    if (type === 'RENTAL') color = '#7c3aed'; // Purple

    return L.divIcon({
        html: `<div style="background-color: ${color}; width: 30px; height: 30px; border-radius: 50%; border: 3px solid white; display: flex; align-items: center; justify-content: center; color: white; box-shadow: 0 2px 5px rgba(0,0,0,0.3);">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
               </div>`,
        className: 'custom-div-icon',
        iconSize: [30, 30],
        iconAnchor: [15, 30],
        popupAnchor: [0, -28],
    });
};

// Clustered markers take their popup as an HTML string, outside React. The
// link's data-listing-link is picked up by the click handler below.
const getPopupHtml = (listing: ListingMaster, isZh: boolean) => {
    const title = isZh ? (listing.titleZh || listing.titleEn) : (listing.titleEn || listing.titleZh);
    return renderToString(
        <a href={`/service/${listing.id}`} data-listing-link className="block w-[200px] no-underline">
            {listing.images?.[0] && (
                <img src={thumbUrl(listing.images[0], 480)} alt="" className="w-full h-24 object-cover rounded-lg" />
            )}
            <span className="block mt-2 font-bold text-sm leading-snug line-clamp-2 text-foreground">{title}</span>
            <span className="block mt-2 py-1.5 text-center bg-primary text-white rounded-lg text-xs font-bold">
                {isZh ? '查看详情' : 'View Details'}
            </span>
        </a>
    );
};

// Location is only requested when the visitor taps this.
const LocateButton = ({ onLocated }: { onLocated: (position: [number, number]) => void }) => {
    const map = useMap();
    const isZh = useConfigStore(state => state.language) === 'zh';
    const [isLocating, setIsLocating] = useState(false);
    const label = isZh ? '我的位置' : 'My location';

    const locate = () => {
        const onError = () => {
            setIsLocating(false);
            toast.error(isZh ? '无法获取您的位置' : 'Could not get your location');
        };
        if (!navigator.geolocation) return onError();
        setIsLocating(true);
        navigator.geolocation.getCurrentPosition(({ coords }) => {
            const position: [number, number] = [coords.latitude, coords.longitude];
            setIsLocating(false);
            onLocated(position);
            map.setView(position, 13);
        }, onError, { timeout: 15000 });
    };

    return (
        <button
            type="button"
            onClick={locate}
            disabled={isLocating}
            aria-label={label}
            title={label}
            className="absolute top-4 right-4 z-[1000] w-10 h-10 rounded-full bg-background border border-border shadow-lg flex items-center justify-center text-foreground hover:text-primary transition-colors"
        >
            {isLocating ? <Loader2 className="w-4 h-4 animate-spin" /> : <LocateFixed className="w-4 h-4" />}
        </button>
    );
};

interface DiscoveryMapProps {
    listings: ListingMaster[]; // Only those with a pin (see getPin)
    unpinnedCount: number;
    fitKey: string;
    onSearchArea: (bounds: L.LatLngBounds) => void;
}

const DiscoveryMap = ({ listings, unpinnedCount, fitKey, onSearchArea }: DiscoveryMapProps) => {
    const navigate = useNavigate();
    const isZh = useConfigStore(state => state.language) === 'zh';
    const [userPosition, setUserPosition] = useState<[number, number] | null>(null);

    const markers = useMemo(() => listings.map(listing => ({
        id: listing.id,
        position: [listing.location.coordinates!.lat, listing.location.coordinates!.lng] as [number, number],
        icon: getIcon(listing.type),
        popup: getPopupHtml(listing, isZh),
    })), [listings, isZh]);

    return (
        <div
            // `isolate` keeps Leaflet's high z-indexes below the header's menus.
            className="relative isolate h-full w-full"
            // Capture phase: Leaflet stops clicks inside popups from bubbling.
            onClickCapture={(e) => {
                const link = (e.target as Element).closest<HTMLAnchorElement>('a[data-listing-link]');
                if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
                e.preventDefault();
                navigate(link.getAttribute('href')!);
            }}
        >
            <MapContainer center={OTTAWA_CENTER} zoom={11} className="h-full w-full" zoomControl={false}>
                <TileLayer
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    maxZoom={19}
                    minZoom={8}
                />
                <MapController points={markers.map(m => m.position)} fitKey={fitKey} onSearchArea={onSearchArea} />
                <LocateButton onLocated={setUserPosition} />
                {userPosition && (
                    <Marker
                        position={userPosition}
                        icon={L.divIcon({
                            html: '<div class="w-4 h-4 bg-blue-500 rounded-full border-2 border-white shadow-lg"></div>',
                            className: 'user-location-icon',
                            iconSize: [16, 16],
                        })}
                    >
                        <Popup>{isZh ? '您在这里' : 'You are here'}</Popup>
                    </Marker>
                )}
                <MarkerCluster markers={markers} />
            </MapContainer>

            {unpinnedCount > 0 && (
                <p className="absolute bottom-[4.75rem] lg:bottom-6 left-3 z-[1000] max-w-[70%] px-3 py-1.5 rounded-full bg-background/95 border border-border shadow text-[11px] font-medium text-muted-foreground">
                    {isZh
                        ? `另有 ${unpinnedCount} 个没有本地定位，请看列表`
                        : `${unpinnedCount} more without a local pin — see the list`}
                </p>
            )}
        </div>
    );
};

export default DiscoveryMap;
