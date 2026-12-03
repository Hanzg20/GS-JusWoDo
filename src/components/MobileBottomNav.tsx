import { useNavigate, useLocation } from "react-router-dom";
import { Compass, MessageSquare, User, PlusSquare, Store, Users } from "lucide-react";
import { useConfigStore } from "@/stores/configStore";
import { useMessageStore } from "@/stores/messageStore";
import { useAuthStore } from "@/stores/authStore";
import { useEffect, useState } from "react";

export default function MobileBottomNav() {
    const navigate = useNavigate();
    const location = useLocation();
    const language = useConfigStore(state => state.language);
    const { currentUser } = useAuthStore();
    const { totalUnreadCount, loadConversations, loadUnreadCount } = useMessageStore();
    // Header used to also carry a profile avatar button going to the same
    // /profile destination — pure duplication on mobile (same fix as the
    // header's notification bell), so that's gone and this tab now does
    // double duty: shows the signed-in user's own avatar instead of a
    // generic icon, and prompts sign-up when there's nobody signed in.
    const [avatarFailed, setAvatarFailed] = useState(false);
    // Reset the failure flag when the avatar URL itself changes (new user
    // logged in, or they updated their photo) — otherwise one broken image
    // permanently suppresses every avatar shown here for the rest of the tab's life.
    useEffect(() => {
        setAvatarFailed(false);
    }, [currentUser?.avatar]);

    // Load conversations to get unread count on mount
    useEffect(() => {
        if (currentUser?.id) {
            loadConversations(currentUser.id);
        }
    }, [currentUser?.id, loadConversations]);

    // Poll for unread count updates every 30 seconds
    useEffect(() => {
        if (!currentUser?.id) return;

        const interval = setInterval(() => {
            loadUnreadCount(currentUser.id);
        }, 30000); // Update every 30 seconds

        return () => clearInterval(interval);
    }, [currentUser?.id, loadUnreadCount]);

    // Refresh unread count when navigating away from messages page
    useEffect(() => {
        if (currentUser?.id && location.pathname !== '/messages' && location.pathname !== '/chat') {
            loadUnreadCount(currentUser.id);
        }
    }, [location.pathname, currentUser?.id, loadUnreadCount]);

    // Hide on specific pages
    if (
        location.pathname.startsWith("/scan") ||
        location.pathname.startsWith("/service/") ||
        location.pathname.startsWith("/community/") ||
        location.pathname === "/checkout" ||
        location.pathname === "/payment-success" ||
        location.pathname.startsWith("/chat/")
    ) {
        return null;
    }

    // Labels finalized 2026-09-08 — "Neighbors" over the punchier "Block"
    // since that's North-American-specific slang and this app's bilingual
    // EN/ZH Ottawa audience needs the unambiguous word.
    const navItems = [
        {
            id: "home",
            icon: Compass,
            label: language === 'zh' ? '发现' : 'Discover',
            path: "/",
        },
        {
            id: "community",
            icon: Users,
            label: language === 'zh' ? '邻里圈' : 'Neighbors',
            path: "/community",
        },
        {
            id: "post",
            icon: PlusSquare,
            label: language === 'zh' ? '发布' : 'Post',
            path: "/publish", // Changed to central publish page
        },
        {
            id: "messages",
            icon: MessageSquare,
            label: language === 'zh' ? '聊天' : 'Chat',
            path: "/chat", // Confirmed route
        },
        {
            id: "me",
            icon: User,
            label: language === 'zh' ? '我' : 'Me',
            path: "/profile",
            showAvatar: !!currentUser && !!currentUser.avatar && !avatarFailed,
        },
    ];


    // Floating glass tab bar, after glass-ui v2's phone tab bar: a dark
    // frosted pill inset from the screen edges; the current tab is a white
    // pill; a press springs back. Styles live in index.css (.jwd-tabbar).
    return (
        <nav className="jwd-tabbar md:hidden" aria-label={language === 'zh' ? '主导航' : 'Main'}>
            {navItems.map((item) => {
                const isActive = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path));

                return (
                    <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate(item.path)}
                        aria-current={isActive ? 'page' : undefined}
                        className="jwd-tab"
                    >
                        {item.showAvatar ? (
                            <img
                                src={currentUser!.avatar}
                                alt=""
                                onError={() => setAvatarFailed(true)}
                                className="jwd-tab-avatar"
                            />
                        ) : (
                            <item.icon strokeWidth={isActive ? 2.4 : 2} aria-hidden="true" />
                        )}
                        <span className="jwd-tab-label">{item.label}</span>
                        {/* Unread badge for messages */}
                        {item.path === "/chat" && totalUnreadCount > 0 && (
                            <span className="jwd-tab-badge" aria-label={language === 'zh' ? `${totalUnreadCount} 条未读` : `${totalUnreadCount} unread`}>
                                {totalUnreadCount > 99 ? '99+' : totalUnreadCount}
                            </span>
                        )}
                    </button>
                );
            })}
        </nav>
    );
}
