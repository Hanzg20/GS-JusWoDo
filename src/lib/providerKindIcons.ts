import { BriefcaseBusiness, Landmark, LucideIcon, Store, UserRound } from 'lucide-react';
import { ProviderKind } from '@/types/domain';

// No ticks, shields or medals: an identity doesn't mean anyone was verified.
export const PROVIDER_KIND_ICONS: Record<ProviderKind, LucideIcon> = {
    BUSINESS: Store,
    ORGANIZATION: Landmark,
    PROFESSIONAL: BriefcaseBusiness,
    INDEPENDENT: UserRound,
};
