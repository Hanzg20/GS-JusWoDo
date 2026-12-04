import { BadgeCheck, Store } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ProviderProfile } from "@/types/domain";
import { isWeChatMiniProgramWebview } from "@/lib/wechatShare";
import { useAuthStore } from "@/stores/authStore";
import { useMessageStore } from "@/stores/messageStore";
import { SUPPORT_USER_ID } from "@/config/support";
import { promptLogin } from "@/components/common/LoginRequired";
import { cn } from "@/lib/utils";

// Trust marks agreed 2026-12-04:
// - one blue check only, for a fully certified merchant (computed in the DB);
// - partly checked merchants get no check, just the per-item 渥帮已核实 lines;
// - 渥帮自营 is a green word label, not a check;
// - pages JWD runs for a merchant say so in grey text, with a claim button.
// Like the credential lines, none of it shows in the Mini Program yet.

type P = Pick<ProviderProfile, 'trustStatus' | 'isOfficial' | 'claimStatus'> & { businessNameZh?: string; businessNameEn?: string };

export function VerifiedCheck({ provider, zh, className }: { provider: P; zh: boolean; className?: string }) {
    if (!provider.trustStatus?.certified || isWeChatMiniProgramWebview()) return null;
    const label = zh
        ? '渥帮认证商家：店主已认领，商业注册和行业执照都经渥帮人工核实'
        : 'JWD certified: claimed by the owner, business registration and licences checked by JWD';
    return (
        <BadgeCheck
            className={cn("w-6 h-6 shrink-0 fill-[#1d9bf0] text-white", className)}
            role="img" aria-label={label} data-verified-check
        >
            <title>{label}</title>
        </BadgeCheck>
    );
}

export function OfficialBadge({ provider, zh }: { provider: P; zh: boolean }) {
    if (!provider.isOfficial) return null;
    return (
        <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-black text-white" data-official>
            <Store className="w-3 h-3" aria-hidden /> {zh ? '渥帮自营' : 'Run by JWD'}
        </span>
    );
}

/** Grey note for pages JWD runs or compiled, with a claim button for the real owner. */
export function ClaimNote({ provider, zh, className }: { provider: P; zh: boolean; className?: string }) {
    const navigate = useNavigate();
    const { currentUser } = useAuthStore();
    const status = provider.claimStatus;
    if (!status || status === 'OWNER') return null;
    const inMiniProgram = isWeChatMiniProgramWebview();

    const text = status === 'JWD_MANAGED'
        ? (zh ? '店主授权，渥帮代为维护 · 消息由渥帮客服回复' : 'Listed with the owner\'s OK and kept up by JWD · JWD support answers messages')
        : (zh ? '信息由渥帮根据公开资料整理 · 店主还没认领' : 'Compiled by JWD from public information · not yet claimed by the owner');

    const claim = async () => {
        if (!currentUser) {
            promptLogin(navigate, zh, zh ? '登录后就能认领你的店' : 'Log in to claim your business');
            return;
        }
        try {
            await useMessageStore.getState().createConversation(currentUser.id, SUPPORT_USER_ID);
            toast.info(zh
                ? `请告诉渥帮客服：你要认领「${provider.businessNameZh || provider.businessNameEn || ''}」。我们会打商家公开的电话核实。`
                : `Tell JWD support you want to claim "${provider.businessNameEn || provider.businessNameZh || ''}". We'll confirm using the business's public phone number.`,
                { duration: 8000 });
            navigate('/chat');
        } catch (err) {
            console.error('Failed to open support chat:', err);
            toast.error(zh ? '暂时打不开客服聊天，请稍后再试' : 'Could not open support chat, please try again');
        }
    };

    return (
        <p className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground", className)} data-claim-status={status}>
            <span>{text}</span>
            {!inMiniProgram && (
                <button type="button" onClick={claim} className="font-bold text-primary underline-offset-2 hover:underline">
                    {zh ? '我是店主，认领' : 'I own this business'}
                </button>
            )}
        </p>
    );
}
