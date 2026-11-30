import { useEffect, useRef, useState } from 'react';
import { useMap, useMapEvents } from 'react-leaflet';
import { Button } from '@/components/ui/button';
import { Search } from 'lucide-react';
import { useConfigStore } from '@/stores/configStore';
import L from 'leaflet';

interface MapControllerProps {
    /** Fits the map to these whenever fitKey changes. */
    points: [number, number][];
    fitKey: string;
    onSearchArea: (bounds: L.LatLngBounds) => void;
}

export function MapController({ points, fitKey, onSearchArea }: MapControllerProps) {
    const map = useMap();
    const [moved, setMoved] = useState(false);
    const [hasPopup, setHasPopup] = useState(false); // the button would cover it
    const isFitting = useRef(false); // our own zoom isn't the visitor moving the map
    const { language } = useConfigStore();

    useMapEvents({
        popupopen: () => setHasPopup(true),
        popupclose: () => setHasPopup(false),
        dragend: () => setMoved(true),
        zoomend: () => { if (!isFitting.current) setMoved(true); },
    });

    useEffect(() => {
        isFitting.current = true;
        map.invalidateSize({ animate: false });
        if (points.length > 0) {
            map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 14, animate: false });
        }
        isFitting.current = false;
        setMoved(false);
        // Only for a new set of results: narrowing the list to an area must
        // not move the map the visitor just positioned.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [map, fitKey]);

    // The map's column changes size with the window.
    useEffect(() => {
        const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }));
        observer.observe(map.getContainer());
        return () => observer.disconnect();
    }, [map]);

    return (
        <div className="absolute top-4 left-0 right-0 z-[1000] flex justify-center pointer-events-none">
            {moved && !hasPopup && (
                <Button
                    size="sm"
                    className="rounded-full shadow-lg pointer-events-auto gap-2 px-4 font-bold animate-in fade-in"
                    onClick={() => {
                        onSearchArea(map.getBounds());
                        setMoved(false);
                    }}
                >
                    <Search className="w-4 h-4" />
                    {language === 'zh' ? '搜索此区域' : 'Search this area'}
                </Button>
            )}
        </div>
    );
}
