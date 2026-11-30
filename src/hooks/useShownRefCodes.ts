import { useEffect, useMemo, useState } from 'react';
import { repositoryFactory } from '@/services/repositories/factory';
import { useConfigStore } from '@/stores/configStore';
import { isWeChatMiniProgramWebview } from '@/lib/wechatShare';

// Last known result, so tabs don't blink in again on every page.
let lastUsed: Set<string> | null = null;

/**
 * refCodes for category menus and tabs, without Services categories (and
 * groups) that have nothing to show. They come back by themselves once they
 * have a listing. In the Mini Program only listings visible there count, so
 * its menus never name finance, legal or medical groups whose listings are
 * all hidden. While loading or if the check fails, the website keeps its last
 * known result (or shows everything after a failed first check); the Mini
 * Program shows no Services categories until a check succeeds.
 */
export function useShownRefCodes() {
    const { refCodes } = useConfigStore();
    const [used, setUsed] = useState(lastUsed);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let isCurrent = true;
        repositoryFactory.getListingRepository().getUsedCategoryIds()
            .then(ids => {
                lastUsed = new Set(ids);
                if (isCurrent) setUsed(lastUsed);
            })
            .catch(err => {
                console.error('Failed to load used categories:', err);
                if (isCurrent) setFailed(true);
            });
        return () => { isCurrent = false; };
    }, []);

    return useMemo(() => {
        if (!used && failed && !isWeChatMiniProgramWebview()) return refCodes;

        const groupIds = new Set(refCodes
            .filter(r => r.type === 'INDUSTRY' && r.parentId === 'PILLAR_SERVICE')
            .map(r => r.codeId));
        const isShownCategory = (r: typeof refCodes[number]) => !!used?.has(r.codeId);
        const shownGroupIds = new Set(refCodes
            .filter(r => r.type === 'CATEGORY' && isShownCategory(r))
            .map(r => r.parentId));

        return refCodes.filter(r => {
            if (groupIds.has(r.codeId)) return shownGroupIds.has(r.codeId);
            if (r.type === 'CATEGORY' && groupIds.has(r.parentId || '')) return isShownCategory(r);
            return true;
        });
    }, [refCodes, used, failed]);
}
