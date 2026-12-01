import { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, LucideIcon, Plus } from "lucide-react";
import { ListingCard } from "@/components/ListingCard";
import { useConfigStore } from "@/stores/configStore";
import { ListingMaster } from "@/types/domain";
import { cn } from "@/lib/utils";

interface HomeSectionProps {
  title: string;
  icon: LucideIcon;
  tone: string; // "hue saturation% lightness%", the same as on the cards
  to: string;
  items?: ListingMaster[];
  /** Fills the gap when there's an odd number of cards. */
  cta?: { label: string; to: string };
  /** Shown instead of listing cards. */
  children?: ReactNode;
}

/** One homepage category: its icon and color, a few cards, and a link to the rest. */
export const HomeSection = ({ title, icon: Icon, tone, to, items = [], cta, children }: HomeSectionProps) => {
  const { language } = useConfigStore();
  const isSmall = !children && items.length <= 2;

  return (
    // On wide screens, small sections sit two to a row.
    <section data-home-section={title} className={cn("min-w-0 space-y-3", !isSmall && "md:col-span-2")}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="min-w-0 flex items-center gap-2 text-base sm:text-lg font-extrabold">
          <span
            className="shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-white shadow-sm"
            style={{ backgroundColor: `hsl(${tone})` }}
          >
            <Icon className="w-4 h-4" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <span className="truncate">{title}</span>
        </h2>
        <Link
          to={to}
          aria-label={`${language === 'zh' ? '查看更多' : 'View more'}: ${title}`}
          className="shrink-0 flex items-center gap-1 text-xs sm:text-sm font-bold text-primary hover:text-primary/80 transition-colors"
        >
          {language === 'zh' ? '查看更多' : 'View More'}
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {children || (
        <div className={cn("grid grid-cols-2 gap-3 sm:gap-4", !isSmall && "md:grid-cols-4")}>
          {items.map(item => <ListingCard key={item.id} item={item} />)}
          {cta && items.length % 2 === 1 && (
            <Link
              to={cta.to}
              className="min-h-[10rem] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2 p-4 text-center text-xs sm:text-sm font-bold text-foreground/80 hover:text-foreground transition-colors"
              style={{ borderColor: `hsl(${tone} / 0.4)`, backgroundColor: `hsl(${tone} / 0.05)` }}
            >
              <span
                className="w-9 h-9 rounded-full flex items-center justify-center text-white"
                style={{ backgroundColor: `hsl(${tone})` }}
              >
                <Plus className="w-5 h-5" aria-hidden="true" />
              </span>
              {cta.label}
            </Link>
          )}
        </div>
      )}
    </section>
  );
};
