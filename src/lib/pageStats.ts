import { supabase } from "@/lib/supabase";

// Our own open/click counts for notes, services and merchant pages
// (supabase/migrations/20261208_page_stats.sql, report at /admin/stats).
// The database keeps one row per visitor, per day, per thing, per action,
// so calling this on every render or refresh is harmless. Never throws and
// never blocks the page.

export type StatKind = 'post' | 'listing' | 'provider';
export type StatAction = 'view' | 'chat' | 'quote';

const VISITOR_KEY = 'jwd_visitor';

// A random id kept in this browser, so repeat visits count as one person.
// Not linked to the account, name or IP.
function visitorId(): string {
    try {
        let v = localStorage.getItem(VISITOR_KEY);
        if (!v || !/^[a-z0-9]{8,40}$/.test(v)) {
            v = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 20);
            localStorage.setItem(VISITOR_KEY, v);
        }
        return v;
    } catch {
        return 'nostorage' + Math.random().toString(36).slice(2, 12);
    }
}

// Where the visit came from. WeChat adds ?from=timeline / singlemessage /
// groupmessage to links opened from a share card.
function source(): 'web' | 'wechat' | 'wechat_share' | 'miniprogram' {
    const ua = navigator.userAgent.toLowerCase();
    if (ua.includes('miniprogram') || (window as unknown as { __wxjs_environment?: string }).__wxjs_environment === 'miniprogram') return 'miniprogram';
    const from = new URLSearchParams(window.location.search).get('from');
    if (from && /timeline|message/.test(from)) return 'wechat_share';
    if (ua.includes('micromessenger')) return 'wechat';
    return 'web';
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sent = new Set<string>();

export function trackPage(kind: StatKind, id: string | undefined | null, action: StatAction = 'view'): void {
    if (!id || !UUID.test(id)) return;
    const key = `${kind}|${id}|${action}`;
    if (sent.has(key)) return; // once per page load is enough; the DB dedupes per day
    sent.add(key);
    supabase.rpc('log_page_event', {
        p_kind: kind, p_target: id, p_action: action, p_source: source(), p_visitor: visitorId(),
    }).then(({ error }) => { if (error) console.warn('page stat not logged', error.message); });
}
