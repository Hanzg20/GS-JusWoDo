import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { LoginRequired } from "@/components/common/LoginRequired";
import { Loading } from "@/components/Loading";
import { useAuthStore } from "@/stores/authStore";

// Wraps every /admin/* route. Instead of silently bouncing to the homepage
// (which looked like a broken link when the wrong account was signed in),
// it says why and which account is signed in. The DB is still the real
// gate: every admin RPC checks is_directory_admin().
export function AdminGate({ children }: { children: ReactNode }) {
    const navigate = useNavigate();
    const { currentUser, isLoading } = useAuthStore();

    if (isLoading) return <Loading />;
    if (!currentUser) return <LoginRequired message="这是管理员页面，请先用管理员账号登录" />;
    if (currentUser.roles?.includes('SUPER_ADMIN')) return <>{children}</>;

    return (
        <div className="min-h-screen bg-background flex flex-col">
            <Header />
            <div className="flex-1 flex items-center justify-center p-6">
                <div className="text-center max-w-sm space-y-4" data-admin-gate>
                    <ShieldAlert className="w-14 h-14 text-muted-foreground/30 mx-auto" />
                    <p className="font-bold">这个页面只有管理员能打开</p>
                    <p className="text-sm text-muted-foreground">
                        你现在登录的是「{currentUser.name || '当前账号'}」，不是管理员账号。请退出后，用管理员账号重新登录再打开这个网址。
                    </p>
                    <Button variant="outline" className="rounded-2xl" onClick={() => navigate('/')}>回首页</Button>
                </div>
            </div>
        </div>
    );
}
