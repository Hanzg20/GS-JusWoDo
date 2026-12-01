import { supabase } from '@/lib/supabase';
import { ListingMaster, ListingType } from '@/types/domain';
import { IListingRepository } from '../interfaces';
import { isWeChatMiniProgramWebview } from '@/lib/wechatShare';
import { MINI_PROGRAM_CATEGORY_IDS } from '@/config/miniProgramCategories';
import {
    categoryHasChinese, categoryHasEnglish, chineseWords, englishWords, NamedCategory, nameHasEnglish
} from '@/lib/searchNames';

// Legal/finance/medical listings may need extra WeChat 类目, so those marked
// attributes.hideInMiniProgram, and services in a category that isn't allowed
// there, are dropped in the Mini Program (never on the website). Going by
// category covers services merchants publish themselves. Done here so every
// page, search and detail view is covered without changing any of them.
const SERVICE_TYPES = ['SERVICE', 'CONSULTATION'];
const isHiddenHere = (row: {
    type?: string,
    category_id?: string | null,
    attributes?: { hideInMiniProgram?: boolean } | null
} | null) => {
    if (!row || !isWeChatMiniProgramWebview()) return false;
    return row.attributes?.hideInMiniProgram === true
        || (SERVICE_TYPES.includes(row.type || '') && !!row.category_id
            && !MINI_PROGRAM_CATEGORY_IDS.includes(row.category_id));
};

// What a search can match besides the description.
interface NamedRow {
    title_zh: string | null;
    title_en: string | null;
    tags: string[] | null;
    category_id: string | null;
    provider_id: string;
}

// A listing with no neighborhood serves all of Ottawa, so it shows in every one.
const inNodeOrCitywide = (nodeId: string) => `node_id.eq.${nodeId},node_id.is.null`;

// Search matches are filtered and paged in the browser, up to this many.
const MAX_TEXT_MATCHES = 1000;

export class SupabaseListingRepository implements IListingRepository {
    private mapFromDb(row: any): ListingMaster {
        return {
            id: row.id,
            providerId: row.provider_id,
            titleZh: row.title_zh,
            titleEn: row.title_en,
            descriptionZh: row.description_zh,
            descriptionEn: row.description_en,
            images: row.images || [],
            mediaUrl: row.media_url,

            // New JSONB fields
            attributes: row.attributes || {},
            metadata: row.metadata || {},

            // 真言相关字段
            type: row.type as ListingType,
            categoryId: row.category_id,
            nodeId: row.node_id, // New
            tags: row.tags || [],
            status: row.status as any,
            location: {
                fullAddress: row.location_address,
                coordinates: row.latitude && row.longitude ? {
                    lat: row.latitude,
                    lng: row.longitude
                } : undefined
            },
            rating: Number(row.rating),
            reviewCount: row.review_count,
            isPromoted: row.is_promoted,
            distanceMeters: row.distance_meters,
            searchScore: row.search_score,
            similarity: row.similarity,
            createdAt: row.created_at,
            updatedAt: row.updated_at
        };
    }

    private mapToDb(listing: Partial<ListingMaster>): any {
        const dbRow: any = {
            provider_id: listing.providerId,
            title_zh: listing.titleZh,
            title_en: listing.titleEn,
            description_zh: listing.descriptionZh,
            description_en: listing.descriptionEn,
            images: listing.images,
            media_url: listing.mediaUrl,
            type: listing.type,
            category_id: listing.categoryId,
            node_id: listing.nodeId, // New
            tags: listing.tags,
            status: listing.status,
            location_address: listing.location?.fullAddress,
            latitude: listing.location?.coordinates?.lat,
            longitude: listing.location?.coordinates?.lng,
            rating: listing.rating,
            review_count: listing.reviewCount,
            is_promoted: listing.isPromoted,
            attributes: listing.attributes,
            metadata: listing.metadata,
        };

        // Remove undefined fields
        return Object.fromEntries(Object.entries(dbRow).filter(([_, v]) => v !== undefined));
    }

    async getAll(): Promise<ListingMaster[]> {
        const { data, error } = await supabase
            .from('listing_masters')
            .select('*')
            .order('created_at', { ascending: false });

        if (error) throw error;
        return (data || []).filter(row => !isHiddenHere(row)).map(this.mapFromDb);
    }

    async getById(id: string): Promise<ListingMaster | null> {
        const { data, error } = await supabase
            .from('listing_masters')
            .select('*')
            .eq('id', id)
            .single();

        if (error || isHiddenHere(data)) return null;
        return this.mapFromDb(data);
    }

    async getByCategory(categoryId: string): Promise<ListingMaster[]> {
        const { data, error } = await supabase
            .from('listing_masters')
            .select('*')
            .eq('category_id', categoryId)
            .eq('status', 'PUBLISHED')
            .order('created_at', { ascending: false });

        if (error) throw error;
        return (data || []).filter(row => !isHiddenHere(row)).map(this.mapFromDb);
    }

    async getByNode(nodeId?: string): Promise<ListingMaster[]> {
        let qb = supabase
            .from('listing_masters')
            .select('*')
            .eq('status', 'PUBLISHED')
            .order('created_at', { ascending: false });

        if (nodeId) qb = qb.or(inNodeOrCitywide(nodeId));

        const { data, error } = await qb;
        if (error) throw error;
        return (data || []).filter(row => !isHiddenHere(row)).map(this.mapFromDb);
    }

    async getByProvider(providerId: string): Promise<ListingMaster[]> {
        const { data, error } = await supabase
            .from('listing_masters')
            .select('*')
            .eq('provider_id', providerId)
            .order('created_at', { ascending: false });

        if (error) throw error;
        return (data || []).filter(row => !isHiddenHere(row)).map(this.mapFromDb);
    }

    async getUsedCategoryIds(): Promise<string[]> {
        const { data, error } = await supabase
            .from('listing_masters')
            .select('type, category_id, attributes')
            .eq('status', 'PUBLISHED')
            .eq('type', 'SERVICE')
            .not('category_id', 'is', null);

        if (error) throw error;
        return [...new Set((data || []).filter(row => !isHiddenHere(row)).map(row => row.category_id as string))];
    }

    async search(options: {
        query?: string,
        nodeId?: string,
        categoryId?: string,
        type?: ListingType,
        // GOODS split by which form created it, not who posted it — a
        // merchant can post a personal secondhand item through the
        // homepage's simple flow too (see 2026-09-06). Only applied by the
        // plain keyword-search branch below; the semantic/radius RPC
        // branches don't take it yet.
        goodsTier?: 'PRODUCT' | 'SECONDHAND',
        isSemantic?: boolean,
        lat?: number,
        lng?: number,
        radius?: number,
        limit?: number,
        offset?: number,
        sortBy?: 'rating' | 'reviews' | 'newest'
    }): Promise<ListingMaster[]> {
        const matchCount = options.limit || 50;
        const matchOffset = options.offset || 0;

        if (options.isSemantic && options.query) {
            // 1. Generate embedding using Edge Function for the query string
            const { data: embeddingData, error: embeddingError } = await supabase.functions.invoke('generate-embedding', {
                body: { text: options.query }
            });

            if (embeddingError) {
                console.error('Embedding generation failed, falling back to keyword search:', embeddingError);
                return this.search({ ...options, isSemantic: false });
            }
            if (!embeddingData?.embedding?.some((n: number) => n !== 0)) {
                // The function returns all zeros when it has no API key.
                return this.search({ ...options, isSemantic: false });
            }

            // 2. Similarity search using the UNIFIED pgvector RPC with Hybrid Ranking
            const { data, error } = await supabase.rpc('match_listings', {
                query_embedding: embeddingData.embedding,
                match_threshold: 0.3,
                // filter_node_id would drop citywide listings, so the
                // neighborhood is applied below, to a wider set of matches.
                match_count: options.nodeId ? 200 : matchCount,
                p_offset: options.nodeId ? 0 : matchOffset,
                filter_category_id: options.categoryId,
                filter_type: options.type,
                p_lat: options.lat,
                p_lng: options.lng
            });

            if (error) {
                console.error('Semantic search failed, falling back to keyword search:', error);
                return this.search({ ...options, isSemantic: false });
            }
            // Listings with an all-zero embedding come back with a NaN
            // similarity, which Postgres counts as above any threshold.
            const matches = (data || []).filter((row: { similarity: unknown }) => Number.isFinite(row.similarity));
            if (!matches.length) return this.search({ ...options, isSemantic: false });
            const rows = matches.filter(row => !isHiddenHere(row));
            if (!options.nodeId) return rows.map(this.mapFromDb);
            return rows
                .filter(row => !row.node_id || row.node_id === options.nodeId)
                .slice(matchOffset, matchOffset + matchCount)
                .map(this.mapFromDb);
        } else if (options.lat !== undefined && options.lng !== undefined && options.radius !== undefined) {
            // Geographic radius search using PostGIS RPC
            const { data, error } = await supabase.rpc('match_listings_by_radius', {
                p_lat: options.lat,
                p_lng: options.lng,
                p_radius_meters: options.radius,
                p_type: options.type,
                p_category_id: options.categoryId,
                p_match_count: matchCount,
                p_offset: matchOffset
            });

            if (error) throw error;
            if (!isWeChatMiniProgramWebview()) return (data || []).map(this.mapFromDb);

            // This RPC doesn't return attributes, so isHiddenHere() can't
            // see the flag. Look the hidden ids up, and fail closed.
            const { data: hidden, error: hiddenError } = await supabase
                .from('listing_masters')
                .select('id')
                .or('attributes->>hideInMiniProgram.eq.true,'
                    + `and(type.in.(${SERVICE_TYPES}),category_id.not.in.(${MINI_PROGRAM_CATEGORY_IDS}))`);
            if (hiddenError) throw hiddenError;
            const hiddenIds = new Set((hidden || []).map(row => row.id));
            return (data || []).filter((row: { id: string }) => !hiddenIds.has(row.id)).map(this.mapFromDb);
        } else {
            // Traditional keyword search
            let qb = supabase.from('listing_masters').select('*').eq('status', 'PUBLISHED');

            const categories = options.query ? await this.getNamedCategories() : [];
            const words = chineseWords(options.query || '', categories);
            let isNamed: ((row: NamedRow) => boolean) | undefined;
            const named = words.length ? await this.findNamed(words, categories) : [];
            if (words.length) {
                // Every word has to match somewhere. Han characters only, so
                // they're safe inside the filter string.
                for (const { word, categoryIds, providerIds } of named) {
                    const anywhere = ['title_zh', 'title_en', 'description_zh', 'description_en']
                        .map(column => `${column}.ilike.*${word}*`);
                    anywhere.push(`fts_doc.fts(simple).${word}:*`); // tags
                    if (categoryIds.length) anywhere.push(`category_id.in.(${categoryIds.join(',')})`);
                    if (providerIds.length) anywhere.push(`provider_id.in.(${providerIds.join(',')})`);
                    qb = qb.or(anywhere.join(','));
                }
                isNamed = row => named.every(({ word, categoryIds, providerIds }) =>
                    [row.title_zh, row.title_en, ...(row.tags || [])].some(text => text?.includes(word))
                    || categoryIds.includes(row.category_id || '')
                    || providerIds.includes(row.provider_id));
                // Anything else typed alongside, e.g. the "poke" in "poke 外卖"
                const rest = (options.query || '').replace(/\p{Script=Han}+/gu, ' ')
                    .match(/[\p{L}\p{N}]+/gu)?.join(' ');
                if (rest) {
                    const { filter } = await this.findNamedInEnglish(rest, 'plfts', categories);
                    qb = filter ? qb.or(filter) : qb.textSearch('fts_doc', rest, { config: 'simple', type: 'plain' });
                }
            } else if (options.query) {
                // High-performance Full-Text Search using GIN index
                const { filter, isNamed: isNamedInEnglish } =
                    await this.findNamedInEnglish(options.query, 'wfts', categories);
                isNamed = isNamedInEnglish;
                qb = filter ? qb.or(filter) : qb.textSearch('fts_doc', options.query, {
                    config: 'simple',
                    type: 'websearch'
                });
            }

            if (options.nodeId) qb = qb.or(inNodeOrCitywide(options.nodeId));

            if (options.categoryId) {
                if (options.categoryId.endsWith('0000')) {
                    // A whole group. Look its categories up: they keep their
                    // code when they move, so it doesn't say which group
                    // they're in.
                    const { data: children, error: childrenError } = await supabase
                        .from('ref_codes')
                        .select('code_id')
                        .eq('parent_id', options.categoryId);
                    if (childrenError) throw childrenError;
                    qb = qb.in('category_id', [options.categoryId, ...(children || []).map(c => c.code_id)]);
                } else {
                    qb = qb.eq('category_id', options.categoryId);
                }
            }

            if (options.type) qb = qb.eq('type', options.type);
            if (options.goodsTier) qb = qb.eq('attributes->>goodsTier', options.goodsTier);

            // Sort: default newest-first, or by rating / review count
            switch (options.sortBy) {
                case 'rating':
                    qb = qb.order('rating', { ascending: false });
                    break;
                case 'reviews':
                    qb = qb.order('review_count', { ascending: false });
                    break;
                default:
                    qb = qb.order('created_at', { ascending: false });
            }

            if (isNamed) {
                const { data, error } = await qb.range(0, MAX_TEXT_MATCHES - 1);
                if (error) throw error;
                const rows = (data || []).filter(row => !isHiddenHere(row));
                // Descriptions share wording (a disclaimer mentions 保险 and
                // insurance), so they only count when no title, tag, category
                // or provider name matches.
                const byName = rows.filter(isNamed);
                return (byName.length ? byName : rows)
                    .slice(matchOffset, matchOffset + matchCount)
                    .map(this.mapFromDb);
            }

            // Apply pagination to traditional search
            const { data, error } = await qb
                .range(matchOffset, matchOffset + matchCount - 1);

            if (error) throw error;
            return (data || []).filter(row => !isHiddenHere(row)).map(this.mapFromDb);
        }
    }

    private namedCategories?: Promise<NamedCategory[]>;

    private getNamedCategories(): Promise<NamedCategory[]> {
        this.namedCategories ??= (async () => {
            const { data, error } = await supabase
                .from('ref_codes')
                .select('code_id, zh_name, en_name, extra_data')
                .eq('type', 'CATEGORY');
            if (error) throw error;
            return (data || []) as NamedCategory[];
        })().catch(error => {
            this.namedCategories = undefined; // try again next time
            throw error;
        });
        return this.namedCategories;
    }

    // For each word, the categories and providers whose name contains it.
    private async findNamed(words: string[], categories: NamedCategory[]) {
        const { data: providers, error } = await supabase
            .from('provider_profiles')
            .select('id, business_name_zh')
            .or(words.map(word => `business_name_zh.ilike.*${word}*`).join(','))
            .limit(100);
        if (error) throw error;
        return words.map(word => ({
            word,
            categoryIds: categories.filter(c => categoryHasChinese(c, word)).map(c => c.code_id),
            providerIds: providers.filter(p => p.business_name_zh?.includes(word)).map(p => p.id as string)
        }));
    }

    // The English version: a filter that also finds listings by category or
    // provider name (none if no name matches), and a check for listings that
    // match by more than their description.
    private async findNamedInEnglish(text: string, operator: 'plfts' | 'wfts', categories: NamedCategory[]) {
        const words = englishWords(text);
        if (!words.length) return {};

        // Letters and digits only, so they're safe inside the filter string.
        let qb = supabase.from('provider_profiles').select('id, business_name_zh, business_name_en');
        for (const word of words) qb = qb.or(`business_name_en.ilike.*${word}*,business_name_zh.ilike.*${word}*`);
        const { data, error } = await qb.limit(100);
        if (error) throw error;

        const providerIds: string[] = data
            .filter(p => nameHasEnglish(p.business_name_en, words) || nameHasEnglish(p.business_name_zh, words))
            .map(p => p.id);
        const categoryIds = categories.filter(c => categoryHasEnglish(c, words)).map(c => c.code_id);

        return {
            // englishWords() has ruled out quotes and backslashes in the text.
            filter: providerIds.length || categoryIds.length ? [
                `fts_doc.${operator}(simple)."${text}"`,
                ...(categoryIds.length ? [`category_id.in.(${categoryIds})`] : []),
                ...(providerIds.length ? [`provider_id.in.(${providerIds})`] : []),
            ].join(',') : undefined,
            isNamed: (row: NamedRow) =>
                nameHasEnglish([row.title_zh, row.title_en, ...(row.tags || [])].join(' '), words)
                || categoryIds.includes(row.category_id || '')
                || providerIds.includes(row.provider_id),
        };
    }

    async create(listing: Omit<ListingMaster, 'id' | 'createdAt' | 'updatedAt'>): Promise<ListingMaster> {
        // Embeddings are now handled server-side via Supabase Webhooks
        const dbRow = this.mapToDb(listing);

        const { data, error } = await supabase
            .from('listing_masters')
            .insert(dbRow)
            .select()
            .single();

        if (error) throw error;
        return this.mapFromDb(data);
    }

    async update(id: string, data: Partial<ListingMaster>): Promise<ListingMaster> {
        // Embeddings are now handled server-side via Supabase Webhooks
        const dbRow = this.mapToDb(data);

        const { data: updatedData, error } = await supabase
            .from('listing_masters')
            .update(dbRow)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        return this.mapFromDb(updatedData);
    }

    async delete(id: string): Promise<void> {
        const { error } = await supabase
            .from('listing_masters')
            .delete()
            .eq('id', id);

        if (error) throw error;
    }
}
