/**
 * Neighbor posts left off the homepage, where they could look like JWD's own
 * endorsement. They stay in the neighbor feed. Campaign posts for any
 * candidate belong here; neutral information on how to vote doesn't.
 */
export const HOME_HIDDEN_POST_IDS = new Set([
    '6cd082c5-ede2-426f-8354-20770f772015', // school trustee campaign, Oct 2026
]);

/**
 * Service categories left off the homepage (its sections and category
 * links), because they don't suit the first screen. Their listings stay in
 * category pages and search.
 */
export const HOME_HIDDEN_CATEGORY_IDS = new Set([
    '1011100', // 殡葬规划 (funeral planning)
]);
