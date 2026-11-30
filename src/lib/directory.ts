import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { isWeChatMiniProgramWebview } from "@/lib/wechatShare";

// 商家名录 — see supabase/migrations/20261130_merchant_directory.sql for why
// these aren't provider_profiles rows and how publishing is gated.

export interface DirectoryContact {
    phones?: string[];
    emails?: string[];
    websites?: string[];
    wechat_ids?: string[];
    addresses?: string[];
}

export interface DirectoryEntry {
    id: string;
    source_key: string;
    kind: 'MERCHANT' | 'PROFESSIONAL' | 'COMMUNITY';
    category: string;
    name_zh: string;
    name_en: string | null;
    contact_person: string | null;
    services_zh: string | null;
    services_en: string | null;
    contact: DirectoryContact;
    images: string[];
    status: 'PUBLISHED' | 'HIDDEN';
    claimed_provider_id: string | null;
}

export const DIRECTORY_CATEGORIES = [
    { id: 'HOME', zh: '家装维修', en: 'Home & Renovation' },
    { id: 'REAL_ESTATE', zh: '房产', en: 'Real Estate' },
    { id: 'LEGAL', zh: '法律移民', en: 'Legal & Immigration' },
    { id: 'FINANCE', zh: '贷款财税', en: 'Mortgage, Finance & Tax' },
    { id: 'INSURANCE', zh: '保险', en: 'Insurance' },
    { id: 'WELLNESS', zh: '健康美业', en: 'Health & Beauty' },
    { id: 'EDUCATION', zh: '课程活动', en: 'Classes & Events' },
    { id: 'LIFE', zh: '生活社区', en: 'Life & Community' },
];

export const DIRECTORY_COLUMNS =
    'id, source_key, kind, category, name_zh, name_en, contact_person, services_zh, services_en, contact, images, status, claimed_provider_id';

export const DIRECTORY_IMAGE_BUCKET = 'directory-images';

/**
 * Object name → 1-hour signed URL. The bucket is private so an unpublished
 * merchant's photos can't be fetched; names that aren't uploaded yet (or
 * that this visitor may not see) are simply left out.
 */
export const getDirectoryImageUrls = async (names: string[]): Promise<Record<string, string>> => {
    if (names.length === 0) return {};
    const { data, error } = await supabase.storage.from(DIRECTORY_IMAGE_BUCKET).createSignedUrls(names, 3600);
    if (error) {
        console.error('Failed to load directory images:', error);
        return {};
    }
    return Object.fromEntries((data || []).filter(d => d.path && d.signedUrl && !d.error).map(d => [d.path, d.signedUrl]));
};

/**
 * Picks entries for the homepage: the order changes daily (same for everyone
 * that day) and takes one per category in turn, so no merchant or industry
 * owns the top spots. Position is never for sale.
 */
export const pickDailyEntries = <T extends { id: string; category: string }>(
    entries: T[],
    count: number,
    day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })
): T[] => {
    // FNV-1a with a final mix: small, stable, and well spread for similar ids.
    const score = (text: string) => {
        let h = 0x811c9dc5;
        for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
        h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
        return (h ^ (h >>> 13)) >>> 0;
    };
    const byCategory = new Map<string, T[]>();
    [...entries]
        .sort((a, b) => score(day + a.id) - score(day + b.id))
        .forEach(entry => byCategory.set(entry.category, [...(byCategory.get(entry.category) || []), entry]));

    const groups = [...byCategory.values()];
    const picked: T[] = [];
    for (let round = 0; picked.length < Math.min(count, entries.length); round++) {
        for (const group of groups) {
            if (group[round] && picked.length < count) picked.push(group[round]);
        }
    }
    return picked;
};

/** "613-555-0100 (English)" → "tel:6135550100" */
export const phoneHref = (phone: string) => `tel:${phone.split('(')[0].replace(/[^\d+]/g, '')}`;

/** Only ever returns an http(s) URL, so stored data can't produce a javascript: link. */
export const websiteHref = (site: string): string | null => {
    try {
        const url = new URL(/^https?:\/\//i.test(site) ? site : `https://${site}`);
        return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
    } catch {
        return null;
    }
};

/**
 * Whether to show links to the directory. False inside the Mini Program
 * (legal/finance/medical listings may need extra WeChat categories), and
 * until at least one entry is published, so nobody lands on an empty page.
 */
export const useDirectoryAvailable = (enabled: boolean) => {
    const [available, setAvailable] = useState(false);

    useEffect(() => {
        if (!enabled || isWeChatMiniProgramWebview()) return;
        let cancelled = false;
        supabase
            .from('directory_entries')
            .select('id')
            .eq('status', 'PUBLISHED')
            .limit(1)
            .then(({ data, error }) => {
                if (!cancelled) setAvailable(!error && !!data?.length);
            });
        return () => { cancelled = true; };
    }, [enabled]);

    return enabled && available && !isWeChatMiniProgramWebview();
};
