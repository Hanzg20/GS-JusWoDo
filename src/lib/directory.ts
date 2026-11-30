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
