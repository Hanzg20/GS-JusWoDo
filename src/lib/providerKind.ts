import { ProviderIdentity, ProviderKind, ProviderProfile } from '@/types/domain';

// How providers present themselves. It never means they've been verified.
export const PROVIDER_KINDS: {
    id: ProviderKind;
    identity: ProviderIdentity;
    zh: string; en: string;
    badgeEn: string; // For narrow cards
    shortZh: string; shortEn: string;
    hintZh: string; hintEn: string;
}[] = [
    {
        id: 'BUSINESS', identity: 'MERCHANT', zh: '商家', en: 'Business', badgeEn: 'Business', shortZh: '商', shortEn: 'B',
        hintZh: '店铺或公司，包括培训和金融公司', hintEn: 'Shops and companies, including training and finance companies',
    },
    {
        id: 'ORGANIZATION', identity: 'MERCHANT', zh: '机构', en: 'Organization', badgeEn: 'Organization', shortZh: '机', shortEn: 'O',
        hintZh: '非营利组织或公立学校', hintEn: 'Non-profits and public schools',
    },
    {
        id: 'PROFESSIONAL', identity: 'MERCHANT', zh: '专业人士', en: 'Professional', badgeEn: 'Professional', shortZh: '专', shortEn: 'P',
        hintZh: '以个人名义提供专业服务，如设计师、会计、经纪', hintEn: 'Individuals such as designers, accountants and agents',
    },
    {
        id: 'INDEPENDENT', identity: 'NEIGHBOR', zh: '达人', en: 'Independent Provider', badgeEn: 'Independent', shortZh: '达', shortEn: 'I',
        hintZh: '以个人手艺或技能提供服务', hintEn: 'Individuals offering a skill or trade',
    },
];

/**
 * The kind to show and filter by. Providers who haven't chosen one go by their
 * older identity. A NEIGHBOR only counts as a 达人 on services: anyone selling
 * a secondhand item gets that identity too.
 */
export const getShownKind = (
    provider: Pick<ProviderProfile, 'identity' | 'providerKind'>,
    isService: boolean,
) => {
    const id = provider.providerKind
        || (provider.identity === 'MERCHANT' ? 'BUSINESS' : isService ? 'INDEPENDENT' : null);
    return PROVIDER_KINDS.find(kind => kind.id === id);
};
