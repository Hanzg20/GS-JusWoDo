const UNITS_ZH: Record<string, string> = {
    item: '件',
    ea: '件',
    unit: '件',
    job: '次',
    visit: '次',
    session: '次',
    project: '项目',
    hour: '小时',
    hr: '小时',
    day: '天',
    week: '周',
    month: '月',
    person: '人',
};

/** A saved price unit in the visitor's language. Unknown ones stay as saved. */
export const formatPriceUnit = (unit: string, language: 'zh' | 'en') =>
    language === 'zh' ? (UNITS_ZH[unit.toLowerCase()] || unit) : unit;
