import { SmartSearchBar } from "@/components/SmartSearchBar";
import { CategoryIconGrid } from "@/components/home/CategoryIconGrid";
import { useConfigStore } from "@/stores/configStore";
import { Map } from "lucide-react";
import { Link } from "react-router-dom";

/** Search first, then the three main ways in. Nothing paid or auto-playing. */
export function BentoHero() {
    const { language } = useConfigStore();
    const isZh = language === 'zh';

    return (
        <div className="relative bg-gradient-to-r from-primary/10 via-primary/5 to-secondary/10 p-4 sm:p-5 rounded-2xl border border-primary/15 shadow-2xs">
            {/* Background Primary Decor — clipped in its own layer so it doesn't
                force overflow:hidden on the card (that used to clip the search
                bar's category dropdown too). */}
            <div className="absolute inset-0 rounded-2xl overflow-hidden pointer-events-none">
                <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-br from-primary/10 to-transparent rounded-full blur-2xl -translate-y-1/2 translate-x-1/2" />
            </div>

            <div className="relative z-10 space-y-3">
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
                <p className="text-center text-sm font-semibold text-slate-600">
                    {isZh ? '生活有事渥帮来帮，邻里有问大家来答' : 'Good neighbors, close to home'}
                </p>

                {/* As wide as the search row, so the two read as one group. */}
                <div className="max-w-2xl mx-auto">
                    <CategoryIconGrid />
                </div>
            </div>
        </div>
    );
}
