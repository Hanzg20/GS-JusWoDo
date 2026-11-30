import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Building2, Copy, Globe, Loader2, Mail, MapPin, MessageCircle, Phone, Search } from "lucide-react";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { promptLogin } from "@/components/common/LoginRequired";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { isWeChatMiniProgramWebview } from "@/lib/wechatShare";
import { DIRECTORY_CATEGORIES, DIRECTORY_COLUMNS, DirectoryEntry, getDirectoryImageUrls, phoneHref, websiteHref } from "@/lib/directory";
import { useAuthStore } from "@/stores/authStore";
import { useConfigStore } from "@/stores/configStore";
import NotFound from "./NotFound";

const contactLink = "inline-flex items-center gap-2 min-h-[36px] text-sm font-medium text-foreground hover:text-primary break-all";
const contactIcon = "w-4 h-4 shrink-0 text-primary";

const DirectoryPage = () => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const selectedId = searchParams.get('entry');
    const { currentUser } = useAuthStore();
    const isZh = useConfigStore(s => s.language) === 'zh';

    const [entries, setEntries] = useState<DirectoryEntry[]>([]);
    const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
    const [isLoading, setIsLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const [category, setCategory] = useState<string>();
    const [query, setQuery] = useState("");

    const [claiming, setClaiming] = useState<DirectoryEntry | null>(null);
    const [claimContact, setClaimContact] = useState("");
    const [claimMessage, setClaimMessage] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    const loadEntries = async () => {
        setIsLoading(true);
        setLoadFailed(false);
        // Explicit status filter: admins can also read HIDDEN rows via RLS,
        // and those must not show up on the public page for them.
        const { data, error } = await supabase
            .from('directory_entries')
            .select(DIRECTORY_COLUMNS)
            .eq('status', 'PUBLISHED')
            .order('name_en');
        if (error) console.error('Failed to load directory:', error);
        setLoadFailed(!!error);
        const loaded = (data as DirectoryEntry[] | null) || [];
        setEntries(loaded);
        setIsLoading(false);
        // Text first; photos fill in when their signed URLs arrive.
        setImageUrls(await getDirectoryImageUrls(loaded.flatMap(e => e.images || [])));
    };

    useEffect(() => { loadEntries(); }, []);

    const visibleCategories = DIRECTORY_CATEGORIES.filter(c => entries.some(e => e.category === c.id));
    const categoryName = (id: string) => {
        const match = DIRECTORY_CATEGORIES.find(c => c.id === id);
        return match ? (isZh ? match.zh : match.en) : '';
    };

    const visibleEntries = useMemo(() => {
        const q = query.trim().toLowerCase();
        const matches = entries.filter(e =>
            (!category || e.category === category) &&
            (!q || [e.name_zh, e.name_en, e.contact_person, e.services_zh, e.services_en]
                .some(text => text?.toLowerCase().includes(q)))
        );
        // Opened from a homepage card: show that merchant first. (Scrolling
        // to it instead would drift as photos load in above it.)
        const selected = matches.find(e => e.id === selectedId);
        return selected ? [selected, ...matches.filter(e => e !== selected)] : matches;
    }, [entries, category, query, selectedId]);

    const handleClaim = (entry: DirectoryEntry) => {
        if (!currentUser) {
            promptLogin(navigate, isZh, isZh ? '登录后就能认领主页' : 'Log in to claim this listing');
            return;
        }
        if (!currentUser.providerProfileId) {
            toast(isZh ? '请先开通服务者主页，再回来认领' : 'Set up a provider profile first, then come back to claim', {
                action: { label: isZh ? '去开通' : 'Set up', onClick: () => navigate('/become-provider') },
            });
            return;
        }
        setClaimContact("");
        setClaimMessage("");
        setClaiming(entry);
    };

    const submitClaim = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!claiming) return;
        if (claimContact.trim().length < 5) {
            toast.error(isZh ? '请填写我们能联系到你的电话或邮箱' : 'Enter a phone number or email where we can reach you');
            return;
        }
        setIsSubmitting(true);
        const { error } = await supabase.from('directory_claims').insert({
            entry_id: claiming.id,
            contact: claimContact.trim(),
            message: claimMessage.trim() || null,
        });
        setIsSubmitting(false);

        if (error && error.code !== '23505') {
            console.error('Failed to submit claim:', error);
            toast.error(isZh ? '提交失败，请稍后再试' : 'Could not submit. Please try again later.');
            return;
        }
        toast.success(error
            ? (isZh ? '你已经提交过，正在等待核实' : 'You already have a request under review')
            : (isZh ? '已提交！我们会用主页上的公开联系方式核实' : "Submitted! We'll verify using the contact details on the listing"));
        setClaiming(null);
    };

    const copyWeChat = async (id: string) => {
        try {
            await navigator.clipboard.writeText(id);
            toast.success(isZh ? '微信号已复制' : 'WeChat ID copied');
        } catch {
            toast.error(isZh ? `复制失败，请手动输入：${id}` : `Couldn't copy. WeChat ID: ${id}`);
        }
    };

    if (isWeChatMiniProgramWebview()) return <NotFound />;

    return (
        <div className="min-h-screen bg-background flex flex-col">
            <SEO
                title={isZh ? '商家名录' : 'Local Directory'}
                description={isZh ? '渥太华本地商家、专业人士和社区机构名录。' : 'A directory of Ottawa businesses, professionals, and community organizations.'}
            />
            <Header />

            <main className="flex-1 container max-w-5xl py-6 px-4">
                <button
                    onClick={() => navigate('/category/service')}
                    className="text-sm font-medium text-muted-foreground hover:text-foreground mb-3"
                >
                    ← {isZh ? '本地服务' : 'Services'}
                </button>
                <h1 className="text-2xl font-black">{isZh ? '商家名录' : 'Local Directory'}</h1>
                <p className="text-sm text-muted-foreground mt-1 mb-5">
                    {isZh ? '找到合适的，直接联系对方。' : 'Find who you need and contact them directly.'}
                </p>

                <div className="relative mb-3">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder={isZh ? '搜索商家或服务' : 'Search businesses or services'}
                        aria-label={isZh ? '搜索商家或服务' : 'Search businesses or services'}
                        className="pl-9 h-11 rounded-2xl"
                    />
                </div>

                {visibleCategories.length > 1 && (
                    <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1 mb-4">
                        {[{ id: undefined, zh: '全部', en: 'All' }, ...visibleCategories].map(c => (
                            <button
                                key={c.id || 'all'}
                                onClick={() => setCategory(c.id)}
                                aria-pressed={category === c.id}
                                className={cn(
                                    "px-3.5 py-2 rounded-full text-sm font-bold whitespace-nowrap transition-colors",
                                    category === c.id
                                        ? 'bg-primary text-primary-foreground'
                                        : 'bg-muted/60 text-muted-foreground hover:bg-muted'
                                )}
                            >
                                {isZh ? c.zh : c.en}
                            </button>
                        ))}
                    </div>
                )}

                {isLoading ? (
                    <Loader2 className="w-6 h-6 animate-spin mx-auto my-16 text-muted-foreground" />
                ) : loadFailed ? (
                    <div className="text-center py-16">
                        <p className="text-muted-foreground mb-4">{isZh ? '加载失败，请重试' : "Couldn't load the directory"}</p>
                        <Button variant="outline" onClick={loadEntries}>{isZh ? '重试' : 'Try again'}</Button>
                    </div>
                ) : visibleEntries.length === 0 ? (
                    <div className="text-center py-16 text-muted-foreground">
                        <Building2 className="w-10 h-10 mx-auto mb-3 opacity-30" />
                        {entries.length === 0
                            ? (isZh ? '商家资料正在整理中' : 'Listings are on their way')
                            : (isZh ? '没有找到，换个词试试' : 'No matches. Try another search.')}
                    </div>
                ) : (
                    <div className="grid gap-4 md:grid-cols-2">
                        {visibleEntries.map(entry => {
                            const name = isZh ? entry.name_zh : (entry.name_en || entry.name_zh);
                            const altName = isZh ? entry.name_en : entry.name_zh;
                            const services = isZh ? entry.services_zh : (entry.services_en || entry.services_zh);
                            const { phones = [], emails = [], websites = [], wechat_ids = [], addresses = [] } = entry.contact || {};
                            // Skip the line when it only repeats the listing's own name.
                            const showPerson = entry.contact_person && !entry.contact_person.split(' / ')
                                .every(part => part === entry.name_zh || part === entry.name_en);
                            const photos = (entry.images || []).filter(image => imageUrls[image]);

                            return (
                                <article key={entry.id} className={cn(
                                    "flex flex-col min-w-0 rounded-3xl border bg-card p-5",
                                    entry.id === selectedId ? 'border-primary ring-1 ring-primary' : 'border-border'
                                )}>
                                        {photos.length > 0 && (
                                            <div className="flex gap-2 overflow-x-auto scrollbar-hide mb-4">
                                                {photos.map((image, i) => (
                                                    <img
                                                        key={image}
                                                        src={imageUrls[image]}
                                                        alt={photos.length > 1 ? `${name} ${i + 1}` : name}
                                                        loading="lazy"
                                                        className="h-40 w-auto max-w-full shrink-0 rounded-2xl border border-border object-contain bg-white"
                                                    />
                                                ))}
                                            </div>
                                        )}
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <h2 className="text-lg font-black leading-snug break-words">{name}</h2>
                                            {altName && altName !== name && (
                                                <p className="text-xs text-muted-foreground break-words">{altName}</p>
                                            )}
                                        </div>
                                        <span className="shrink-0 rounded-full bg-primary/10 text-primary text-xs font-bold px-2.5 py-1">
                                            {categoryName(entry.category)}
                                        </span>
                                    </div>

                                    {services && <p className="text-sm text-foreground/80 leading-relaxed mt-3">{services}</p>}
                                    {showPerson && (
                                        <p className="text-sm text-muted-foreground mt-2">
                                            {isZh ? '联系人：' : 'Contact: '}{entry.contact_person}
                                        </p>
                                    )}

                                    <div className="flex flex-col items-start mt-3">
                                        {phones.map(phone => (
                                            <a key={phone} href={phoneHref(phone)} className={contactLink}>
                                                <Phone className={contactIcon} />{phone}
                                            </a>
                                        ))}
                                        {emails.map(email => (
                                            <a key={email} href={`mailto:${email}`} className={contactLink}>
                                                <Mail className={contactIcon} />{email}
                                            </a>
                                        ))}
                                        {websites.map(site => {
                                            const href = websiteHref(site);
                                            return href && (
                                                <a key={site} href={href} target="_blank" rel="noopener noreferrer" className={contactLink}>
                                                    <Globe className={contactIcon} />{site}
                                                </a>
                                            );
                                        })}
                                        {wechat_ids.map(id => (
                                            <button key={id} onClick={() => copyWeChat(id)} className={contactLink}>
                                                <Copy className={contactIcon} />{isZh ? '微信：' : 'WeChat: '}{id}
                                            </button>
                                        ))}
                                        {addresses.map(address => (
                                            <p key={address} className="flex items-start gap-2 py-1.5 text-sm text-muted-foreground">
                                                <MapPin className="w-4 h-4 shrink-0 mt-0.5" />{address}
                                            </p>
                                        ))}
                                    </div>

                                    <div className="mt-auto pt-4">
                                        {entry.claimed_provider_id ? (
                                            <Button asChild className="w-full rounded-2xl">
                                                <Link to={`/provider/${entry.claimed_provider_id}`}>
                                                    <MessageCircle className="w-4 h-4 mr-2" />
                                                    {isZh ? '看主页，聊一聊' : 'View profile & chat'}
                                                </Link>
                                            </Button>
                                        ) : (
                                            <button
                                                onClick={() => handleClaim(entry)}
                                                className="min-h-[36px] text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
                                            >
                                                {isZh ? '这是我的主页，我要认领' : 'This is mine. Claim it'}
                                            </button>
                                        )}
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}

                <p className="text-xs text-muted-foreground leading-relaxed mt-8">
                    {isZh
                        ? '名录资料仅供参考，不代表渥帮推荐或担保。选择服务前，请自行核实对方的资质、保险和价格。资料有误或想下架？'
                        : "Listings are for information only and aren't a recommendation or guarantee by JWD. Check credentials, insurance, and pricing before you choose. Need a listing corrected or removed? "}
                    <Link to="/contact" className="underline underline-offset-2 hover:text-foreground">
                        {isZh ? '联系我们' : 'Contact us'}
                    </Link>
                </p>
            </main>

            <Dialog open={!!claiming} onOpenChange={open => { if (!open && !isSubmitting) setClaiming(null); }}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            {isZh ? '认领：' : 'Claim: '}
                            {claiming && (isZh ? claiming.name_zh : (claiming.name_en || claiming.name_zh))}
                        </DialogTitle>
                        <DialogDescription>
                            {isZh
                                ? '我们会通过主页上的公开联系方式核实。通过后，客户就能在渥帮直接和你聊天。'
                                : "We'll verify using the contact details on the listing. Once approved, customers can chat with you on JWD."}
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={submitClaim} className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="claim-contact">{isZh ? '你的电话或邮箱' : 'Your phone or email'}</Label>
                            <Input
                                id="claim-contact"
                                value={claimContact}
                                onChange={e => setClaimContact(e.target.value)}
                                maxLength={200}
                                required
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="claim-message">{isZh ? '你的姓名和职位（选填）' : 'Your name and role (optional)'}</Label>
                            <Textarea
                                id="claim-message"
                                value={claimMessage}
                                onChange={e => setClaimMessage(e.target.value)}
                                maxLength={1000}
                                rows={3}
                            />
                        </div>
                        <Button type="submit" className="w-full rounded-2xl" disabled={isSubmitting}>
                            {isSubmitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                            {isZh ? '提交认领' : 'Submit claim'}
                        </Button>
                    </form>
                </DialogContent>
            </Dialog>

            <Footer />
        </div>
    );
};

export default DirectoryPage;
