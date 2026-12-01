import { HOME_CATEGORIES, NOT_A_MINI_PROGRAM_SHORTCUT } from '@/config/homeCategories';
import { ListingMaster, RefCode } from '@/types/domain';

export const MAX_HOME_CATEGORIES = 8;
const MIN_HOME_CATEGORIES = 4; // one row on a phone

/**
 * The Services categories to link to from the homepage: those where visitors
 * can compare at least two providers, or any with one if that leaves too few
 * to fill a row. The most providers win a place, never payment. None if
 * there still aren't enough. `listings` are the ones shown on the homepage, so
 * the neighborhood and the Mini Program's rules already apply.
 */
export function pickHomeCategories(listings: ListingMaster[], refCodes: RefCode[], inMiniProgram: boolean): RefCode[] {
    const providersIn = new Map<string, Set<string>>();
    for (const listing of listings) {
        // Only what the linked page, /category/service, lists.
        if (listing.type !== 'SERVICE' || !listing.categoryId) continue;
        if (inMiniProgram && NOT_A_MINI_PROGRAM_SHORTCUT.includes(listing.categoryId)) continue;
        const providers = providersIn.get(listing.categoryId) || new Set<string>();
        providersIn.set(listing.categoryId, providers.add(listing.providerId));
    }

    const count = (category: RefCode) => providersIn.get(category.codeId)?.size || 0;
    const order = [...HOME_CATEGORIES.keys()];
    const position = (category: RefCode) => {
        const index = order.indexOf(category.codeId);
        return index === -1 ? order.length : index;
    };

    const used = refCodes
        .filter(r => r.type === 'CATEGORY' && count(r) > 0)
        .sort((a, b) => position(a) - position(b));
    const comparable = used.filter(category => count(category) >= 2);
    const choices = comparable.length >= MIN_HOME_CATEGORIES ? comparable : used;
    if (choices.length < MIN_HOME_CATEGORIES) return [];

    return [...choices]
        .sort((a, b) => count(b) - count(a))
        .slice(0, MAX_HOME_CATEGORIES)
        .sort((a, b) => position(a) - position(b));
}
