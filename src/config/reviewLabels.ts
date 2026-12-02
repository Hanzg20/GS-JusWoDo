import type { ReviewSource } from "@/types/domain";

// Star-rating dimensions saved with each review (keys are stored as-is).
export const REVIEW_DIMENSIONS = ['Quality', 'Communication', 'Value'] as const;

const DIMENSION_LABELS: Record<string, { zh: string; en: string }> = {
    Quality: { zh: '质量', en: 'Quality' },
    Communication: { zh: '沟通', en: 'Communication' },
    Value: { zh: '性价比', en: 'Value' },
};

export const dimensionLabel = (key: string, zh: boolean) => {
    const l = DIMENSION_LABELS[key];
    return l ? (zh ? l.zh : l.en) : key;
};

// How the reviewer knew the provider. Shown on every review so readers can
// weigh it themselves. Older reviews (LEGACY) show nothing.
const SOURCE_LABELS: Record<Exclude<ReviewSource, 'LEGACY'>, { zh: string; en: string }> = {
    CHAT: { zh: '在渥帮聊过', en: 'Chatted on JWD' },
    INVITE: { zh: '商户邀请', en: 'Invited by the provider' },
    ORDER: { zh: '渥帮订单', en: 'JWD order' },
};

export const reviewSourceLabel = (source: ReviewSource | undefined, zh: boolean) => {
    if (!source || source === 'LEGACY') return null;
    const l = SOURCE_LABELS[source];
    return l ? (zh ? l.zh : l.en) : null;
};
