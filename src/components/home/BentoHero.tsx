import { SmartSearchBar } from "@/components/SmartSearchBar";
import { CategoryIconGrid } from "@/components/home/CategoryIconGrid";
import { useConfigStore } from "@/stores/configStore";
import { Check, Map } from "lucide-react";
import { Link } from "react-router-dom";
import { isWeChatMiniProgramWebview } from "@/lib/wechatShare";

// Brand copy (user, 2026-12-02): what JWD is for, why to trust it, and the
// warm brand line. Keep these three together.
const COPY = {
    zh: { title: '找靠谱的人，来渥帮', subtitle: '邻居点评，渥帮核实。', slogan: '生活有事渥帮来帮，邻里有问大家来答', promises: ['不卖排名', '资质人工核实', '点评来自真打过交道的邻居'] },
    en: { title: 'Find someone reliable? Come to JWD.', subtitle: 'Reviewed by neighbours. Checked by JWD.', slogan: 'Good neighbours, close to home', promises: ['Rankings are never for sale', 'Licences checked by hand', 'Reviews from people who dealt with them'] },
};

/** Positioning, search, then the three main ways in. Nothing paid or auto-playing. */
export function BentoHero() {
    const { language } = useConfigStore();
    const isZh = language === 'zh';
    const c = isZh ? COPY.zh : COPY.en;
    // The Mini Program doesn't show credential checks yet, so it doesn't list the promises either.
    const showPromises = !isWeChatMiniProgramWebview();

    return (
        <div className="relative bg-gradient-to-r from-primary/10 via-primary/5 to-secondary/10 p-4 sm:p-5 rounded-2xl border border-primary/15 shadow-2xs">
            {/* Background Primary Decor — clipped in its own layer so it doesn't
                force overflow:hidden on the card (that used to clip the search
                bar's category dropdown too). */}
            <div className="absolute inset-0 rounded-2xl overflow-hidden pointer-events-none">
                <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-br from-primary/10 to-transparent rounded-full blur-2xl -translate-y-1/2 translate-x-1/2" />
            </div>

            <div className="relative z-10 space-y-3">
                <div className="text-center pt-2 sm:pt-4 pb-1" data-home-positioning>
                    <h2 className="text-[26px] sm:text-4xl font-black tracking-tight text-slate-900 leading-tight">{c.title}</h2>
                    <p className="mt-1.5 text-base sm:text-lg font-semibold text-slate-600">{c.subtitle}</p>
                </div>

                {/* Search + Map — centered as one group, map button sits right against Search.
                    relative z-20 forces this whole row (incl. the category dropdown inside
                    SmartSearchBar) onto its own stacking layer above the tiles below —
                    without it, their transforms create stacking contexts that can paint
                    over the dropdown despite its z-50. */}
                <div className="relative z-20 flex items-center gap-2 max-w-2xl mx-auto">
                    <div className="flex-1 min-w-0">
                        <SmartSearchBar />
                    </div>
                    <Link
                        to="/discover?view=map"
                        title={isZh ? '地图发现' : 'Map Discovery'}
                        className="shrink-0 w-10 h-10 rounded-xl bg-white/90 border border-slate-200/80 flex items-center justify-center text-slate-600 hover:bg-primary hover:text-white hover:border-primary transition-all shadow-3xs"
                    >
                        <Map className="w-4 h-4" />
                    </Link>
                </div>

                {/* Warm one-line slogan — traded away the quick-search pills that
                    used to live here (House Cleaning/Snow Removal/etc. shortcuts)
                    in favor of something that says what JWD actually is: neighbors
                    helping neighbors, not just a services directory. */}
                <p className="text-center text-sm font-semibold text-primary">{c.slogan}</p>

                {showPromises && (
                    <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs sm:text-sm font-semibold text-slate-700" data-home-promises>
                        {c.promises.map(p => (
                            <li key={p} className="flex items-center gap-1"><Check className="w-3.5 h-3.5 text-primary" aria-hidden />{p}</li>
                        ))}
                    </ul>
                )}

                {/* As wide as the search row, so the two read as one group. */}
                <div className="max-w-2xl mx-auto">
                    <CategoryIconGrid />
                </div>
            </div>
        </div>
    );
}
