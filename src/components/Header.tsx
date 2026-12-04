import { Bell, User, PlusCircle, Globe, Search } from "lucide-react";
import { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { Button } from "./ui/button";
import { useAuthStore } from "@/stores/authStore";
import { useMessageStore } from "@/stores/messageStore";
import { useConfigStore } from "@/stores/configStore";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "./ui/dropdown-menu";
import { SmartSearchBar } from "./SmartSearchBar";
import { NodePicker } from "./NodePicker";

const Header = () => {
  const navigate = useNavigate();
  const location = useLocation();
  // BentoHero already renders a full search bar on the homepage —
  // don't duplicate it here, only show Header's search on other pages.
  const isHomepage = location.pathname === '/';
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const { currentUser, isLoading } = useAuthStore();
  const { totalUnreadCount, loadUnreadCount } = useMessageStore();
  const { language, setLanguage } = useConfigStore();

  // Load unread count on mount and when user changes
  useEffect(() => {
    if (currentUser?.id) {
      loadUnreadCount(currentUser.id);
    }
  }, [currentUser?.id, loadUnreadCount]);

  // Localized text dictionary
  const t = {
    // Same destination and same simplified form for everyone now (see
    // 2026-09-05 decisions unifying the category picker and Sell Items
    // form) — the button label shouldn't imply a role split that no
    // longer exists.
    post: language === 'zh' ? '发布' : 'Post',
    // "Ottawa" used to repeat here (h1 said "JWD Ottawa" stacked over the
    // tagline's "Ottawa & Kanata") — dropped in favor of a plain "JWD",
    // city name left to the tagline alone. Chinese brand is just "渥帮" —
    // "JWD" is the English-side name, redundant/unreadable-as-a-word here.
    brandName: language === 'zh' ? '渥帮' : 'JWD',
    tagline: language === 'zh' ? '邻里口碑圈' : 'Neighbour-trusted',
  };

  return (
    // Floating light-glass pill, after glass-ui v2 (same family as the phone
    // tab bar, but light so the logo and brand green stay readable). 8px gap +
    // 56px pill = the same 64px as before, so the top-16 sticky bars still fit.
    <header className="sticky top-0 z-50 px-2 pt-2 md:px-4">
      <div className="jwd-topbar max-w-7xl mx-auto">
      <div className="flex items-center justify-between h-14 px-3 max-[359px]:pl-2 gap-2 max-[359px]:gap-1 sm:gap-4">
        {/* Logo & Location */}
        <div className="flex items-center gap-3 max-[359px]:gap-2 shrink-0">
          <Link to="/" className="flex items-center gap-2.5 max-[359px]:gap-2 shrink-0 focus:scale-95 transition-transform">
            <img src="/logo.png" alt="渥帮 JWD Logo" className="w-9 h-9 max-[359px]:w-8 max-[359px]:h-8 rounded-xl object-cover shadow-sm" />
            <div className="flex flex-col">
              <h1 className="text-base font-black tracking-tight text-slate-900 leading-none">{t.brandName}</h1>
              <span className="block whitespace-nowrap text-[10px] font-semibold text-primary/80 tracking-wide mt-0.5">{t.tagline}</span>
            </div>
          </Link>

          {/* Community node picker — District > Node, see NodePicker.tsx
              (not to be confused with LocationPicker.tsx, the map/pin-drop
              component used by the publish flow). Shown on every screen size
              — it used to be sm:flex-only and invisible on mobile entirely,
              cutting off the one control that lets a phone user switch
              neighborhoods. */}
          <NodePicker className="flex" />
        </div>

        {/* Desktop Search Bar */}
        {!isHomepage && (
          <div className="hidden md:block flex-1 max-w-lg mx-auto">
            <SmartSearchBar isCompact />
          </div>
        )}

        {/* Navigation Actions */}
        <div className="flex items-center gap-2 max-[359px]:gap-1 shrink-0">
          {/* Central Post Action — always the structured Publish.tsx flow,
              which already narrows its category choices by role (buyer:
              Task; provider: Service/Goods). LitePost (lightweight
              community content) stays scoped to the Community page's own
              post button, not this one. */}
          <Button
            size="sm"
            className="rounded-full h-9 px-4 font-bold text-xs gap-1.5 shadow-sm bg-primary text-white hover:bg-primary/90 hidden sm:flex jwd-press"
            onClick={() => navigate('/post-gig')}
          >
            <PlusCircle className="w-4 h-4" /> {t.post}
          </Button>

          {/* Mobile Search Toggle — not on homepage, BentoHero already has a search bar there */}
          {!isHomepage && (
            <Button
              variant="ghost"
              size="icon"
              className="jwd-glass-btn md:hidden rounded-full w-9 h-9 max-[359px]:w-8 max-[359px]:h-8"
              onClick={() => setShowMobileSearch(!showMobileSearch)}
            >
              <Search className="w-4 h-4 text-muted-foreground" />
            </Button>
          )}

          {/* Messages Notification Bell — same destination and same
              unread badge as MobileBottomNav's "Messages" tab, which is
              always on-screen on mobile, so this was pure duplication
              fighting the picker/icons for room on a narrow header.
              Desktop has no bottom nav, so it stays there. */}
          <Button
            variant="ghost"
            size="icon"
            className="jwd-glass-btn relative rounded-full w-9 h-9 hidden md:inline-flex"
            onClick={() => navigate('/messages')}
          >
            <Bell className="w-4.5 h-4.5 text-slate-600" />
            {totalUnreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-red-500 rounded-full text-[10px] font-bold text-white flex items-center justify-center shadow-md border-2 border-white animate-pulse">
                {totalUnreadCount > 99 ? '99+' : totalUnreadCount}
              </span>
            )}
          </Button>

          {/* Language Selector */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="jwd-glass-btn rounded-full w-9 h-9 max-[359px]:w-8 max-[359px]:h-8">
                <Globe className="w-4.5 h-4.5 text-slate-600" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="jwd-glass-menu rounded-2xl border-border/10">
              <DropdownMenuItem className="font-bold text-xs" onClick={() => setLanguage('en')}>
                English {language === 'en' && '✓'}
              </DropdownMenuItem>
              <DropdownMenuItem className="font-bold text-xs" onClick={() => setLanguage('zh')}>
                中文 {language === 'zh' && '✓'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* User Profile Avatar — same destination as MobileBottomNav's
              "Me"/"注册" tab, which now also shows the avatar itself, so
              this was pure duplication on mobile. Desktop has no bottom
              nav, so it stays there. */}
          <button
            onClick={() => navigate(currentUser ? '/profile' : '/login')}
            className="jwd-press relative overflow-hidden w-9 h-9 rounded-full border border-border/20 shadow-sm hidden md:inline-flex"
          >
            {isLoading ? (
              <div className="absolute inset-0 flex items-center justify-center bg-muted">
                <div className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              </div>
            ) : currentUser ? (
              <img src={currentUser.avatar} alt="User Avatar" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-primary/10 flex items-center justify-center text-primary">
                <User className="w-4 h-4" />
              </div>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Search Overlay */}
      {showMobileSearch && (
        <div className="md:hidden px-3 pb-3 animate-in slide-in-from-top-2">
          <SmartSearchBar isCompact />
        </div>
      )}
      </div>
    </header>
  );
};

export default Header;
