import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ImagePlus, Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { DIRECTORY_CATEGORIES, DIRECTORY_IMAGE_BUCKET, DirectoryContact, getDirectoryImageUrls } from "@/lib/directory";
import { useAuthStore } from "@/stores/authStore";

type ConsentStatus = 'PENDING' | 'GRANTED' | 'DECLINED';
type CredentialStatus = 'PENDING' | 'VERIFIED' | 'NOT_REQUIRED' | 'FAILED';

interface Candidate {
    source_key: string;
    slide: number;
    name_zh: string;
    name_en: string | null;
    services: string | null;
    directory_category: string | null;
    public_contact_person: string | null;
    credential_to_verify: string | null;
    credential_note: string | null;
    review_notes: string | null;
    import_action: 'NEW' | 'MERGE_EXISTING';
    consent_status: ConsentStatus;
    credential_status: CredentialStatus;
    approved_public_contact: DirectoryContact | null;
    images: string[];
}

interface EntryState {
    id: string;
    source_key: string;
    name_zh: string;
    contact: DirectoryContact;
    status: 'PUBLISHED' | 'HIDDEN';
    claimed_provider_id: string | null;
}

interface Claim {
    id: string;
    entry_id: string;
    user_id: string;
    contact: string;
    message: string | null;
    created_at: string;
}

const CANDIDATE_COLUMNS =
    'source_key, slide, name_zh, name_en, services, directory_category, public_contact_person, credential_to_verify, credential_note, review_notes, import_action, consent_status, credential_status, approved_public_contact, images';

const contactText = (contact: DirectoryContact | null) =>
    contact
        ? [contact.phones, contact.emails, contact.websites, contact.wechat_ids, contact.addresses]
            .flatMap(values => values || []).join(' · ')
        : '';

const selectClass = "h-9 rounded-lg border border-border bg-background px-2 text-sm";

// Review queue for 商家名录. The consent/credential/claim rules are enforced
// in the database (20261130_merchant_directory.sql); the checks here only
// keep the buttons honest.
const AdminDirectory = () => {
    const navigate = useNavigate();
    const { currentUser, isLoading: authLoading } = useAuthStore();
    const isAdmin = !!currentUser?.roles?.includes('SUPER_ADMIN');

    const [candidates, setCandidates] = useState<Candidate[]>([]);
    const [entries, setEntries] = useState<EntryState[]>([]);
    const [claims, setClaims] = useState<Claim[]>([]);
    const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
    const fileInput = useRef<HTMLInputElement>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [busyKey, setBusyKey] = useState<string | null>(null);

    useEffect(() => {
        if (!authLoading && !isAdmin) navigate('/');
    }, [authLoading, isAdmin, navigate]);

    const load = useCallback(async () => {
        const [candidateRes, entryRes, claimRes] = await Promise.all([
            supabase.from('merchant_import_candidates').select(CANDIDATE_COLUMNS).order('slide').order('source_key'),
            supabase.from('directory_entries').select('id, source_key, name_zh, contact, status, claimed_provider_id'),
            supabase.from('directory_claims').select('id, entry_id, user_id, contact, message, created_at')
                .eq('status', 'PENDING').order('created_at'),
        ]);
        const error = candidateRes.error || entryRes.error || claimRes.error;
        if (error) {
            console.error('Failed to load directory admin data:', error);
            toast.error(`加载失败：${error.message}`);
        }
        const loaded = (candidateRes.data as Candidate[] | null) || [];
        setCandidates(loaded);
        setEntries((entryRes.data as EntryState[] | null) || []);
        setClaims((claimRes.data as Claim[] | null) || []);
        setIsLoading(false);
        setImageUrls(await getDirectoryImageUrls(loaded.flatMap(c => c.images || [])));
    }, []);

    useEffect(() => {
        if (isAdmin) load();
    }, [isAdmin, load]);

    const run = async (
        key: string,
        action: () => PromiseLike<{ error: { message: string } | null }>,
        success: string
    ) => {
        setBusyKey(key);
        const { error } = await action();
        if (error) toast.error(`操作失败：${error.message}`);
        else toast.success(success);
        await load();
        setBusyKey(null);
    };

    const updateCandidate = (key: string, changes: Partial<Candidate>) =>
        run(key, async () => {
            const { data, error } = await supabase.from('merchant_import_candidates')
                .update(changes).eq('source_key', key).select('source_key');
            // RLS turns a forbidden update into "0 rows, no error".
            return { error: error || (data?.length ? null : { message: '没有更新任何记录' }) };
        }, '已保存');

    // Files are matched by name (e.g. dinner2026-s03-1.jpg), so all of them can
    // be selected at once. Anything the import doesn't list is skipped, and
    // re-uploading the same name replaces the photo.
    const uploadImages = async (files: File[]) => {
        const expected = new Set(candidates.flatMap(c => c.images || []));
        const matched = files.filter(f => expected.has(f.name));
        if (matched.length === 0) {
            toast.error('没有匹配的图片，请选择“图片”文件夹里的文件，不要改文件名');
            return;
        }
        setBusyKey('images');
        const failed: string[] = [];
        for (const file of matched) {
            const { error } = await supabase.storage.from(DIRECTORY_IMAGE_BUCKET)
                .upload(file.name, file, { upsert: true, contentType: file.type });
            if (error) {
                console.error('Failed to upload', file.name, error);
                failed.push(file.name);
            }
        }
        const skipped = files.length - matched.length;
        const summary = `上传成功 ${matched.length - failed.length} 张${skipped ? `，跳过 ${skipped} 张` : ''}`;
        if (failed.length) toast.error(`${summary}，失败 ${failed.length} 张：${failed.slice(0, 3).join('、')}`);
        else toast.success(summary);
        await load();
        setBusyKey(null);
    };

    if (authLoading || !isAdmin) return null;

    const totalImages = candidates.flatMap(c => c.images || []).length;
    const uploadedImages = Object.keys(imageUrls).length;

    const publishedCount = entries.filter(e => e.status === 'PUBLISHED').length;

    return (
        <div className="min-h-screen bg-background flex flex-col">
            <Header />
            <main className="flex-1 container max-w-4xl py-6 px-4">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700 mb-2">
                    <ShieldAlert className="w-3.5 h-3.5" />仅管理员可见，含未公开资料，请勿截图外传
                </div>
                <h1 className="text-xl font-black mb-6">商家名录管理</h1>

                {isLoading ? (
                    <Loader2 className="w-6 h-6 animate-spin mx-auto my-12 text-muted-foreground" />
                ) : (
                    <>
                        <h2 className="font-bold mb-1">认领申请（{claims.length}）</h2>
                        <p className="text-xs text-muted-foreground mb-3">
                            批准前，请用名录上的公开电话或邮箱联系商家确认。不要只相信申请人填写的联系方式。
                        </p>
                        {claims.length === 0 && <p className="text-sm text-muted-foreground mb-4">暂无待处理申请</p>}
                        <div className="space-y-3 mb-8">
                            {claims.map(claim => {
                                const entry = entries.find(e => e.id === claim.entry_id);
                                return (
                                    <div key={claim.id} className="rounded-2xl border border-border bg-card p-4 text-sm space-y-1 break-words">
                                        <p className="font-bold">{entry?.name_zh || '未知商家'}</p>
                                        <p>名录联系方式（用这个核实）：{contactText(entry?.contact || null)}</p>
                                        <p>申请人填写：{claim.contact}</p>
                                        {claim.message && <p>说明：{claim.message}</p>}
                                        <p className="text-xs text-muted-foreground">
                                            账号 {claim.user_id} · {new Date(claim.created_at).toLocaleString()}
                                        </p>
                                        <div className="flex gap-2 pt-2">
                                            <Button
                                                size="sm"
                                                disabled={busyKey !== null}
                                                onClick={() => run(claim.id, () => supabase.rpc('review_directory_claim', { p_claim_id: claim.id, p_approve: true }), '已批准认领')}
                                            >
                                                已核实，批准
                                            </Button>
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                disabled={busyKey !== null}
                                                onClick={() => run(claim.id, () => supabase.rpc('review_directory_claim', { p_claim_id: claim.id, p_approve: false }), '已拒绝')}
                                            >
                                                拒绝
                                            </Button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4 mb-8">
                            <div className="flex-1 min-w-[200px]">
                                <h2 className="font-bold">图片（已上传 {uploadedImages} / {totalImages}）</h2>
                                <p className="text-xs text-muted-foreground">
                                    打开“图片”文件夹，全选后一次上传，会自动对应到商家。商家发布后图片才公开。
                                </p>
                            </div>
                            <input
                                ref={fileInput}
                                type="file"
                                multiple
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                aria-label="选择商家图片"
                                onChange={e => {
                                    const files = Array.from(e.target.files || []);
                                    e.target.value = '';
                                    if (files.length) uploadImages(files);
                                }}
                            />
                            <Button size="sm" disabled={busyKey !== null} onClick={() => fileInput.current?.click()}>
                                {busyKey === 'images'
                                    ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    : <ImagePlus className="w-4 h-4 mr-2" />}
                                批量上传图片
                            </Button>
                        </div>

                        <h2 className="font-bold mb-3">商家资料（{candidates.length} 条，已发布 {publishedCount} 条）</h2>
                        <div className="space-y-3">
                            {candidates.map(c => {
                                const entry = entries.find(e => e.source_key === c.source_key);
                                const isPublished = entry?.status === 'PUBLISHED';
                                const publicContact = contactText(c.approved_public_contact);
                                const isCleared = c.consent_status === 'GRANTED'
                                    && (c.credential_status === 'VERIFIED' || c.credential_status === 'NOT_REQUIRED')
                                    && !!publicContact;
                                const isBusy = busyKey !== null;
                                const category = DIRECTORY_CATEGORIES.find(x => x.id === c.directory_category);

                                return (
                                    <div key={c.source_key} className="rounded-2xl border border-border bg-card p-4 text-sm space-y-2 break-words">
                                        <div className="flex items-start justify-between gap-3">
                                            <div>
                                                <p className="font-bold">{c.name_zh}</p>
                                                <p className="text-xs text-muted-foreground">
                                                    PPT 第 {c.slide} 页 · {category?.zh || '未分类'}
                                                    {c.name_en && c.name_en !== c.name_zh ? ` · ${c.name_en}` : ''}
                                                </p>
                                            </div>
                                            <span className="shrink-0 text-xs font-bold">
                                                {c.import_action === 'MERGE_EXISTING' ? '平台已有' : isPublished ? '已发布' : '未发布'}
                                                {entry?.claimed_provider_id ? ' · 已认领' : ''}
                                            </span>
                                        </div>
                                        {(c.images || []).some(image => imageUrls[image]) && (
                                            <div className="flex gap-2 overflow-x-auto">
                                                {c.images.filter(image => imageUrls[image]).map(image => (
                                                    <img
                                                        key={image}
                                                        src={imageUrls[image]}
                                                        alt={image}
                                                        loading="lazy"
                                                        className="h-20 w-auto shrink-0 rounded-lg border border-border bg-white"
                                                    />
                                                ))}
                                            </div>
                                        )}
                                        <p>服务：{c.services}</p>
                                        <p>将公开：{[c.public_contact_person, publicContact].filter(Boolean).join(' · ') || '没有可公开的联系方式，暂时不能发布'}</p>
                                        {c.credential_to_verify && <p className="font-medium text-amber-700">需核实：{c.credential_to_verify}</p>}
                                        {c.review_notes && <p className="text-muted-foreground">备注：{c.review_notes}</p>}

                                        {c.import_action === 'NEW' && (
                                            <>
                                                <div className="flex flex-wrap items-center gap-3 pt-1">
                                                    <label className="flex items-center gap-2">
                                                        同意
                                                        <select
                                                            className={selectClass}
                                                            value={c.consent_status}
                                                            disabled={isBusy}
                                                            onChange={e => updateCandidate(c.source_key, { consent_status: e.target.value as ConsentStatus })}
                                                        >
                                                            <option value="PENDING">待确认</option>
                                                            <option value="GRANTED">已同意</option>
                                                            <option value="DECLINED">不同意/撤回</option>
                                                        </select>
                                                    </label>
                                                    <label className="flex items-center gap-2">
                                                        资质
                                                        <select
                                                            className={selectClass}
                                                            value={c.credential_status}
                                                            disabled={isBusy}
                                                            onChange={e => updateCandidate(c.source_key, { credential_status: e.target.value as CredentialStatus })}
                                                        >
                                                            <option value="PENDING">待核实</option>
                                                            <option value="VERIFIED">已核实</option>
                                                            <option value="NOT_REQUIRED">无需核实</option>
                                                            <option value="FAILED">未通过</option>
                                                        </select>
                                                    </label>
                                                </div>
                                                <input
                                                    key={`${c.source_key}-${c.credential_note || ''}`}
                                                    defaultValue={c.credential_note || ''}
                                                    disabled={isBusy}
                                                    placeholder="核实记录：执照号、查询网站、日期"
                                                    aria-label={`${c.name_zh} 核实记录`}
                                                    className="w-full h-9 rounded-lg border border-border bg-background px-3 text-sm"
                                                    onBlur={e => {
                                                        const note = e.target.value.trim();
                                                        if (note !== (c.credential_note || '')) updateCandidate(c.source_key, { credential_note: note || null });
                                                    }}
                                                />
                                                <div className="flex flex-wrap gap-2">
                                                    <Button
                                                        size="sm"
                                                        disabled={isBusy || !isCleared}
                                                        onClick={() => run(c.source_key, () => supabase.rpc('publish_directory_candidate', { p_source_key: c.source_key }), '已发布')}
                                                    >
                                                        {isPublished ? '更新已发布资料' : '发布'}
                                                    </Button>
                                                    {isPublished && (
                                                        <Button
                                                            size="sm"
                                                            variant="outline"
                                                            disabled={isBusy}
                                                            onClick={() => run(c.source_key, () => supabase.rpc('hide_directory_entry', { p_source_key: c.source_key }), '已下架')}
                                                        >
                                                            下架
                                                        </Button>
                                                    )}
                                                    {entry?.claimed_provider_id && (
                                                        <Button
                                                            size="sm"
                                                            variant="outline"
                                                            disabled={isBusy}
                                                            onClick={() => run(c.source_key, () => supabase.rpc('release_directory_claim', { p_source_key: c.source_key }), '已解除认领')}
                                                        >
                                                            解除认领
                                                        </Button>
                                                    )}
                                                </div>
                                            </>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </>
                )}
            </main>
        </div>
    );
};

export default AdminDirectory;
