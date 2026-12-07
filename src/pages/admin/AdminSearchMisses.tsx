import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Header from "@/components/Header";
import { useAuthStore } from "@/stores/authStore";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

// Admin: keywords neighbours searched for that found nothing (logged by
// CategoryListing via log_search_miss). The top of this list is which kind
// of merchant to recruit next. Admin pages stay in Chinese.

interface Miss { query: string; times: number; last_at: string }
const RANGES = [7, 30, 90] as const;

const AdminSearchMisses = () => {
    const navigate = useNavigate();
    const { currentUser, isLoading: authLoading } = useAuthStore();
    const isAdmin = !!currentUser?.roles?.includes('SUPER_ADMIN');
    const [days, setDays] = useState<number>(30);
    const [rows, setRows] = useState<Miss[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (authLoading) return;
        if (!currentUser || !isAdmin) navigate('/');
    }, [authLoading, currentUser, isAdmin, navigate]);

    useEffect(() => {
        if (!isAdmin) return;
        setLoading(true);
        supabase.rpc('admin_search_misses', { p_days: days })
            .then(({ data, error }) => {
                if (error) { console.error(error); toast.error('加载失败，请刷新重试'); return; }
                setRows(((data || []) as Miss[]).map(r => ({ ...r, times: Number(r.times) })));
            })
            .then(() => setLoading(false));
    }, [isAdmin, days]);

    const total = rows.reduce((n, r) => n + r.times, 0);

    return (
        <div className="min-h-screen bg-background">
            <Header />
            <main className="container max-w-3xl px-4 py-6 space-y-5">
                <div>
                    <h1 className="text-2xl font-black">搜不到的关键词</h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        邻居搜过、但渥帮上一个结果都没有的词。排在前面的，就是最该先找的商户类型。只记关键词，不记是谁搜的。
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {RANGES.map(d => (
                        <button
                            key={d} type="button" onClick={() => setDays(d)}
                            className={cn("px-3 py-1.5 rounded-full text-xs font-bold",
                                days === d ? 'bg-primary text-primary-foreground' : 'bg-muted/60 text-muted-foreground hover:bg-muted')}
                        >
                            最近 {d} 天
                        </button>
                    ))}
                    {!loading && <span className="text-xs text-muted-foreground ml-auto">{rows.length} 个词 · 共 {total} 次</span>}
                </div>

                {loading ? (
                    <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
                ) : rows.length === 0 ? (
                    <p className="text-center text-muted-foreground py-16">这段时间还没有搜不到的词。</p>
                ) : (
                    <ol className="divide-y rounded-2xl border bg-card">
                        {rows.map((r, i) => (
                            <li key={r.query} className="flex items-center gap-3 px-4 py-3">
                                <span className="w-6 text-right text-xs text-muted-foreground">{i + 1}</span>
                                <Link to={`/search?q=${encodeURIComponent(r.query)}`} className="flex-1 font-bold hover:underline break-all">
                                    {r.query}
                                </Link>
                                <span className="text-sm font-black text-primary">{r.times} 次</span>
                                <span className="hidden sm:inline text-xs text-muted-foreground w-24 text-right">
                                    {new Date(r.last_at).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}
                                </span>
                            </li>
                        ))}
                    </ol>
                )}
            </main>
        </div>
    );
};

export default AdminSearchMisses;
