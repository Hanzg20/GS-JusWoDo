import { ListingMaster, RefCode } from '@/types/domain';

// Each card's frame, border, shadow and price share one jewel tone, as
// "hue saturation% lightness%". All are dark enough for white text on the
// tone, and for text in the tone on a tint of it.

/** Services, by category group (the category's parent_id). */
const GROUP_TONES: Record<string, string> = {
    '1070000': '18 68% 38%',  // 装修维修: terracotta
    '1010000': '176 76% 25%', // 居家宠物: teal
    '1020000': '226 56% 42%', // 房产金融: sapphire
    '1100000': '348 56% 36%', // 法律财税: garnet
    '1080000': '326 56% 40%', // 美容健康: rose
    '1030000': '264 50% 46%', // 教育亲子: amethyst
    '1040000': '34 88% 32%',  // 美食活动: amber
    '1090000': '161 68% 27%', // 社区关怀: emerald
    '1050000': '206 78% 34%', // 汽车出行: lake blue
    '1060000': '192 84% 26%', // 企业科技: deep cyan
};

export const TYPE_TONES = {
    RENTAL: '214 72% 40%',
    TASK: '22 84% 36%',
    EVENT: '22 84% 36%',
    FREE_GIVEAWAY: '146 64% 27%',
    WANTED: '146 64% 27%',
} satisfies Partial<Record<ListingMaster['type'], string>>;

export const PRODUCT_TONE = '40 88% 29%';     // topaz
export const SECONDHAND_TONE = '286 46% 40%'; // plum
export const DEFAULT_TONE = '161 68% 27%';    // brand green

/** A Services category's color, shared by its cards and its homepage link. */
export const getCategoryTone = (category?: RefCode) => GROUP_TONES[category?.parentId || ''] || DEFAULT_TONE;

export const getCardTone = (item: ListingMaster, refCodes: RefCode[]) => {
    if (item.type === 'GOODS') {
        return item.attributes?.goodsTier === 'PRODUCT' ? PRODUCT_TONE : SECONDHAND_TONE;
    }
    return (TYPE_TONES as Record<string, string | undefined>)[item.type]
        || getCategoryTone(refCodes.find(r => r.codeId === item.categoryId));
};
