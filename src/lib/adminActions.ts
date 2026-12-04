// Super-admin actions (2026-12-04). The DB is the gate: RLS lets SUPER_ADMIN
// update posts, listings and provider profiles; reviews, comments and
// claim status go through admin-only RPCs. Admins hide, never delete, and
// every write lands in audit_logs (trigger log_admin_write).
import { supabase } from '@/lib/supabase';
import { isWeChatMiniProgramWebview } from '@/lib/wechatShare';
import type { ClaimStatus } from '@/types/domain';

type MaybeUser = { roles?: string[] } | null | undefined;

/** Admin tools show on the website only, never inside the Mini Program. */
export const isSuperAdmin = (user: MaybeUser) =>
    !!user?.roles?.includes('SUPER_ADMIN') && !isWeChatMiniProgramWebview();

const must = async <T extends { error: unknown }>(p: PromiseLike<T>) => {
    const r = await p;
    if (r.error) throw r.error;
    return r;
};

export const adminSetPostStatus = (id: string, status: 'ACTIVE' | 'HIDDEN') =>
    must(supabase.from('community_posts').update({ status }).eq('id', id).select('id').single());

export const adminSetPostPinned = (id: string, pinned: boolean) =>
    must(supabase.from('community_posts').update({ is_pinned: pinned }).eq('id', id).select('id').single());

export const adminSetListingStatus = (id: string, status: 'PUBLISHED' | 'ARCHIVED') =>
    must(supabase.from('listing_masters').update({ status }).eq('id', id).select('id').single());

export const adminUpdateProvider = (id: string, fields: {
    business_name_zh?: string; business_name_en?: string; description_zh?: string; description_en?: string;
}) => must(supabase.from('provider_profiles').update(fields).eq('id', id).select('id').single());

export const adminSetProviderStatus = (id: string, claimStatus: ClaimStatus, official: boolean) =>
    must(supabase.rpc('admin_set_provider_status', { p_id: id, p_claim_status: claimStatus, p_official: official }));

export const adminSetReviewHidden = (id: string, hidden: boolean) =>
    must(supabase.rpc('admin_set_review_hidden', { p_id: id, p_hidden: hidden }));

export const adminSetCommentHidden = (id: string, hidden: boolean) =>
    must(supabase.rpc('admin_set_comment_hidden', { p_id: id, p_hidden: hidden }));
