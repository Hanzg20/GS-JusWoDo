import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { RefCode } from '@/types/domain';

// Sentinel activeNodeId meaning "every node, not just one" — a real,
// user-selectable choice in NodePicker.tsx (shown as "Ottawa (All)"), and
// also the actual default a fresh visitor starts on (see activeNodeId
// below). Launch-phase call: pilot listing/post density is still thin
// enough that starting someone hard-scoped to one node (NODE_LEES et al)
// risked showing an empty page even when relevant content existed a few km
// away in another node — worse for a cold-start marketplace than showing
// something slightly farther away with its distance tag attached. Revisit
// once density grows per-node (change the default below to a real node, or
// make it conditional on a per-node listing count once that's worth the
// complexity) — picking a specific neighborhood already filters for real,
// this only concerns the starting point.
export const NODE_ALL = 'ALL';

export function browseNodeId(nodeId: string): string | undefined {
    return nodeId === NODE_ALL ? undefined : nodeId;
}

// Wide enough to cover Ottawa-Gatineau and surrounding rural fringes, tight
// enough to exclude Montreal (~190km) or Toronto (~400km). Used by
// MapDiscovery.tsx as its default search radius — the pilot's whole listing
// base fits inside one service area, so a map search should too, rather
// than defaulting to a few km that only covers wherever the viewer is
// standing.
export const SERVICE_AREA_RADIUS_METERS = 60000;

interface ConfigState {
    activeNodeId: string; // The selected Pilot Node (e.g. NODE_LEES)
    nodeSyncedFor: string; // Profile neighborhood last applied, so it doesn't undo the visitor's own choice
    refCodes: RefCode[];
    language: 'en' | 'zh';
    isLanguageAutoDetected: boolean; // Track if language was auto-detected
    setActiveNode: (nodeId: string) => void;
    syncProfileNode: (userId: string, nodeId: string) => void;
    setRefCodes: (codes: RefCode[]) => void;
    setLanguage: (lang: 'en' | 'zh') => void;
    initializeLanguage: () => void;
}

// Detect the visitor's language on first run. `navigator.language` alone
// is an unreliable signal for this product's actual audience — Chinese
// speakers in Ottawa very often run an en-CA/en-US OS or browser locale
// day-to-day while still wanting Chinese content here, and inside the
// Mini Program's sandboxed <web-view> the webview's own reported language
// can be generic/wrong regardless of the phone's real system language
// (the same class of "web-view can't see native context" gap already
// solved for geolocation — see GeoNodeAutoSelect in App.tsx).
const detectBrowserLanguage = (): 'en' | 'zh' => {
    // Mini Program shell reads the phone's real system language (a native
    // API the web-view itself has no access to — see pages/webview/webview.js
    // in the JustWeDo-MiniProgram project) and passes it in as ?wx_lang=,
    // e.g. "zh_CN"/"zh_TW"/"en". Authoritative when present — it can only
    // ever be set by our own Mini Program shell, never a regular visitor.
    const wxLang = new URLSearchParams(window.location.search).get('wx_lang');
    if (wxLang) {
        console.log('[Language Detection] Mini Program wx_lang:', wxLang);
        return wxLang.toLowerCase().startsWith('zh') ? 'zh' : 'en';
    }

    // Regular web / WeChat in-app browser: navigator.language is the
    // primary UI locale, but navigator.languages is the visitor's full
    // ordered preference list — checking it too catches a bilingual setup
    // (e.g. ['en-US', 'zh-CN']) where Chinese is listed but not first.
    const browserLang = navigator.language || (navigator as any).userLanguage;
    console.log('[Language Detection] Browser language:', browserLang);
    console.log('[Language Detection] All languages:', navigator.languages);

    const candidates = [browserLang, ...(navigator.languages || [])].filter(Boolean);
    if (candidates.some((l) => l.toLowerCase().startsWith('zh'))) {
        console.log('[Language Detection] Detected Chinese, setting to zh');
        return 'zh';
    }

    // Default to English
    console.log('[Language Detection] Detected non-Chinese, setting to en');
    return 'en';
};

export const useConfigStore = create<ConfigState>()(
    persist(
        (set, get) => ({
            activeNodeId: NODE_ALL, // Launch default — see NODE_ALL above
            nodeSyncedFor: '',
            refCodes: [],
            language: 'en', // Default language (will be auto-detected on first run)
            isLanguageAutoDetected: false,
            setActiveNode: (nodeId) => set({ activeNodeId: nodeId }),
            syncProfileNode: (userId, nodeId) => {
                const marker = `${userId}:${nodeId}`;
                if (get().nodeSyncedFor !== marker) set({ activeNodeId: nodeId, nodeSyncedFor: marker });
            },
            // "聊家常" reads as social chat to Mini Program review (社交 category
            // we don't hold), so the Mini Program shows a help/Q&A-framed pillar
            // name instead. Done here so every place that renders it agrees.
            setRefCodes: (codes) => set({
                // Inline check (not wechatShare's helper): wechatShare imports this store.
                refCodes: (window as any).__wxjs_environment === 'miniprogram'
                    ? codes.map(c => c.codeId === 'PILLAR_HELP' ? { ...c, zhName: '问邻里·助友邻' } : c)
                    : codes,
            }),
            setLanguage: (lang) => {
                set({ language: lang, isLanguageAutoDetected: true });
                // A ?lang= link (the zh/en page versions search engines index)
                // stays truthful when the visitor switches language on it.
                try {
                    const url = new URL(window.location.href);
                    if (url.searchParams.has('lang') && url.searchParams.get('lang') !== lang) {
                        url.searchParams.set('lang', lang);
                        window.history.replaceState(window.history.state, '', url);
                    }
                } catch { /* no window (tests) */ }
            },
            initializeLanguage: () => {
                // ?lang=zh / ?lang=en (from search results or shared links) wins
                // over the saved choice and auto-detection. Without it nothing
                // changes: the bare URL keeps adapting to the visitor.
                try {
                    const urlLang = new URLSearchParams(window.location.search).get('lang');
                    if (urlLang === 'zh' || urlLang === 'en') {
                        set({ language: urlLang, isLanguageAutoDetected: true });
                        return;
                    }
                } catch { /* no window (tests) */ }
                const state = get();
                // Only auto-detect if language has never been set by user
                if (!state.isLanguageAutoDetected) {
                    const detectedLang = detectBrowserLanguage();
                    console.log('[Language Detection] First run, setting language to:', detectedLang);
                    set({ language: detectedLang, isLanguageAutoDetected: true });
                } else {
                    console.log('[Language Detection] Language already set, keeping:', state.language);
                }
            },
        }),
        {
            name: 'gig-neighbor-config',
            partialize: (state) => ({
                language: state.language,
                activeNodeId: state.activeNodeId,
                nodeSyncedFor: state.nodeSyncedFor,
                isLanguageAutoDetected: state.isLanguageAutoDetected,
            }), // Persist language and location choice
        }
    )
);
