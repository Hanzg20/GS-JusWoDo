import { useMemo } from "react";
import { LayoutGrid, Tag } from "lucide-react";
import { Link } from "react-router-dom";
import { HomeSection } from "@/components/home/HomeSection";
import { Skeleton } from "@/components/ui/skeleton";
import { DEFAULT_TONE, getCategoryTone } from "@/config/cardTones";
import { HOME_CATEGORIES } from "@/config/homeCategories";
import { MAX_HOME_CATEGORIES, pickHomeCategories } from "@/lib/homeCategories";
import { isWeChatMiniProgramWebview } from "@/lib/wechatShare";
import { useConfigStore } from "@/stores/configStore";
import { ListingMaster } from "@/types/domain";

interface ServiceCategoriesProps {
  listings: ListingMaster[];
  /** Waiting for the listings or the category names. */
  isLoading: boolean;
}

/**
 * Homepage links to Services categories. They show what kind of service it is,
 * in the same color as its cards. Solid circles are for section titles and
 * provider identities, so these are pale squares.
 */
export function ServiceCategories({ listings, isLoading }: ServiceCategoriesProps) {
  const { language, refCodes } = useConfigStore();
  const isZh = language === 'zh';
  const inMiniProgram = isWeChatMiniProgramWebview();
  const categories = useMemo(
    () => pickHomeCategories(listings, refCodes, inMiniProgram),
    [listings, refCodes, inMiniProgram]
  );

  if (!isLoading && categories.length === 0) return null;

  return (
    <HomeSection
      title={isZh ? '服务分类' : 'Browse Services'}
      icon={LayoutGrid}
      tone={DEFAULT_TONE}
      to="/category/service"
    >
      {/* Equal columns: four on phones, and one row on wide screens. */}
      <div className="grid grid-cols-4 gap-2 md:flex" aria-busy={isLoading}>
        {isLoading ? (
          [...Array(inMiniProgram ? 4 : MAX_HOME_CATEGORIES)].map((_, i) => (
            <div key={i} className="md:flex-1 flex flex-col items-center gap-1.5">
              <Skeleton className="w-[46px] h-[46px] md:w-[52px] md:h-[52px] rounded-2xl" />
              <Skeleton className="w-12 h-[15px] md:h-[17.5px]" />
            </div>
          ))
        ) : categories.map(category => {
          const look = HOME_CATEGORIES.get(category.codeId);
          const Icon = look?.icon || Tag;
          const tone = getCategoryTone(category);
          return (
            <Link
              key={category.codeId}
              to={`/category/service?categoryId=${category.codeId}`}
              title={isZh ? category.zhName : (category.enName || category.zhName)}
              data-home-category={category.codeId}
              className="group min-w-0 md:flex-1 flex flex-col items-center gap-1.5 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              <span
                className="w-[46px] h-[46px] md:w-[52px] md:h-[52px] rounded-2xl border flex items-center justify-center transition-transform motion-safe:group-hover:-translate-y-0.5 motion-safe:group-active:scale-95"
                style={{
                  color: `hsl(${tone})`,
                  borderColor: `hsl(${tone} / 0.22)`,
                  backgroundImage: `linear-gradient(160deg, hsl(${tone} / 0.15), hsl(${tone} / 0.06))`,
                }}
              >
                <Icon className="w-[22px] h-[22px] md:w-6 md:h-6" strokeWidth={2} aria-hidden="true" />
              </span>
              <span className="max-w-full text-center text-xs md:text-sm !leading-tight font-semibold text-foreground/80 group-hover:text-foreground transition-colors">
                {isZh
                  ? (look?.zh || category.zhName)
                  : (look?.en || category.enName || category.zhName)}
              </span>
            </Link>
          );
        })}
      </div>
    </HomeSection>
  );
}
