import { BadgeCheck } from "lucide-react";
import { ProfessionalCredential, ProviderProfile } from "@/types/domain";
import { credentialLabel } from "@/config/credentialTypes";
import { isWeChatMiniProgramWebview } from "@/lib/wechatShare";

/** Credentials an admin checked, still before their recheck date. Not shown in the Mini Program yet. */
export function currentCredentials(provider: ProviderProfile): ProfessionalCredential[] {
    if (isWeChatMiniProgramWebview()) return [];
    const today = new Date().toISOString().slice(0, 10);
    return (provider.credentials || []).filter(c => c.status === 'VERIFIED' && (!c.expiresAt || c.expiresAt >= today));
}

const month = (iso: string | undefined, zh: boolean) => {
    if (!iso) return '';
    const [y, m] = iso.slice(0, 7).split('-');
    return zh ? `${y}年${Number(m)}月` : new Date(Number(y), Number(m) - 1).toLocaleDateString('en-CA', { year: 'numeric', month: 'short' });
};

/** One short line per credential, for the top of the provider page. */
export function CredentialSummary({ provider, zh }: { provider: ProviderProfile; zh: boolean }) {
    const list = currentCredentials(provider);
    if (!list.length) return null;
    return (
        <ul className="mb-4 space-y-1" data-verified-credentials>
            {list.map(c => (
                <li key={c.id} className="flex items-start gap-1.5 text-sm font-medium text-emerald-800">
                    <BadgeCheck className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" aria-hidden />
                    <span>
                        {zh ? '渥帮已核实：' : 'Checked by JWD: '}
                        {credentialLabel(c.type, zh)}{c.registry ? ` (${c.registry})` : ''}
                    </span>
                </li>
            ))}
        </ul>
    );
}

/** Full details, for the About tab. */
export function CredentialDetails({ provider, zh }: { provider: ProviderProfile; zh: boolean }) {
    const list = currentCredentials(provider);
    if (!list.length) return null;
    return (
        <div>
            <h4 className="font-semibold mb-2 flex items-center gap-2">
                <BadgeCheck className="w-4 h-4 text-emerald-600" />
                {zh ? '渥帮人工核实的资质' : 'Credentials checked by JWD'}
            </h4>
            <ul className="space-y-3">
                {list.map(c => (
                    <li key={c.id} className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-sm">
                        <p className="font-semibold text-foreground">
                            {credentialLabel(c.type, zh)}
                            {c.licenseNumber ? <span className="font-normal text-muted-foreground"> · {zh ? '编号' : 'No.'} {c.licenseNumber}</span> : null}
                        </p>
                        {c.checkedWhat && <p className="mt-1 text-muted-foreground">{c.checkedWhat}</p>}
                        <p className="mt-1 text-xs text-muted-foreground">
                            {[
                                c.registry && (zh ? `核对来源：${c.registry}` : `Checked in: ${c.registry}`),
                                c.verifiedAt && (zh ? `核对于 ${month(c.verifiedAt, true)}` : `on ${month(c.verifiedAt, false)}`),
                                c.expiresAt && (zh ? `${month(c.expiresAt, true)}前复核` : `recheck by ${month(c.expiresAt, false)}`),
                            ].filter(Boolean).join(' · ')}
                        </p>
                    </li>
                ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">
                {zh
                    ? '我们只在公开名录里核对了上面写明的信息，不代表对服务质量的担保。核对之后的变化，请以官方名录为准。'
                    : 'We only checked the details above against the public registry. It is not a guarantee of service quality; the official registry is always current.'}
            </p>
        </div>
    );
}
