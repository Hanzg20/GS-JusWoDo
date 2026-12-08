import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/stores/authStore";
import { supabase } from "@/lib/supabase";
import { Check, Copy, KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";

// Admin: keys for outside AI tools that post 邻里圈 notes through the agent
// API (supabase/migrations/20261207_agent_post_api.sql, public/agent-api.md).
// A key is shown once, at creation; only its hash is stored. Admin pages
// stay in Chinese.

interface Client {
    id: string; name: string; key_hint: string; daily_limit: number; is_active: boolean;
    created_at: string; last_used_at: string | null; posts_total: number; posts_today: number;
    last_error: string | null; last_error_at: string | null;
}

// Production values on purpose: AI tools always call the live site. The anon
// key is public (it ships in every page); the agent key is the secret.
const API_BASE = 'https://fvjgmydkxklqclcyhuvl.supabase.co/rest/v1/rpc';
const ANON_KEY = 'sb_publishable_Bw8nRiGMo0oGJ52pvsNJSw_JAQJI6Ih';
const fmt = (s: string | null) => s ? new Date(s).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

function CopyButton({ text, label }: { text: string; label: string }) {
    const [done, setDone] = useState(false);
    return (
        <Button
            type="button" size="sm" variant="outline" className="rounded-full"
            onClick={async () => {
                try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }
                catch { toast.error('复制失败，请手动选中复制'); }
            }}
        >
            {done ? <Check className="w-3 h-3 mr-1" /> : <Copy className="w-3 h-3 mr-1" />}{label}
        </Button>
    );
}

const AdminAgentKeys = () => {
    const navigate = useNavigate();
    const { currentUser, isLoading: authLoading } = useAuthStore();
    const isAdmin = !!currentUser?.roles?.includes('SUPER_ADMIN');
    const [rows, setRows] = useState<Client[]>([]);
    const [loading, setLoading] = useState(true);
    const [name, setName] = useState('');
    const [limit, setLimit] = useState(3);
    const [busy, setBusy] = useState(false);
    const [newKey, setNewKey] = useState<{ name: string; key: string } | null>(null);

    useEffect(() => {
        if (authLoading) return;
        if (!currentUser || !isAdmin) navigate('/');
    }, [authLoading, currentUser, isAdmin, navigate]);

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('admin_list_agent_clients');
        if (error) { console.error(error); toast.error('加载失败，请刷新重试'); }
        else setRows(((data || []) as Client[]).map(r => ({ ...r, posts_total: Number(r.posts_total) })));
        setLoading(false);
    }, []);

    useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

    const create = async () => {
        if (!name.trim()) { toast.error('先给这个 AI 起个名字，例如 Muse'); return; }
        setBusy(true);
        const { data, error } = await supabase.rpc('admin_create_agent_client', { p_name: name.trim(), p_daily_limit: limit });
        setBusy(false);
        if (error) { console.error(error); toast.error('生成失败'); return; }
        setNewKey({ name: name.trim(), key: (data as { key: string }).key });
        setName('');
        load();
    };

    const update = async (c: Client, active: boolean, dailyLimit?: number) => {
        const { error } = await supabase.rpc('admin_set_agent_client', { p_id: c.id, p_active: active, p_daily_limit: dailyLimit ?? null });
        if (error) { console.error(error); toast.error('更新失败'); return; }
        toast.success(active ? '已更新' : '已停用，这把密钥立即失效');
        load();
    };

    const curl = `curl -X POST "${API_BASE}/agent_brief" \\\n  -H "apikey: ${ANON_KEY}" \\\n  -H "X-JWD-Agent-Key: 你的密钥" \\\n  -H "Content-Type: application/json" -d '{}'`;

    return (
        <div className="min-h-screen bg-background">
            <Header />
            <main className="container max-w-3xl px-4 py-6 space-y-6">
                <div>
                    <h1 className="text-2xl font-black">AI 发帖密钥</h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        给 Muse、Wix 这类 AI 工具一把密钥，它就能问“今天该发什么”，并直接以小百灵或 Judy 的身份在邻里圈发笔记。
                        发错了，在帖子页用管理员菜单隐藏即可；出问题就停用密钥，立即失效。
                    </p>
                </div>

                {newKey && (
                    <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 space-y-2" data-new-agent-key>
                        <p className="font-black text-amber-900">「{newKey.name}」的密钥（只显示这一次）</p>
                        <code className="block break-all rounded-xl bg-white p-3 text-sm">{newKey.key}</code>
                        <p className="text-xs text-amber-900">现在复制，粘贴到 AI 工具的设置里。关掉这个提示后就再也看不到了；丢了就停用它，重新生成一把。</p>
                        <div className="flex gap-2">
                            <CopyButton text={newKey.key} label="复制密钥" />
                            <Button type="button" size="sm" variant="ghost" onClick={() => setNewKey(null)}>我已保存，关闭</Button>
                        </div>
                    </div>
                )}

                <div className="rounded-2xl border p-4 space-y-3">
                    <p className="font-bold">生成新密钥</p>
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            className="flex-1 min-w-[10rem] rounded-xl border px-3 py-2 text-sm"
                            placeholder="AI 名称，例如 Muse" value={name} maxLength={40}
                            onChange={e => setName(e.target.value)}
                        />
                        <label className="text-sm flex items-center gap-1">
                            每天最多
                            <select className="rounded-xl border px-2 py-2" value={limit} onChange={e => setLimit(Number(e.target.value))}>
                                {[1, 2, 3, 5, 10].map(n => <option key={n} value={n}>{n}</option>)}
                            </select>
                            篇
                        </label>
                        <Button onClick={create} disabled={busy} className="rounded-full">
                            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <><KeyRound className="w-4 h-4 mr-1" />生成</>}
                        </Button>
                    </div>
                </div>

                {loading ? (
                    <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
                ) : rows.length === 0 ? (
                    <p className="text-center text-muted-foreground py-6">还没有密钥。</p>
                ) : (
                    <ul className="space-y-3">
                        {rows.map(c => (
                            <li key={c.id} className="rounded-2xl border p-4 space-y-2">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-black">{c.name}</span>
                                    <span className="text-xs text-muted-foreground">…{c.key_hint}</span>
                                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${c.is_active ? 'bg-green-100 text-green-800' : 'bg-muted text-muted-foreground'}`}>
                                        {c.is_active ? '使用中' : '已停用'}
                                    </span>
                                    <span className="ml-auto flex items-center gap-2 text-sm">
                                        每天
                                        <select
                                            className="rounded-lg border px-1 py-1" value={c.daily_limit} disabled={!c.is_active}
                                            onChange={e => update(c, true, Number(e.target.value))}
                                        >
                                            {[1, 2, 3, 5, 10].map(n => <option key={n} value={n}>{n}</option>)}
                                        </select>
                                        篇
                                        <Button size="sm" variant={c.is_active ? 'outline' : 'default'} className="rounded-full" onClick={() => update(c, !c.is_active)}>
                                            {c.is_active ? '停用' : '重新启用'}
                                        </Button>
                                    </span>
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    今天发了 {c.posts_today} 篇 · 累计 {c.posts_total} 篇 · 最近调用 {fmt(c.last_used_at)} · 生成于 {fmt(c.created_at)}
                                </p>
                                {c.last_error && (
                                    <p className="text-xs text-amber-700">最近一次被拒（{fmt(c.last_error_at)}）：{c.last_error}</p>
                                )}
                            </li>
                        ))}
                    </ul>
                )}

                <div className="rounded-2xl bg-muted/40 p-4 space-y-2 text-sm">
                    <p className="font-bold">怎么接</p>
                    <p>把下面三样交给 AI 工具：接口说明网址、公开的 apikey（不是秘密，网站本来就公开）、你的密钥（这个要保密）。AI 先调用 <code>agent_brief</code> 拿到今天的选题和规则，再调用 <code>agent_publish_post</code> 发帖。</p>
                    <p>接口说明（AI 可以直接读这个网址）：<a className="underline break-all" href="/agent-api.md" target="_blank" rel="noreferrer">https://justwedo.com/agent-api.md</a></p>
                    <pre className="overflow-x-auto rounded-xl bg-white p-3 text-xs">{curl}</pre>
                    <div className="flex gap-2"><CopyButton text={ANON_KEY} label="复制 apikey" /><CopyButton text={curl} label="复制示例" /></div>
                </div>
            </main>
        </div>
    );
};

export default AdminAgentKeys;
