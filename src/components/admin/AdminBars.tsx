import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Eye, EyeOff, Pencil, ShieldCheck } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/stores/authStore";
import { useConfigStore } from "@/stores/configStore";
import { ClaimStatus, ProviderProfile } from "@/types/domain";
import { trustMissingLabel } from "@/config/credentialTypes";
import {
    adminSetListingStatus, adminSetProviderStatus, adminUpdateProvider, isSuperAdmin,
} from "@/lib/adminActions";

// Thin amber strip that only SUPER_ADMIN sees (website only). Admin pages
// stay in Chinese: the operators are Chinese-speaking staff.

const strip = "mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900";
const btn = "inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 font-bold shadow-sm border border-amber-200 hover:bg-amber-100 disabled:opacity-50";

export function AdminListingBar({ listing, onChanged }: {
    listing: { id: string; status?: string; providerId?: string };
    onChanged: () => void;
}) {
    const { currentUser } = useAuthStore();
    const navigate = useNavigate();
    const [busy, setBusy] = useState(false);
    if (!isSuperAdmin(currentUser)) return null;
    const published = listing.status !== 'ARCHIVED';

    const toggle = async () => {
        setBusy(true);
        try {
            await adminSetListingStatus(listing.id, published ? 'ARCHIVED' : 'PUBLISHED');
            toast.success(published ? '已下架（可随时重新上架）' : '已重新上架');
            onChanged();
        } catch (e) {
            console.error(e);
            toast.error('操作失败');
        } finally { setBusy(false); }
    };

    return (
        <div className={strip} data-admin-bar="listing">
            <ShieldCheck className="w-4 h-4" aria-hidden />
            <span className="font-black">管理员</span>
            {!published && <span className="rounded-full bg-amber-200 px-2 py-0.5 font-bold">已下架，访客看不到</span>}
            <button type="button" className={btn} onClick={() => navigate(`/publish?id=${listing.id}`)}>
                <Pencil className="w-3 h-3" /> 编辑
            </button>
            <button type="button" className={btn} onClick={toggle} disabled={busy}>
                {published ? <><EyeOff className="w-3 h-3" /> 下架</> : <><Eye className="w-3 h-3" /> 重新上架</>}
            </button>
            {listing.providerId && (
                <Link to={`/provider/${listing.providerId}`} className="ml-auto font-bold underline">商家管理 →</Link>
            )}
        </div>
    );
}

const STATUS_LABEL: Record<ClaimStatus, string> = {
    OWNER: '店主经营',
    JWD_MANAGED: '渥帮代运营',
    UNCLAIMED: '未认领',
};

export function AdminProviderBar({ provider, onChanged }: { provider: ProviderProfile; onChanged: () => void }) {
    const { currentUser } = useAuthStore();
    const { refCodes } = useConfigStore();
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [form, setForm] = useState({
        business_name_zh: provider.businessNameZh || '',
        business_name_en: provider.businessNameEn || '',
        description_zh: provider.descriptionZh || '',
        description_en: provider.descriptionEn || '',
    });
    const [claim, setClaim] = useState<ClaimStatus>(provider.claimStatus || 'OWNER');
    const [official, setOfficial] = useState(!!provider.isOfficial);
    if (!isSuperAdmin(currentUser)) return null;

    const catName = (code: string) => refCodes.find(r => r.codeId === code)?.zhName;
    const missing = provider.trustStatus?.missing || [];

    const saveStatus = async (nextClaim: ClaimStatus, nextOfficial: boolean) => {
        setBusy(true);
        try {
            await adminSetProviderStatus(provider.id, nextClaim, nextOfficial);
            setClaim(nextClaim); setOfficial(nextOfficial);
            toast.success('已更新');
            onChanged();
        } catch (e) {
            console.error(e);
            toast.error('更新失败');
        } finally { setBusy(false); }
    };

    const saveProfile = async () => {
        if (!form.business_name_zh.trim() && !form.business_name_en.trim()) {
            toast.error('名称不能都为空');
            return;
        }
        setBusy(true);
        try {
            await adminUpdateProvider(provider.id, {
                business_name_zh: form.business_name_zh.trim(),
                business_name_en: form.business_name_en.trim(),
                description_zh: form.description_zh.trim(),
                description_en: form.description_en.trim(),
            });
            toast.success('商家资料已保存');
            setOpen(false);
            onChanged();
        } catch (e) {
            console.error(e);
            toast.error('保存失败');
        } finally { setBusy(false); }
    };

    const input = "w-full rounded-xl border border-border px-3 py-2 text-sm";

    return (
        <div className={strip} data-admin-bar="provider">
            <ShieldCheck className="w-4 h-4" aria-hidden />
            <span className="font-black">管理员</span>
            <label className="inline-flex items-center gap-1">
                状态
                <select
                    className="rounded-full border border-amber-200 bg-white px-2 py-1 font-bold"
                    value={claim} disabled={busy}
                    onChange={e => saveStatus(e.target.value as ClaimStatus, official)}
                >
                    {(Object.keys(STATUS_LABEL) as ClaimStatus[]).map(k => <option key={k} value={k}>{STATUS_LABEL[k]}</option>)}
                </select>
            </label>
            <label className="inline-flex items-center gap-1 font-bold">
                <input type="checkbox" checked={official} disabled={busy} onChange={e => saveStatus(claim, e.target.checked)} />
                渥帮自营
            </label>
            <button type="button" className={btn} onClick={() => setOpen(true)}>
                <Pencil className="w-3 h-3" /> 编辑资料
            </button>
            <Link to="/admin/credentials" className="font-bold underline">资质核实 →</Link>
            <span className="basis-full">
                {provider.trustStatus?.certified
                    ? '蓝色对号：已达成'
                    : `蓝色对号还差：${missing.map(m => trustMissingLabel(m, true, catName)).join('；') || '—'}`}
            </span>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader><DialogTitle>编辑商家资料（管理员）</DialogTitle></DialogHeader>
                    <div className="space-y-3">
                        <label className="block text-sm font-bold">中文名称
                            <input className={input} value={form.business_name_zh} onChange={e => setForm(f => ({ ...f, business_name_zh: e.target.value }))} />
                        </label>
                        <label className="block text-sm font-bold">英文名称
                            <input className={input} value={form.business_name_en} onChange={e => setForm(f => ({ ...f, business_name_en: e.target.value }))} />
                        </label>
                        <label className="block text-sm font-bold">中文介绍
                            <textarea className={input} rows={4} value={form.description_zh} onChange={e => setForm(f => ({ ...f, description_zh: e.target.value }))} />
                        </label>
                        <label className="block text-sm font-bold">英文介绍
                            <textarea className={input} rows={4} value={form.description_en} onChange={e => setForm(f => ({ ...f, description_en: e.target.value }))} />
                        </label>
                        <p className="text-xs text-muted-foreground">修改会记录在审计日志里。头像和服务内容请在各自的页面修改。</p>
                        <div className="flex justify-end gap-2">
                            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>取消</Button>
                            <Button onClick={saveProfile} disabled={busy}>保存</Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
