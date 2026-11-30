import { haversineMeters } from '@/lib/geo';
import { SERVICE_AREA_RADIUS_METERS } from '@/stores/configStore';
import { ListingMaster } from '@/types/domain';

export const OTTAWA_CENTER: [number, number] = [45.4215, -75.6972];

/**
 * Where a listing belongs on the map, if anywhere. Listings without a real
 * address are saved at the city-center default; pinning those would stack
 * businesses downtown that aren't there. Out-of-town offices aren't pinned
 * either. Both still show in the list.
 */
export const getPin = (listing: ListingMaster) => {
    const pin = listing.location?.coordinates;
    if (!pin) return null;
    const metersFromCenter = haversineMeters(OTTAWA_CENTER[0], OTTAWA_CENTER[1], pin.lat, pin.lng);
    return metersFromCenter < 1 || metersFromCenter > SERVICE_AREA_RADIUS_METERS ? null : pin;
};
