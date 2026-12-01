import { MINI_PROGRAM_CATEGORY_IDS } from '@/config/miniProgramCategories';
import { SERVICE_LANGUAGES } from '@/config/serviceLanguages';
import { NODE_ALL } from '@/stores/configStore';
import { RefCode } from '@/types/domain';
import { FieldGroup, FieldOption } from '@/types/listingFields';

/** How neighbors find a service: its category, neighborhood and languages. */
export const getServiceReachFields = (
    language: 'zh' | 'en',
    refCodes: RefCode[],
    isMiniProgram: boolean,
): FieldGroup => {
    const isZh = language === 'zh';
    const bySortOrder = (a: RefCode, b: RefCode) => (a.sortOrder || 0) - (b.sortOrder || 0);
    const childrenOf = (parent: RefCode, type: RefCode['type'], label: (r: RefCode) => string): FieldOption[] =>
        refCodes
            .filter(r => r.type === type && r.parentId === parent.codeId)
            .sort(bySortOrder)
            .map(r => ({ value: r.codeId, label: label(r), group: label(parent) }));
    const name = (r: RefCode) => isZh ? r.zhName : (r.enName || r.zhName);
    // Place names are always in English (see NodePicker).
    const placeName = (r: RefCode) => r.enName || r.zhName;

    // All of them, including those hidden from visitors because they're empty.
    const categories = refCodes
        .filter(r => r.type === 'INDUSTRY' && r.parentId === 'PILLAR_SERVICE')
        .sort(bySortOrder)
        .flatMap(group => childrenOf(group, 'CATEGORY', name))
        .filter(option => !isMiniProgram || MINI_PROGRAM_CATEGORY_IDS.includes(option.value));
    const places = refCodes
        .filter(r => r.type === 'DISTRICT')
        .sort(bySortOrder)
        .flatMap(district => childrenOf(district, 'NODE', placeName));

    return {
        title: isZh ? '分类与服务范围' : 'Category & Reach',
        fields: [
            {
                name: 'categoryId',
                label: isZh ? '服务分类' : 'Category',
                type: 'select',
                // Never blocks publishing if the categories couldn't load.
                importance: categories.length ? 'required' : 'optional',
                placeholder: isZh ? '选择最接近的分类' : 'Choose the closest category',
                helpText: isMiniProgram
                    ? (isZh ? '没有合适的分类？请到网站 justwedo.com 发布' : 'No category fits? Please post on justwedo.com')
                    : (isZh ? '邻居会按分类找到你的服务' : 'Neighbors browse services by category'),
                options: categories,
            },
            {
                name: 'nodeId',
                label: isZh ? '展示社区' : 'Show In',
                type: 'select',
                importance: 'required',
                defaultValue: NODE_ALL,
                helpText: isZh
                    ? '选“Ottawa 全部”，所有社区的邻居都能看到'
                    : 'Choose Ottawa (All) to show it in every neighborhood',
                options: [{ value: NODE_ALL, label: isZh ? 'Ottawa 全部' : 'Ottawa (All)' }, ...places],
            },
            {
                name: 'languages',
                label: isZh ? '服务语言' : 'Languages',
                type: 'checkbox',
                multiple: true,
                importance: 'recommended',
                options: SERVICE_LANGUAGES.map(l => ({ value: l.id, label: isZh ? l.zh : l.en })),
            },
        ],
    };
};
