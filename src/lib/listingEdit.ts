import { ListingItem, ListingMaster } from '@/types/domain';
import { FormData } from '@/types/listingFields';
import { browseNodeId, NODE_ALL } from '@/stores/configStore';

// The publish form only holds some of a listing's data. An edit used to
// rebuild the whole listing from it, which wiped everything else: category,
// tags, ratings, citywide coverage, the Mini Program flag, the other
// language, item status... These helpers change only what was edited.

export type ItemDraft = Omit<ListingItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };

/** Types whose form has the options-and-pricing list instead of one price. */
export const hasSkuEditor = (type: string, goodsTier?: string) =>
    type === 'SERVICE' || (type === 'GOODS' && goodsTier === 'PRODUCT');

const locationFieldFor = (type: string) =>
    type === 'SERVICE' ? 'serviceArea'
        : type === 'TASK' || type === 'EVENT' ? 'location'
            : 'pickupLocation';

const loadedTitle = (master: ListingMaster) => master.titleZh || master.titleEn || '';
const loadedDescription = (master: ListingMaster) => master.descriptionZh || master.descriptionEn || '';
const loadedPricingMode = (master: ListingMaster, items: ListingItem[]) =>
    master.attributes?.pricingMode || items[0]?.pricing.model || '';

const loadedNodeId = (master: ListingMaster) => master.nodeId || NODE_ALL;
const loadedLanguages = (master: ListingMaster): string[] => master.attributes?.languages || [];

/** The node_id for a "Show In" choice: none means all of Ottawa. */
export const toNodeId = (choice: string) => (browseNodeId(choice) ?? null) as ListingMaster['nodeId'];

/** Form answers to keep in metadata: all but those with a place of their own. */
export const toMetadata = (formData: FormData) => {
    const { categoryId, nodeId, languages, ...answers } = formData;
    return { ...answers, _formVersion: 'v2', _submittedAt: new Date().toISOString() };
};

const toSku = (item: ListingItem) => ({
    id: item.id,
    name: item.nameZh || item.nameEn,
    price: item.pricing.price.amount / 100,
    stock: item.attributes?.stock || 0,
    description: item.descriptionZh || item.descriptionEn || '',
});

/** What the form shows when editing. */
export const toFormData = (master: ListingMaster, items: ListingItem[]): FormData => {
    const first = items[0];
    const { fullAddress, coordinates } = master.location || {};
    const location = coordinates ? { ...coordinates, address: fullAddress || '' } : fullAddress || '';

    return {
        // Answers with no column of their own (cancellation policy etc.)
        ...master.metadata,
        ...first?.attributes,
        title: loadedTitle(master),
        description: loadedDescription(master),
        images: master.images,
        mediaUrl: master.mediaUrl || '',
        price: first ? (first.pricing.price.amount / 100).toString() : '0',
        pricingMode: loadedPricingMode(master, items),
        // Only this type's own location field, or an old value in another
        // one would win over an edit.
        pickupLocation: undefined,
        location: undefined,
        serviceArea: undefined,
        [locationFieldFor(master.type)]: location,
        skus: hasSkuEditor(master.type, master.attributes?.goodsTier) ? items.map(toSku) : undefined,
        // Only services have these fields.
        ...(master.type === 'SERVICE' ? {
            categoryId: master.categoryId || '',
            nodeId: loadedNodeId(master),
            languages: loadedLanguages(master),
        } : {}),
    } as FormData;
};

/** The listing fields an edit may change. Anything left out isn't touched. */
export const buildMasterUpdate = (
    master: ListingMaster,
    items: ListingItem[],
    formData: FormData,
    location: ListingMaster['location'],
): Partial<ListingMaster> => {
    const title = formData.title as string;
    const description = formData.description as string;
    const field = locationFieldFor(master.type);
    const locationChanged = !!formData[field]
        && JSON.stringify(formData[field]) !== JSON.stringify(toFormData(master, items)[field]);
    const pricingMode = formData.pricingMode as string;
    const isService = master.type === 'SERVICE';
    const languagesChanged = isService && !!formData.languages
        && JSON.stringify(formData.languages) !== JSON.stringify(loadedLanguages(master));

    return {
        ...(isService && formData.categoryId && formData.categoryId !== master.categoryId
            ? { categoryId: formData.categoryId } : {}),
        ...(isService && formData.nodeId && formData.nodeId !== loadedNodeId(master)
            ? { nodeId: toNodeId(formData.nodeId) } : {}),
        // New text goes in both languages so translate-listing redoes the
        // other one. Unchanged text keeps its existing translation.
        ...(title !== loadedTitle(master) ? { titleZh: title, titleEn: title } : {}),
        ...(description !== loadedDescription(master)
            ? { descriptionZh: description, descriptionEn: description } : {}),
        images: (formData.images as string[]) || [],
        ...((formData.mediaUrl || '') !== (master.mediaUrl || '')
            ? { mediaUrl: formData.mediaUrl as string } : {}),
        ...(locationChanged ? { location } : {}),
        attributes: {
            ...master.attributes,
            ...(pricingMode && pricingMode !== loadedPricingMode(master, items) ? { pricingMode } : {}),
            ...(languagesChanged ? { languages: formData.languages } : {}),
        },
        metadata: {
            ...master.metadata,
            ...toMetadata(formData),
        },
    };
};

/** The listing's items after an edit. Those with an id are existing ones. */
export const buildItemUpdates = (
    master: ListingMaster,
    items: ListingItem[],
    formData: FormData,
    newItem: (sku: ReturnType<typeof toSku>) => ItemDraft,
): ItemDraft[] => {
    const images = (formData.images as string[]) || [];
    const pricingMode = formData.pricingMode as string;
    const modeChanged = !!pricingMode && pricingMode !== loadedPricingMode(master, items);

    const update = (item: ListingItem, price: number): ItemDraft => {
        const amount = Math.round((price || 0) * 100);
        return {
            ...item,
            images,
            pricing: {
                ...item.pricing,
                ...(modeChanged ? { model: pricingMode as ListingItem['pricing']['model'] } : {}),
                price: { ...item.pricing.price, amount, formatted: `$${(amount / 100).toFixed(2)}` },
            },
        };
    };

    if (hasSkuEditor(master.type, master.attributes?.goodsTier)) {
        const skus = (formData.skus as unknown as ReturnType<typeof toSku>[]) || [];
        return skus.map(sku => {
            const item = items.find(i => i.id === sku.id);
            if (!item) return newItem(sku);
            const loaded = toSku(item);
            return {
                ...update(item, Number(sku.price)),
                ...(sku.name !== loaded.name ? { nameZh: sku.name, nameEn: sku.name } : {}),
                ...((sku.description || '') !== loaded.description
                    ? { descriptionZh: sku.description, descriptionEn: sku.description } : {}),
                attributes: {
                    ...item.attributes,
                    ...(Number(sku.stock) !== Number(loaded.stock) ? { stock: Number(sku.stock) || 0 } : {}),
                },
            };
        });
    }

    // One price in the form: it belongs to the first item.
    return items.map((item, index) => index > 0 ? item : {
        ...update(item, parseFloat(formData.price as string)),
        ...(formData.description !== loadedDescription(master) ? {
            descriptionZh: formData.description as string,
            descriptionEn: formData.description as string,
        } : {}),
        attributes: {
            ...item.attributes,
            ...(formData.condition ? { condition: formData.condition } : {}),
        },
    });
};
