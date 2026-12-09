import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Header from "@/components/Header";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

// Admin: operations numbers — how many people opened each 邻里圈 note,
// service and merchant page, and how many tapped 聊一聊 / 要个报价.
// Data: page_events via admin_page_stats (supabase/migrations/20261208_page_stats.sql),
// logged by src/lib/pageStats.ts. Each person counts once per day per page.
// AdminGate (AnimatedRoutes) already keeps non-admins out. Admin pages stay in Chinese.

interface PostRow { id: string; title: string; author: string | null; is_ai: boolean; created_at: string; views: number; people: number; from_share: number; total_views: number }
interface ListingRow { id: string; title: string; provider: string | null; type: string; views: number; people: number; chats: number; quotes: number; from_share: number }
interface ProviderRow { id: string; name: string; views: number; people: number; chats: number }
interface Stats {
    from: string; to: string;
    totals: { views: number; people: number; chats: number; quotes: number };
    by_day: { day: string; views: number; people: number; contacts: number }[];
    by_source: Record<string, number>;
    posts: PostRow[]; listings: ListingRow[]; providers: ProviderRow[];
}

const RANGES = [[1, '今天'], [7, '7 天'], [30, '30 天'], [90, '90 天']] as const;
const SOURCE_LABEL: Record<string, string> = { web: '网站', wechat: '微信里打开', wechat_share: '微信分享进来', miniprogram: '小程序' };
type Tab = 'posts' | 'listings' | 'providers';

const Num = ({ v, strong }: { v: number; strong?: boolean }) => (
    <td className={cn("px-2 py-2 text-right tabular-nums", strong ? 'font-black' : 'text-muted-foreground', !v && 'opacity-40')}>{v}</td>
);

const AdminStats = () => {
    const [days, setDays] = useState<number>(7);
    const [tab, setTab] = useState<Tab>('posts');
    const [aiOnly, setAiOnly] = useState(false);
    const [s, setS] = useState<Stats | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        setLoading(true);
        supabase.rpc('admin_page_stats', { p_days: days }).then(({ data, error }) => {
            if (error) { console.error(error); toast.error('加载失败，请刷新重试'); }
            else setS(data as Stats);
            setLoading(false);
        });
    }, [days]);

    const posts = (s?.posts || []).filter(p => !aiOnly || p.is_ai);
    const maxDay = Math.max(1, ...(s?.by_day || []).map(d => d.views));
    const sourceTotal = Object.values(s?.by_source || {}).reduce((a, b) => a + b, 0);

    return (
        <div className="min-h-screen bg-background">
            <Header />
            <main className="container max-w-4xl px-4 py-6 space-y-5">
                <div>
                    <h1 className="text-2xl font-black">运营数据</h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        每篇笔记、每个服务、每个商户主页被多少人打开，多少人点了“聊一聊”“要个报价”。
                        同一个人一天里反复打开只算一次。从 2026-12-08 开始记录，之前的没有。
                    </p>
                </div>

                <div className="flex flex-wrap gap-2">
                    {RANGES.map(([d, label]) => (
                        <button
                            key={d} type="button" onClick={() => setDays(d)}
                            className={cn("px-3 py-1.5 rounded-full text-xs font-bold",
                                days === d ? 'bg-primary text-primary-foreground' : 'bg-muted/60 text-muted-foreground hover:bg-muted')}
                        >{label}</button>
                    ))}
                </div>

                {loading || !s ? (
                    <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
                ) : (
                    <>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            {[
                                ['打开次数', s.totals.views],
                                ['来访人数', s.totals.people],
                                ['点了聊一聊', s.totals.chats],
                                ['点了要报价/预定', s.totals.quotes],
                            ].map(([label, v]) => (
                                <div key={label} className="rounded-2xl border p-3">
                                    <p className="text-xs text-muted-foreground">{label}</p>
                                    <p className="text-2xl font-black tabular-nums">{v}</p>
                                </div>
                            ))}
                        </div>

                        {s.by_day.length > 1 && (
                            <div className="rounded-2xl border p-4">
                                <p className="text-sm font-bold mb-3">每天打开次数</p>
                                <div className="flex items-end gap-1 h-28">
                                    {s.by_day.map(d => (
                                        <div key={d.day} className="flex-1 flex flex-col items-center justify-end h-full" title={`${d.day}：打开 ${d.views}，${d.people} 人，联系 ${d.contacts}`}>
                                            <span className="text-[10px] text-muted-foreground tabular-nums">{d.views}</span>
                                            <div className="w-full max-w-8 rounded-t bg-primary/80" style={{ height: `${(d.views / maxDay) * 100}%`, minHeight: 2 }} />
                                            <span className="text-[10px] text-muted-foreground mt-1">{d.day.slice(5)}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {sourceTotal > 0 && (
                            <div className="rounded-2xl border p-4 space-y-2">
                                <p className="text-sm font-bold">从哪里来</p>
                                {Object.entries(s.by_source).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                                    <div key={k} className="flex items-center gap-2 text-sm">
                                        <span className="w-24 shrink-0">{SOURCE_LABEL[k] || k}</span>
                                        <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                                            <div className="h-full bg-primary/70" style={{ width: `${(v / sourceTotal) * 100}%` }} />
                                        </div>
                                        <span className="w-16 text-right tabular-nums text-muted-foreground">{v} · {Math.round((v / sourceTotal) * 100)}%</span>
                                    </div>
                                ))}
                            </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                            {([['posts', `笔记 ${s.posts.length}`], ['listings', `服务 ${s.listings.length}`], ['providers', `商户主页 ${s.providers.length}`]] as [Tab, string][]).map(([k, label]) => (
                                <button
                                    key={k} type="button" onClick={() => setTab(k)}
                                    className={cn("px-3 py-1.5 rounded-full text-sm font-bold",
                                        tab === k ? 'bg-foreground text-background' : 'bg-muted/60 text-muted-foreground hover:bg-muted')}
                                >{label}</button>
                            ))}
                            {tab === 'posts' && (
                                <label className="ml-auto flex items-center gap-1 text-sm">
                                    <input type="checkbox" checked={aiOnly} onChange={e => setAiOnly(e.target.checked)} />只看 AI 发的
                                </label>
                            )}
                        </div>

                        <div className="rounded-2xl border overflow-x-auto">
                            <table className="w-full text-sm">
                                {tab === 'posts' && (
                                    <>
                                        <thead className="bg-muted/40 text-xs text-muted-foreground">
                                            <tr><th className="px-3 py-2 text-left">笔记</th><th className="px-2 text-right">打开</th><th className="px-2 text-right">人数</th><th className="px-2 text-right">分享进来</th><th className="px-2 text-right" title="帖子上线以来的累计浏览，含重复">累计</th></tr>
                                        </thead>
                                        <tbody>
                                            {posts.map(p => (
                                                <tr key={p.id} className="border-t">
                                                    <td className="px-3 py-2">
                                                        <Link to={`/community/${p.id}`} className="font-medium hover:underline line-clamp-1">{p.title}</Link>
                                                        <span className="text-xs text-muted-foreground">{p.author || '—'}{p.is_ai && <span className="ml-1 rounded bg-violet-100 px-1 text-violet-700">AI</span>}</span>
                                                    </td>
                                                    <Num v={p.views} strong /><Num v={p.people} /><Num v={p.from_share} /><Num v={p.total_views} />
                                                </tr>
                                            ))}
                                        </tbody>
                                    </>
                                )}
                                {tab === 'listings' && (
                                    <>
                                        <thead className="bg-muted/40 text-xs text-muted-foreground">
                                            <tr><th className="px-3 py-2 text-left">服务</th><th className="px-2 text-right">打开</th><th className="px-2 text-right">人数</th><th className="px-2 text-right">聊一聊</th><th className="px-2 text-right">报价/预定</th></tr>
                                        </thead>
                                        <tbody>
                                            {s.listings.map(l => (
                                                <tr key={l.id} className="border-t">
                                                    <td className="px-3 py-2">
                                                        <Link to={`/service/${l.id}`} className="font-medium hover:underline line-clamp-1">{l.title}</Link>
                                                        <span className="text-xs text-muted-foreground">{l.provider || '—'}</span>
                                                    </td>
                                                    <Num v={l.views} strong /><Num v={l.people} /><Num v={l.chats} strong /><Num v={l.quotes} strong />
                                                </tr>
                                            ))}
                                        </tbody>
                                    </>
                                )}
                                {tab === 'providers' && (
                                    <>
                                        <thead className="bg-muted/40 text-xs text-muted-foreground">
                                            <tr><th className="px-3 py-2 text-left">商户主页</th><th className="px-2 text-right">打开</th><th className="px-2 text-right">人数</th><th className="px-2 text-right">聊一聊</th></tr>
                                        </thead>
                                        <tbody>
                                            {s.providers.map(p => (
                                                <tr key={p.id} className="border-t">
                                                    <td className="px-3 py-2"><Link to={`/provider/${p.id}`} className="font-medium hover:underline">{p.name}</Link></td>
                                                    <Num v={p.views} strong /><Num v={p.people} /><Num v={p.chats} strong />
                                                </tr>
                                            ))}
                                        </tbody>
                                    </>
                                )}
                            </table>
                            {((tab === 'posts' && posts.length === 0) || (tab === 'listings' && s.listings.length === 0) || (tab === 'providers' && s.providers.length === 0)) && (
                                <p className="text-center text-muted-foreground py-8 text-sm">这段时间还没有数据。</p>
                            )}
                        </div>
                    </>
                )}
            </main>
        </div>
    );
};

export default AdminStats;
