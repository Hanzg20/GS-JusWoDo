import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Header from "@/components/Header";
import { useAuthStore } from "@/stores/authStore";
import { useConfigStore } from "@/stores/configStore";
import { repositoryFactory } from "@/services/repositories/factory";
import { ProviderProfile } from "@/types/domain";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { getShownKind } from "@/lib/providerKind";
import { CREDENTIAL_TYPES, credentialLabel, trustMissingLabel } from "@/config/credentialTypes";
import { Loader2, ShieldAlert, ExternalLink } from "lucide-react";
import { toast } from "sonner";

// Admin tool for human credential reviews: one check at a time, recording what
// was checked, where, by whom, when, and when to check again. Writes go only
// through admin_save_credential (supabase/migrations/20261201_credential_reviews.sql).
// Never collect ID photos here, and a result never changes ranking.

interface CredentialRow {
    id: string;
    provider_id: string;
    type: string;
    license_number: string | null;
    jurisdiction: string | null;
    status: Status;
    registry: string | null;
    checked_what: string | null;
    source_url: string | null;
    reviewed_at: string | null;
    expires_at: string | null;
    internal_note: string | null;
    extra_data: { history?: unknown[] } | null;
}
type Status = 'PENDING' | 'VERIFIED' | 'REJECTED' | 'EXPIRED';

const STATUS: Record<Status, { label: string; className: string }> = {
    VERIFIED: { label: '已核实', className: 'bg-emerald-100 text-emerald-800' },
    PENDING: { label: '待核对', className: 'bg-amber-100 text-amber-800' },
    REJECTED: { label: '未通过', className: 'bg-red-100 text-red-800' },
    EXPIRED: { label: '已失效', className: 'bg-muted text-muted-foreground' },
};

const today = () => new Date().toISOString().slice(0, 10);
const inAYear = () => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return d.toISOString().slice(0, 10); };
const soon = () => { const d = new Date(); d.setDate(d.getDate() + 30); return d.toISOString().slice(0, 10); };

/** Shown publicly: verified and before its recheck date. */
const isCurrent = (c: CredentialRow) => c.status === 'VERIFIED' && (!c.expires_at || c.expires_at >= today());
const needsRecheck = (c: CredentialRow) => c.status === 'VERIFIED' && !!c.expires_at && c.expires_at <= soon();

const emptyForm = (type = 'REAL_ESTATE_AGENT') => ({
    id: null as string | null, type, license_number: '', jurisdiction: 'ONTARIO',
    registry: CREDENTIAL_TYPES[type]?.registry || '', checked_what: '', source_url: '',
    status: 'VERIFIED' as Status, expires_at: inAYear(), internal_note: '',
});

type Filter = 'all' | 'none' | 'recheck';

const AdminCredentials = () => {
    const navigate = useNavigate();
    const { currentUser, isLoading: authLoading } = useAuthStore();
    const { refCodes } = useConfigStore();
    const isAdmin = !!currentUser?.roles?.includes('SUPER_ADMIN');

    const [providers, setProviders] = useState<ProviderProfile[]>([]);
    const [rows, setRows] = useState<CredentialRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState<Filter>('all');
    const [activeId, setActiveId] = useState<string | null>(null);
    const [form, setForm] = useState(emptyForm());
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (authLoading) return;
        if (!currentUser || !isAdmin) navigate('/');
    }, [authLoading, currentUser, isAdmin, navigate]);

    const loadRows = async () => {
        const { data, error } = await supabase.rpc('admin_list_credentials');
        if (error) throw error;
        setRows((data || []) as CredentialRow[]);
    };

    useEffect(() => {
        if (!isAdmin) return;
        Promise.all([repositoryFactory.getProviderRepository().getAll().then(setProviders), loadRows()])
            .catch(e => { console.error(e); setLoadError(e.message || 'Failed to load'); })
            .finally(() => setLoading(false));
    }, [isAdmin]);

    const byProvider = useMemo(() => {
        const map = new Map<string, CredentialRow[]>();
        for (const r of rows) map.set(r.provider_id, [...(map.get(r.provider_id) || []), r]);
        return map;
    }, [rows]);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return providers.filter(p => {
            const name = `${p.businessNameZh || ''} ${p.businessNameEn || ''}`.toLowerCase();
            if (q && !name.includes(q)) return false;
            const list = byProvider.get(p.id) || [];
            if (filter === 'none') return !list.some(isCurrent);
            if (filter === 'recheck') return list.some(needsRecheck);
            return true;
        });
    }, [providers, byProvider, query, filter]);

    const active = providers.find(p => p.id === activeId);
    const activeRows = (activeId && byProvider.get(activeId)) || [];

    const pick = (id: string) => { setActiveId(id); setForm(emptyForm()); };
    const edit = (r: CredentialRow) => setForm({
        id: r.id, type: r.type, license_number: r.license_number || '', jurisdiction: r.jurisdiction || 'ONTARIO',
        registry: r.registry || '', checked_what: r.checked_what || '', source_url: r.source_url || '',
        status: r.status === 'VERIFIED' && !isCurrent(r) ? 'VERIFIED' : r.status,
        expires_at: r.expires_at && r.expires_at > today() ? r.expires_at : inAYear(), internal_note: r.internal_note || '',
    });
    const set = <K extends keyof ReturnType<typeof emptyForm>>(k: K, v: ReturnType<typeof emptyForm>[K]) => setForm(f => ({ ...f, [k]: v }));

    const save = async () => {
        if (!activeId) return;
        setSaving(true);
        const { error } = await supabase.rpc('admin_save_credential', {
            p_id: form.id, p_provider_id: activeId, p_type: form.type, p_license_number: form.license_number,
            p_jurisdiction: form.jurisdiction, p_registry: form.registry, p_checked_what: form.checked_what,
            p_source_url: form.source_url, p_status: form.status, p_expires_at: form.expires_at || null,
            p_internal_note: form.internal_note,
        });
        setSaving(false);
        if (error) { toast.error(error.message); return; }
        toast.success('已保存');
        setForm(emptyForm());
        loadRows().catch(e => toast.error(e.message));
        // The blue check depends on these credentials.
        repositoryFactory.getProviderRepository().getAll().then(setProviders).catch(console.error);
    };

    if (authLoading || !currentUser || !isAdmin) return null;

    const name = (p: ProviderProfile) => p.businessNameZh || p.businessNameEn || p.id.slice(0, 8);
    const input = "w-full px-3 py-1.5 rounded-lg bg-muted/50 border border-transparent focus:border-primary outline-none text-xs";

    return (
        <div className="min-h-screen bg-background flex flex-col">
            <Header />
            <div className="flex-1 container max-w-6xl py-4 flex flex-col md:flex-row gap-4 md:h-[calc(100vh-80px)] md:overflow-hidden">
                <div className="md:w-72 flex-shrink-0 flex flex-col border rounded-2xl overflow-hidden max-h-[45vh] md:max-h-none">
                    <div className="p-3 border-b space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            Admin — 资质审核
                        </div>
                        <input type="text" placeholder="搜索名称..." value={query} onChange={e => setQuery(e.target.value)} className={input} />
                        <div className="flex gap-1">
                            {([['all', '全部'], ['none', '没有有效核实'], ['recheck', '30天内复核']] as [Filter, string][]).map(([k, label]) => (
                                <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k}
                                    className={cn("px-2 py-1 rounded-full text-[10px] font-semibold border", filter === k ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground")}>
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="flex-1 overflow-y-auto">
                        {loading ? (
                            <div className="p-6 text-center text-xs text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin mx-auto mb-2" />Loading...</div>
                        ) : loadError ? (
                            <div className="p-6 text-center text-xs text-red-700">{loadError}</div>
                        ) : visible.length === 0 ? (
                            <div className="p-6 text-center text-xs text-muted-foreground">没有符合条件的服务者</div>
                        ) : visible.map(p => {
                            const list = byProvider.get(p.id) || [];
                            const current = list.filter(isCurrent).length;
                            return (
                                <button key={p.id} onClick={() => pick(p.id)} data-provider-row={p.id}
                                    className={cn("w-full px-3 py-2.5 text-left border-b hover:bg-muted/30 transition-colors", activeId === p.id && "bg-primary/5")}>
                                    <p className="text-xs font-semibold truncate">{name(p)}</p>
                                    <p className="text-[10px] text-muted-foreground mt-0.5">
                                        {getShownKind(p, true)?.zh || '未设身份'}
                                        {' · '}{current ? `有效核实 ${current} 项` : '没有有效核实'}
                                        {list.some(needsRecheck) && <span className="text-amber-700"> · 快到复核日期</span>}
                                    </p>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="flex-1 flex flex-col border rounded-2xl overflow-hidden">
                    {!active ? (
                        <div className="flex-1 flex items-center justify-center p-8 text-xs text-muted-foreground text-center">
                            选择一位服务者。每次只核对一项资质，并写清楚在哪里核对、核对了什么。不要收集或上传证件照片。
                        </div>
                    ) : (
                        <div className="flex-1 overflow-y-auto p-4 space-y-4">
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="text-sm font-bold">{name(active)}</h2>
                                <Link to={`/provider/${active.id}`} target="_blank" className="text-xs text-primary inline-flex items-center gap-1">
                                    查看主页 <ExternalLink className="w-3 h-3" />
                                </Link>
                            </div>
                            <p className={cn("rounded-xl px-3 py-2 text-xs", active.trustStatus?.certified ? "bg-sky-50 text-sky-800" : "bg-muted/40 text-muted-foreground")} data-trust-status>
                                {active.trustStatus?.certified
                                    ? '蓝色对号：已达成'
                                    : `蓝色对号还差：${(active.trustStatus?.missing || []).map(m => trustMissingLabel(m, true, code => refCodes.find(r => r.codeId === code)?.zhName)).join('；') || '—'}`}
                            </p>

                            <div className="space-y-2">
                                {activeRows.length === 0 && <p className="text-xs text-muted-foreground">还没有任何核对记录。</p>}
                                {activeRows.map(r => (
                                    <div key={r.id} className="border rounded-xl p-3 text-xs space-y-1" data-credential-row>
                                        <div className="flex items-center justify-between gap-2">
                                            <p className="font-semibold">
                                                {credentialLabel(r.type, true)}{r.license_number ? ` · ${r.license_number}` : ''}
                                                <span className={cn("ml-2 px-1.5 py-0.5 rounded text-[10px]", STATUS[r.status]?.className)}>
                                                    {r.status === 'VERIFIED' && !isCurrent(r) ? '已过复核日期' : STATUS[r.status]?.label || r.status}
                                                </span>
                                            </p>
                                            <button onClick={() => edit(r)} className="text-primary font-semibold shrink-0">重新核对</button>
                                        </div>
                                        {r.checked_what && <p className="text-muted-foreground">{r.checked_what}</p>}
                                        <p className="text-[10px] text-muted-foreground">
                                            {[r.registry, r.reviewed_at && `核对于 ${r.reviewed_at.slice(0, 10)}`, r.expires_at && `复核日期 ${r.expires_at}`,
                                              r.extra_data?.history?.length ? `以前的记录 ${r.extra_data.history.length} 条` : ''].filter(Boolean).join(' · ')}
                                        </p>
                                        {r.source_url && <a href={r.source_url} target="_blank" rel="noreferrer noopener" className="text-[10px] text-primary break-all">{r.source_url}</a>}
                                        {r.internal_note && <p className="text-[10px] text-amber-800">内部备注：{r.internal_note}</p>}
                                    </div>
                                ))}
                            </div>

                            <div className="border rounded-xl p-3 space-y-2" data-credential-form>
                                <p className="text-xs font-bold">{form.id ? '记录新的核对结果' : '新增一项核对'}</p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <label className="text-[10px] text-muted-foreground space-y-1">资质类型
                                        <select className={input} value={form.type}
                                            onChange={e => setForm(f => ({ ...f, type: e.target.value, registry: f.registry && f.registry !== CREDENTIAL_TYPES[f.type]?.registry ? f.registry : CREDENTIAL_TYPES[e.target.value]?.registry || '' }))}>
                                            {Object.entries(CREDENTIAL_TYPES).map(([k, v]) => <option key={k} value={k}>{v.zh}</option>)}
                                        </select>
                                    </label>
                                    <label className="text-[10px] text-muted-foreground space-y-1">执照或注册编号（名录上公开的）
                                        <input className={input} value={form.license_number} onChange={e => set('license_number', e.target.value)} />
                                    </label>
                                    <label className="text-[10px] text-muted-foreground space-y-1">核对来源（名录名称）
                                        <input className={input} value={form.registry} onChange={e => set('registry', e.target.value)} placeholder="例：RECO" />
                                    </label>
                                    <label className="text-[10px] text-muted-foreground space-y-1">来源链接（https://，只有管理员能看到）
                                        <input className={input} value={form.source_url} onChange={e => set('source_url', e.target.value)} />
                                    </label>
                                </div>
                                <label className="block text-[10px] text-muted-foreground space-y-1">核对了什么（会公开显示）
                                    <textarea className={cn(input, "min-h-[56px]")} value={form.checked_what} onChange={e => set('checked_what', e.target.value)}
                                        placeholder="例：姓名和注册编号与 RECO 公开名录一致，状态为 Registered。" />
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    <label className="text-[10px] text-muted-foreground space-y-1">结果
                                        <select className={input} value={form.status} onChange={e => set('status', e.target.value as Status)}>
                                            {(Object.keys(STATUS) as Status[]).map(s => <option key={s} value={s}>{STATUS[s].label}</option>)}
                                        </select>
                                    </label>
                                    <label className="text-[10px] text-muted-foreground space-y-1">复核日期（执照到期日，或最多一年后）
                                        <input type="date" className={input} value={form.expires_at} min={today()} onChange={e => set('expires_at', e.target.value)} />
                                    </label>
                                    <label className="text-[10px] text-muted-foreground space-y-1">地区
                                        <input className={input} value={form.jurisdiction} onChange={e => set('jurisdiction', e.target.value)} />
                                    </label>
                                </div>
                                <label className="block text-[10px] text-muted-foreground space-y-1">内部备注（不公开）
                                    <input className={input} value={form.internal_note} onChange={e => set('internal_note', e.target.value)} />
                                </label>
                                <div className="flex items-center gap-2 pt-1">
                                    <button onClick={save} disabled={saving}
                                        className="px-4 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold disabled:opacity-50">
                                        {saving ? '保存中...' : '保存'}
                                    </button>
                                    {form.id && <button onClick={() => setForm(emptyForm())} className="text-xs text-muted-foreground">取消</button>}
                                    <span className="text-[10px] text-muted-foreground">“已核实”会在网站的服务者主页上显示；小程序暂时不显示。</span>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default AdminCredentials;
