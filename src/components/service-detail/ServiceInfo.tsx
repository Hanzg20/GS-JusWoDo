import { Badge } from "@/components/ui/badge";
import { Sparkles, Check, Video } from "lucide-react";
import { MediaEmbed } from "@/components/Community/MediaEmbed";
import { ListingMaster } from "@/types/domain";
import { getTranslation } from "@/stores/listingStore";
import { useConfigStore } from "@/stores/configStore";
import { SERVICE_LANGUAGES } from "@/config/serviceLanguages";

interface ServiceInfoProps {
    master: ListingMaster;
    categoryName?: string;
}

export function ServiceInfo({ master, categoryName }: ServiceInfoProps) {
    const { language } = useConfigStore();
    const languages = SERVICE_LANGUAGES.filter(l => master.attributes?.languages?.includes(l.id));

    return (
        <div className="mb-8">
            <div className="flex items-center gap-2 mb-2">
                <h1 className="text-2xl font-black text-foreground tracking-tight leading-none">
                    {getTranslation(master, 'title')}
                </h1>
            </div>

            {categoryName && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-primary/5 text-primary text-[10px] font-black uppercase tracking-widest rounded-full mb-4">
                    <Sparkles className="w-3 h-3" />
                    {categoryName}
                </div>
            )}

            <p className="text-sm font-medium text-muted-foreground leading-relaxed mb-6">
                {getTranslation(master, 'description')}
            </p>

            {languages.length > 0 && (
                <p className="text-sm font-medium text-muted-foreground mb-6">
                    <span className="font-bold text-foreground">{language === 'zh' ? '服务语言：' : 'Languages: '}</span>
                    {languages.map(l => language === 'zh' ? l.zh : l.en).join(language === 'zh' ? '、' : ', ')}
                </p>
            )}

            {/* When this listing was last updated: a visible, honest freshness fact
                (the edge worker shows the same date to search engines). */}
            {master.updatedAt && (
                <p className="text-xs font-medium text-muted-foreground mb-6" data-listing-updated>
                    {language === 'zh' ? '信息更新于 ' : 'Updated '}
                    <time dateTime={master.updatedAt}>{master.updatedAt.slice(0, 10)}</time>
                </p>
            )}

            <div className="flex flex-wrap gap-2 mb-8">
                {master.tags.map(tag => (
                    <span key={tag} className="px-3 py-1.5 bg-muted/50 rounded-xl text-[10px] font-black text-muted-foreground flex items-center gap-1 uppercase tracking-tighter hover:bg-muted transition-colors">
                        <Check className="w-3 h-3 text-primary" /> {tag}
                    </span>
                ))}
            </div>

            {/* Video Embed */}
            {master.mediaUrl && (
                <div className="mb-8">
                    <h3 className="text-sm font-black uppercase tracking-widest text-foreground flex items-center gap-2 mb-4">
                        <div className="w-1.5 h-4 bg-primary rounded-full" />
                        {language === 'zh' ? '视频介绍' : 'Video Introduction'}
                    </h3>
                    <MediaEmbed content={master.mediaUrl} />
                </div>
            )}
        </div>
    );
}
