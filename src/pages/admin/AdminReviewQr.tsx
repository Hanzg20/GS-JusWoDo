import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/stores/authStore";
import { repositoryFactory } from "@/services/repositories/factory";
import { getTranslation } from "@/stores/listingStore";
import { getShareUrl } from "@/utils/url";
import { ListingMaster, ProviderProfile } from "@/types/domain";
import { ReviewQrDialog } from "@/components/reviews/ReviewQrDialog";
import { ReviewPosterCard } from "@/components/reviews/ReviewPosterCard";
import { cn } from "@/lib/utils";
import { Loader2, Printer, QrCode, X } from "lucide-react";
import { toast } from "sonner";

// Admin: review QR codes for merchants whose accounts we still run (the
// dinner merchants), or for any listing. The same QR dialog and poster a
// provider gets in 我的发布; codes come from get_review_invite_code(), which
// admins may call for any listing. Reviews through these codes are labelled
// "商户邀请".

type Scope = 'managed' | 'all';
interface Row { listing: ListingMaster; provider?: ProviderProfile; title: string; business: string }
interface Poster { id: string; title: string; business: string; url: string }

const PRINT_CSS = `
@media print {
  @page { size: auto; margin: 12mm; }
  body * { visibility: hidden !important; }
  .review-print-sheet, .review-print-sheet * { visibility: visible !important; }
  .review-print-sheet { position: absolute !important; inset: 0 auto auto 0 !important; width: 100% !important; height: auto !important; overflow: visible !important; background: #fff !important; }
  .review-print-sheet .no-print { display: none !important; }
  .review-print-sheet > div:last-child { display: block !important; padding: 0 !important; }
  .review-print-page { break-after: page; page-break-after: always; display: flex !important; justify-content: center; width: 100%; padding-top: 8mm; box-shadow: none !important; }
  .review-print-sheet * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}`;

const AdminReviewQr = () => {
    const navigate = useNavigate();
    const { currentUser, isLoading: authLoading } = useAuthStore();
    const isAdmin = !!currentUser?.roles?.includes('SUPER_ADMIN');

    const [rows, setRows] = useState<Row[]>([]);
    const [loading, setLoading] = useState(true);
    const [scope, setScope] = useState<Scope>('managed');
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [dialog, setDialog] = useState<Row | null>(null);
    const [zh, setZh] = useState(true);
    const [posters, setPosters] = useState<Poster[] | null>(null);
    const [preparing, setPreparing] = useState(false);

    useEffect(() => {
        if (authLoading) return;
        if (!currentUser || !isAdmin) navigate('/');
    }, [authLoading, currentUser, isAdmin, navigate]);

    useEffect(() => {
        if (!isAdmin) return;
        Promise.all([repositoryFactory.getListingRepository().getAll(), repositoryFactory.getProviderRepository().getAll()])
            .then(([listings, providers]) => {
                const byId = new Map(providers.map(p => [p.id, p]));
                setRows(listings.filter(l => l.status === 'PUBLISHED').map(l => {
                    const provider = byId.get(l.providerId);
                    return {
                        listing: l, provider,
                        title: getTranslation(l, 'title', 'Zh'),
                        business: provider?.businessNameZh || provider?.businessNameEn || '',
                    };
                }));
            })
            .catch(e => { console.error(e); toast.error('加载失败，请刷新重试'); })
            .finally(() => setLoading(false));
    }, [isAdmin]);

    // "Managed" = imported merchants whose accounts haven't been handed over yet.
    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return rows.filter(r => (scope === 'all' || r.listing.attributes?.hideInMiniProgram === true)
            && (!q || `${r.title} ${r.business}`.toLowerCase().includes(q)));
    }, [rows, scope, query]);

    const toggle = (id: string) => setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    const allSelected = visible.length > 0 && visible.every(r => selected.has(r.listing.id));
    const toggleAll = () => setSelected(s => {
        const n = new Set(s);
        if (allSelected) visible.forEach(r => n.delete(r.listing.id)); else visible.forEach(r => n.add(r.listing.id));
        return n;
    });

    const preparePrint = async () => {
        const chosen = rows.filter(r => selected.has(r.listing.id));
        if (!chosen.length) return;
        setPreparing(true);
        try {
            const repo = repositoryFactory.getReviewRepository();
            const out: Poster[] = [];
            for (const r of chosen) {
                const code = await repo.getInviteCode(r.listing.id);
                out.push({
                    id: r.listing.id,
                    title: zh ? r.title : getTranslation(r.listing, 'title', 'En'),
                    business: zh ? r.business : (r.provider?.businessNameEn || r.business),
                    url: getShareUrl(`/leave-review/${r.listing.id}?k=${code}`),
                });
            }
            setPosters(out);
        } catch (e) {
            console.error(e);
            toast.error('二维码生成失败，请重试');
        } finally {
            setPreparing(false);
        }
    };

    if (!isAdmin) return null;

    return (
        <div className="min-h-screen bg-background">
            <style>{PRINT_CSS}</style>
            <Header />
            <main className="container max-w-4xl px-4 py-6 space-y-5">
                <div>
                    <h1 className="text-2xl font-black">点评二维码</h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        给商户打印“来渥帮点评”立牌。扫码的客人不用先在渥帮聊过就能写点评，这些点评会标注“商户邀请”。
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {([['managed', '我们代管的商户'], ['all', '全部服务']] as const).map(([k, label]) => (
                        <button key={k} onClick={() => setScope(k)}
                            className={cn('rounded-full px-4 py-1.5 text-sm font-semibold border',
                                scope === k ? 'bg-primary text-primary-foreground border-primary' : 'bg-background text-muted-foreground')}>
                            {label}
                        </button>
                    ))}
                    <input value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索商户或服务"
                        className="flex-1 min-w-[160px] rounded-full border px-4 py-1.5 text-sm bg-background" />
                </div>

                <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-muted/30 p-3">
                    <label className="flex items-center gap-2 text-sm font-semibold">
                        <input type="checkbox" checked={allSelected} onChange={toggleAll} className="w-4 h-4" />
                        全选（{visible.length}）
                    </label>
                    <span className="text-sm text-muted-foreground">已选 {selected.size} 个</span>
                    <div className="ml-auto flex items-center gap-2">
                        <div className="flex rounded-full border overflow-hidden text-sm">
                            {([[true, '中文立牌'], [false, 'English']] as const).map(([v, label]) => (
                                <button key={label} onClick={() => setZh(v)}
                                    className={cn('px-3 py-1.5', zh === v ? 'bg-foreground text-background' : 'bg-background')}>{label}</button>
                            ))}
                        </div>
                        <Button onClick={preparePrint} disabled={!selected.size || preparing} className="rounded-full">
                            {preparing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Printer className="w-4 h-4 mr-2" />}
                            打印立牌
                        </Button>
                    </div>
                </div>

                {loading ? (
                    <div className="py-16 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-muted-foreground" /></div>
                ) : visible.length === 0 ? (
                    <p className="py-16 text-center text-sm text-muted-foreground">没有找到服务</p>
                ) : (
                    <ul className="divide-y rounded-2xl border" data-review-qr-list>
                        {visible.map(r => (
                            <li key={r.listing.id} className="flex items-center gap-3 p-3">
                                <input type="checkbox" checked={selected.has(r.listing.id)} onChange={() => toggle(r.listing.id)}
                                    className="w-4 h-4 shrink-0" aria-label={r.title} />
                                <div className="min-w-0 flex-1">
                                    <p className="font-semibold truncate">{r.business || '—'}</p>
                                    <p className="text-sm text-muted-foreground truncate">{r.title}</p>
                                </div>
                                <Button variant="outline" size="sm" className="rounded-full shrink-0" onClick={() => setDialog(r)}>
                                    <QrCode className="w-4 h-4 mr-1.5" />二维码
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
            </main>

            {dialog && (
                <ReviewQrDialog
                    listingId={dialog.listing.id}
                    listingTitle={dialog.title}
                    businessName={dialog.business}
                    open={!!dialog}
                    onOpenChange={o => { if (!o) setDialog(null); }}
                />
            )}

            {posters && (
                <div className="review-print-sheet fixed inset-0 z-[100] overflow-auto bg-muted/60" data-review-print-sheet>
                    <div className="no-print sticky top-0 z-10 flex items-center gap-3 border-b bg-background px-4 py-3">
                        <p className="text-sm font-semibold flex-1">共 {posters.length} 张立牌，每张一页</p>
                        <Button onClick={() => window.print()} className="rounded-full"><Printer className="w-4 h-4 mr-2" />打印 / 存成 PDF</Button>
                        <Button variant="outline" onClick={() => setPosters(null)} className="rounded-full"><X className="w-4 h-4 mr-1" />关闭</Button>
                    </div>
                    <div className="flex flex-col items-center gap-6 py-6">
                        {posters.map(p => (
                            <div key={p.id} className="review-print-page shadow-lg">
                                <ReviewPosterCard listingTitle={p.title} businessName={p.business} reviewUrl={p.url} isZh={zh} id={`poster-${p.id}`} />
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdminReviewQr;
