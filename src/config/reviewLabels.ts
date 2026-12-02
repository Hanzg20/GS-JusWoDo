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
