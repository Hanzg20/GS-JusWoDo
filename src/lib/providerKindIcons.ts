import { BriefcaseBusiness, Landmark, LucideIcon, Store, UserRound } from 'lucide-react';
import { ProviderKind } from '@/types/domain';

// No ticks, shields or medals: an identity doesn't mean anyone was verified.
export const PROVIDER_KIND_ICONS: Record<ProviderKind, LucideIcon> = {
    BUSINESS: Store,
    ORGANIZATION: Landmark,
    PROFESSIONAL: BriefcaseBusiness,
    INDEPENDENT: UserRound,
};

// One fixed color each, on service cards, homepage sections and filters. Dark
// enough for a white icon or text.
export const PROVIDER_KIND_TONES: Record<ProviderKind, string> = {
    BUSINESS: '161 72% 25%',     // emerald
    ORGANIZATION: '212 84% 40%', // blue
    PROFESSIONAL: '272 52% 44%', // violet
    INDEPENDENT: '20 90% 38%',   // orange
};
