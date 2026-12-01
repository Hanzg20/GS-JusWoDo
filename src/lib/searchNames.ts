// Matches searches against category and provider names, and the everyday
// words saved for a category in ref_codes.extra_data.synonyms (修车, "car
// repair"). Synonyms must match in full, so they don't add unrelated results.

export interface NamedCategory {
    code_id: string;
    zh_name: string | null;
    en_name: string | null;
    extra_data: { synonyms?: string[] } | null;
}

const synonymsOf = (category: NamedCategory) => category.extra_data?.synonyms || [];

// Postgres can't split Chinese into words, so full-text search only finds a
// Chinese word that happens to stand alone. Chinese words are matched as
// substrings instead. Longer runs are usually two-character words joined
// together, so 汽车维修 also finds 汽车保养维修. Synonyms stay whole.
export const chineseWords = (query: string, categories: NamedCategory[]) => {
    const synonyms = new Set(categories.flatMap(synonymsOf));
    return [...new Set((query.match(/\p{Script=Han}+/gu) || []).flatMap(run => {
        const chars = [...run];
        if (chars.length < 4 || chars.length % 2 || synonyms.has(run)) return [run];
        return Array.from({ length: chars.length / 2 }, (_, i) => chars.slice(i * 2, i * 2 + 2).join(''));
    }))];
};

export const categoryHasChinese = (category: NamedCategory, word: string) =>
    !!category.zh_name?.includes(word) || synonymsOf(category).includes(word);

const splitWords = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

/**
 * Words to look for in English names. None if the search uses quotes or a
 * minus sign, which only full-text search understands.
 */
export const englishWords = (query: string) =>
    /["\\]|(^|\s)-/.test(query) ? [] : [...new Set(splitWords(query))];

// Whole words, apart from plurals and the start of longer words: "law" finds
// "ZS Law" but not "Lawn Care", and "mortgage" finds "Mortgages".
const isSameWord = (word: string, nameWord: string) =>
    word === nameWord || word === `${nameWord}s` || (word.length >= 4 && nameWord.startsWith(word));

export const nameHasEnglish = (name: string | null, words: string[]) => {
    const nameWords = splitWords(name || '');
    return words.length > 0 && words.every(word => nameWords.some(nameWord => isSameWord(word, nameWord)));
};

// Too common in category names to mean anything alone.
const GENERIC_WORDS = new Set(['service', 'services', 'care']);

export const categoryHasEnglish = (category: NamedCategory, words: string[]) =>
    nameHasEnglish(category.en_name, words.filter(word => !GENERIC_WORDS.has(word)))
    || synonymsOf(category).some(synonym =>
        splitWords(synonym).length === words.length && nameHasEnglish(synonym, words));
