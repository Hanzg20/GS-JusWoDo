import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { DIRECTORY_CATEGORIES, DirectoryEntry, getDirectoryImageUrls, pickDailyEntries } from "@/lib/directory";
import { isWeChatMiniProgramWebview } from "@/lib/wechatShare";
import { useConfigStore } from "@/stores/configStore";

type PreviewEntry = Pick<DirectoryEntry, 'id' | 'category' | 'name_zh' | 'name_en' | 'images'>;

const PREVIEW_COUNT = 12;

/**
 * Homepage strip for 商家名录. A content section under the 3 pillars, not a
 * 4th pillar tile. Renders nothing in the Mini Program (see
 * useDirectoryAvailable), or when nothing is published / loading fails, so
 * the homepage never shows an empty or broken block.
 */
export function DirectoryPreview() {
    const isZh = useConfigStore(s => s.language) === 'zh';
    const [entries, setEntries] = useState<PreviewEntry[]>([]);
    const [total, setTotal] = useState(0);
    const [imageUrls, setImageUrls] = useState<Record<string, string>>({});

    useEffect(() => {
        if (isWeChatMiniProgramWebview()) return;
        let cancelled = false;

        const load = async () => {
            const { data, error } = await supabase
                .from('directory_entries')
                .select('id, category, name_zh, name_en, images')
                .eq('status', 'PUBLISHED')
                .order('id');
            if (error) {
                console.error('Failed to load directory preview:', error);
                return;
            }
            const all = (data as PreviewEntry[] | null) || [];
            const picked = pickDailyEntries(all, PREVIEW_COUNT);
            if (cancelled) return;
            setTotal(all.length);
            setEntries(picked);

            const urls = await getDirectoryImageUrls(picked.flatMap(e => e.images || []));
            if (!cancelled) setImageUrls(urls);
        };
        load();

        return () => { cancelled = true; };
    }, []);

    if (entries.length === 0 || isWeChatMiniProgramWebview()) return null;

    return (
        <section className="space-y-4" aria-labelledby="directory-preview-title">
            <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-3">
                <h2 id="directory-preview-title" className="text-sm sm:text-base font-bold">
                    {isZh ? '本地商家 · 专业人士' : 'Local Businesses & Pros'}
                </h2>
                <Link
                    to="/directory"
                    className="flex items-center gap-1 shrink-0 text-xs sm:text-sm font-bold text-primary hover:text-primary/80 transition-colors"
                >
                    <span>{isZh ? `全部 ${total} 家` : `See all ${total}`}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                </Link>
            </div>

            <div className="flex gap-3 overflow-x-auto scrollbar-hide pb-1">
                {entries.map(entry => {
                    const name = isZh ? entry.name_zh : (entry.name_en || entry.name_zh);
                    const category = DIRECTORY_CATEGORIES.find(c => c.id === entry.category);
                    // First photo that's actually available, so one missing
                    // upload falls back to the next photo or the initial.
                    const photo = (entry.images || []).find(image => imageUrls[image]);

                    return (
                        <Link
                            key={entry.id}
                            to={`/directory?entry=${entry.id}`}
                            className="group w-36 sm:w-44 shrink-0 rounded-2xl border border-border bg-card overflow-hidden hover:shadow-md transition-shadow"
                        >
                            <div className="h-28 sm:h-32 bg-white border-b border-border flex items-center justify-center p-2">
                                {photo ? (
                                    <img
                                        src={imageUrls[photo]}
                                        alt=""
                                        loading="lazy"
                                        className="w-full h-full object-contain"
                                    />
                                ) : (
                                    <span className="text-3xl font-black text-primary/60" aria-hidden="true">
                                        {name.charAt(0)}
                                    </span>
                                )}
                            </div>
                            <div className="p-3">
                                <h3 className="text-sm font-bold leading-snug line-clamp-2 min-h-[2.5rem] group-hover:text-primary transition-colors">
                                    {name}
                                </h3>
                                <p className="text-xs text-muted-foreground truncate mt-1">
                                    {category && (isZh ? category.zh : category.en)}
                                </p>
                            </div>
                        </Link>
                    );
                })}
            </div>
        </section>
    );
}
