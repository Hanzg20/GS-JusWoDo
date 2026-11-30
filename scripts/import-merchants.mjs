#!/usr/bin/env node
/**
 * Imports reviewed merchants as REGULAR providers + SERVICE listings, so the
 * existing pages and provider back office handle them with no special UI.
 * Holds no merchant data; that stays in a private folder outside the repo.
 *
 *   node scripts/import-merchants.mjs <folder>                preview (writes nothing)
 *   node scripts/import-merchants.mjs <folder> --apply        import and publish
 *   node scripts/import-merchants.mjs <folder> --covers        switch live listings to the folder's new images
 *   node scripts/import-merchants.mjs <folder> --hide s12     take one merchant offline
 *   node scripts/import-merchants.mjs <folder> --hide all     take every imported merchant offline
 *
 * Asks for the Supabase service_role / secret key with hidden input. The key
 * is never saved, logged, or accepted as an argument.
 *
 * Safety:
 * - Only imports merchants still published in directory_entries and still
 *   cleared (consent + credentials) in merchant_import_candidates.
 * - Everything is created hidden (DRAFT / INACTIVE), checked, then published.
 * - Safe to re-run: finished merchants are never touched again, so their own
 *   later edits (or a --hide) are kept.
 * - Never sets a phone number on the accounts: notify-offline-message would
 *   start texting merchants who haven't taken their account over yet.
 */
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const SOURCE = 'dinner2026';
const URL = process.env.JWD_IMPORT_TEST_URL || 'https://fvjgmydkxklqclcyhuvl.supabase.co';
const isTest = /^http:\/\/127\.0\.0\.1:\d+$/.test(URL);
if (process.env.JWD_IMPORT_TEST_URL && !isTest) throw new Error('JWD_IMPORT_TEST_URL must be a local test server');

const [folder, mode = '--preview', hideKey] = process.argv.slice(2);
if (!folder || !['--preview', '--apply', '--covers', '--hide'].includes(mode) || (mode === '--hide' && !hideKey)) {
    console.error('用法：node scripts/import-merchants.mjs <资料文件夹> [--apply | --covers | --hide <编号|all>]');
    process.exit(1);
}

const { categories, merchants } = JSON.parse(fs.readFileSync(path.join(folder, 'merchants.json'), 'utf8'));

/** Same id every run, so a re-run finds what an earlier one created. */
const stableId = (kind, key) => {
    const h = createHash('sha1').update(`${SOURCE}:${kind}:${key}`).digest('hex');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const ids = (m) => ({ provider: stableId('provider', m.key), listing: stableId('listing', m.key), item: stableId('item', m.key) });

const askHidden = (question) => new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) return reject(new Error('请在普通的 PowerShell 窗口里运行，才能隐藏输入密钥'));
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (text) => { if (text.includes(question)) process.stdout.write(question); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer.trim()); });
});

const key = isTest ? 'test-key' : await askHidden('请粘贴 Supabase 的 service_role（或 secret）密钥，输入时不会显示，按回车继续：');
if (!key) { console.error('没有输入密钥'); process.exit(1); }
const db = createClient(URL, key, { auth: { persistSession: false, autoRefreshToken: false } });

const must = async (label, promise) => {
    const { data, error } = await promise;
    if (error) throw new Error(`${label}：${error.message}`);
    return data;
};

const listImportedUsers = async () => {
    const found = [];
    for (let page = 1; ; page++) {
        const { users } = await must('读取账号', db.auth.admin.listUsers({ page, perPage: 200 }));
        found.push(...users);
        if (users.length < 200) return found;
    }
};

const uploadPublic = async (bucket, dest, file) => {
    const body = fs.readFileSync(path.join(folder, '图片', file));
    await must(`上传图片 ${file}`, db.storage.from(bucket).upload(dest, body, { contentType: 'image/jpeg', upsert: true }));
    return db.storage.from(bucket).getPublicUrl(dest).data.publicUrl;
};

const hide = async () => {
    const targets = hideKey === 'all' ? merchants : merchants.filter(m => m.key === hideKey);
    if (!targets.length) throw new Error(`没有编号为 ${hideKey} 的商家`);
    for (const m of targets) {
        const { provider, listing } = ids(m);
        const changed = await must(`下架 ${m.name_zh}`, db.from('listing_masters').update({ status: 'ARCHIVED' }).eq('id', listing).select('id'));
        await must(`停用 ${m.name_zh}`, db.from('provider_profiles').update({ status: 'INACTIVE' }).eq('id', provider).select('id'));
        console.log(changed.length ? `已下架：${m.name_zh}` : `没有找到（可能还没导入）：${m.name_zh}`);
    }
};

/** Read-only. Returns what would be imported; throws if anything looks wrong. */
const plan = async () => {
    const project = await must('核对项目', db.from('provider_profiles').select('id').eq('id', '79c4bfa8-0161-4c7e-9a3c-28683d6494d1'));
    if (project.length !== 1) throw new Error('这不是渥帮的数据库，或者密钥没有权限，已停止');

    const entries = await must('读取名录', db.from('directory_entries').select('source_key, status, claimed_provider_id'));
    const reviews = await must('读取审核结果', db.from('merchant_import_candidates').select('source_key, consent_status, credential_status'));
    const existing = await must('读取已导入的服务', db.from('listing_masters').select('id, status, metadata').in('id', merchants.map(m => ids(m).listing)));
    const providers = await must('读取已导入的服务者', db.from('provider_profiles').select('id, user_id').in('id', merchants.map(m => ids(m).provider)));
    const parents = await must('读取分类', db.from('ref_codes').select('code_id, parent_id, zh_name'));
    const users = await listImportedUsers();

    const refs = new Map(parents.map(r => [r.code_id, r]));
    for (const c of categories) {
        if (!refs.has(c.parent_id)) throw new Error(`找不到上级分类 ${c.parent_id}`);
        const taken = refs.get(c.code_id);
        if (taken && (taken.parent_id !== c.parent_id || taken.zh_name !== c.zh_name)) {
            throw new Error(`分类编号 ${c.code_id} 已经被“${taken.zh_name}”占用`);
        }
    }
    const newIds = new Set(categories.map(c => c.code_id));
    const todo = [], skipped = [];
    for (const m of merchants) {
        if (!refs.has(m.category_id) && !newIds.has(m.category_id)) throw new Error(`${m.name_zh}：找不到分类 ${m.category_id}`);
        if (m.node_id && !refs.has(m.node_id)) throw new Error(`${m.name_zh}：找不到社区 ${m.node_id}`);
        for (const file of [...m.images, m.avatar]) {
            if (!fs.existsSync(path.join(folder, '图片', file))) throw new Error(`${m.name_zh}：缺少图片 ${file}`);
        }

        const listing = existing.find(l => l.id === ids(m).listing);
        // Finished earlier (even if hidden or edited since): leave it alone.
        if (listing && listing.metadata?.importPending !== true) { skipped.push([m, '之前已导入']); continue; }
        const entry = entries.find(e => e.source_key === m.source_key);
        if (entry?.claimed_provider_id) { skipped.push([m, '商家已认领，需要单独处理']); continue; }
        const review = reviews.find(r => r.source_key === m.source_key);
        if (review?.consent_status !== 'GRANTED' || !['VERIFIED', 'NOT_REQUIRED'].includes(review?.credential_status)) {
            skipped.push([m, '同意或资质状态未通过']); continue;
        }
        // A half-finished earlier run may already be past the directory check.
        if (entry?.status !== 'PUBLISHED' && !listing) { skipped.push([m, '已在名录下架']); continue; }

        const user = users.find(u => u.email === m.email);
        if (user && (user.app_metadata?.import_source !== SOURCE || user.app_metadata?.import_key !== m.key)) {
            throw new Error(`${m.email} 已经被其他账号使用，已停止`);
        }
        const provider = providers.find(p => p.id === ids(m).provider);
        if (provider && provider.user_id !== user?.id) throw new Error(`${m.name_zh}：服务者绑定的账号不一致，已停止`);
        todo.push({ m, user });
    }
    return { todo, skipped, missingCategories: categories.filter(c => !refs.has(c.code_id)) };
};

/**
 * Switches listings from `previous_images` to `images`. Skips any listing
 * whose images aren't the imported ones (the merchant changed them). New
 * covers have new file names, so no cached old image is shown.
 */
const updateCovers = async () => {
    const project = await must('核对项目', db.from('provider_profiles').select('id').eq('id', '79c4bfa8-0161-4c7e-9a3c-28683d6494d1'));
    if (project.length !== 1) throw new Error('这不是渥帮的数据库，或者密钥没有权限，已停止');

    const changed = merchants.filter(m => m.previous_images);
    const listings = await must('读取服务', db.from('listing_masters').select('id, images').in('id', changed.map(m => ids(m).listing)));
    const items = await must('读取报价项', db.from('listing_items').select('id, images').in('id', changed.map(m => ids(m).item)));
    const urlOf = (file) => db.storage.from('listing-media').getPublicUrl(`merchants/${file}`).data.publicUrl;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

    const todo = [];
    for (const m of changed) {
        const before = m.previous_images.map(urlOf), after = m.images.map(urlOf);
        const listing = listings.find(l => l.id === ids(m).listing);
        if (!listing) console.log(`  跳过 ${m.name_zh}：还没导入`);
        else if (same(listing.images, after)) console.log(`  跳过 ${m.name_zh}：已经是新封面`);
        else if (!same(listing.images, before)) console.log(`  跳过 ${m.name_zh}：图片已被修改过，保留现有图片`);
        else todo.push({ m, before, after });
    }

    console.log(`
将更新 ${todo.length} 家的封面`);
    // Every image must be reachable before any listing points to it.
    for (const { m, after } of todo) {
        for (const file of m.images.filter(f => !m.previous_images.includes(f))) await uploadPublic('listing-media', `merchants/${file}`, file);
        for (const url of after) {
            const res = await fetch(url, { method: 'HEAD' });
            if (!res.ok) throw new Error(`${m.name_zh}：图片打不开（${res.status}），没有更新任何服务`);
        }
    }
    for (const { m, before, after } of todo) {
        // The listing goes last: a re-run uses it to tell whether this merchant is done.
        if (same(items.find(i => i.id === ids(m).item)?.images, before)) {
            await must(`更新报价项 ${m.name_zh}`, db.from('listing_items').update({ images: after }).eq('id', ids(m).item).select('id'));
        }
        const done = await must(`更新封面 ${m.name_zh}`, db.from('listing_masters').update({ images: after }).eq('id', ids(m).listing).select('id'));
        if (done.length !== 1) throw new Error(`${m.name_zh}：封面更新失败`);
        console.log(`  ✓ ${m.name_zh}`);
    }
    console.log(`已更新 ${todo.length} 家的封面`);
};

const importHidden = async ({ m, user }) => {
    const { provider, listing, item } = ids(m);
    const account = user || (await must(`创建账号 ${m.name_zh}`, db.auth.admin.createUser({
        email: m.email,
        email_confirm: true, // No password: nobody can log in until it's handed over.
        user_metadata: { full_name: m.name_zh, ...(m.node_id ? { nodeId: m.node_id } : {}) },
        app_metadata: { import_source: SOURCE, import_key: m.key },
    }))).user;

    const avatar = await uploadPublic('avatars', `providers/${account.id}/avatar.jpg`, m.avatar);
    const images = [];
    for (const file of m.images) images.push(await uploadPublic('listing-media', `merchants/${file}`, file));

    const coords = `SRID=4326;POINT(${m.lng} ${m.lat})`;
    await must(`创建服务者 ${m.name_zh}`, db.from('provider_profiles').upsert({
        id: provider, user_id: account.id,
        business_name_zh: m.name_zh, business_name_en: m.name_en,
        description_zh: m.about_zh, description_en: m.about_en,
        // Checked by JWD staff for listing here; not a platform verification.
        identity: 'MERCHANT', is_verified: false, verification_level: 1,
        location_address: m.area, location_coords: coords, service_radius_km: 40,
        status: 'INACTIVE',
    }).select('id'));

    // Same changes as upgradeToProvider() in providerStore.ts.
    const profile = await must(`更新账号资料 ${m.name_zh}`, db.from('user_profiles').update({
        name: m.name_zh, avatar, provider_profile_id: provider, roles: ['BUYER', 'PROVIDER'],
    }).eq('id', account.id).select('id'));
    if (profile.length !== 1) throw new Error(`${m.name_zh}：没有生成账号资料`);

    await must(`创建服务 ${m.name_zh}`, db.from('listing_masters').upsert({
        id: listing, provider_id: provider, type: 'SERVICE', status: 'DRAFT',
        title_zh: m.title_zh, title_en: m.title_en,
        description_zh: m.description_zh, description_en: m.description_en,
        category_id: m.category_id, node_id: m.node_id, images,
        // Names as tags, so searching for the merchant finds the listing.
        tags: [...new Set([m.name_zh, m.name_en])],
        location_address: m.address, latitude: m.lat, longitude: m.lng, location_coords: coords,
        rating: 0, review_count: 0,
        attributes: { pricingMode: 'QUOTE', hideInMiniProgram: true },
        metadata: { importSource: SOURCE, importKey: m.key, importPending: true },
    }).select('id'));

    await must(`创建报价项 ${m.name_zh}`, db.from('listing_items').upsert({
        id: item, master_id: listing, name_zh: m.title_zh, name_en: m.title_en,
        pricing_model: 'QUOTE', price_amount: 0, price_currency: 'CAD', price_unit: 'job',
        pricing: { model: 'QUOTE', price: { amount: 0, currency: 'CAD', formatted: '$0.00' }, unit: 'job' },
        images, status: 'AVAILABLE',
    }).select('id'));
};

/** Reads everything back before anything becomes public. */
const verify = async (todo) => {
    const want = todo.map(t => ids(t.m));
    const p = await must('核对服务者', db.from('provider_profiles').select('id, user_id, status').in('id', want.map(w => w.provider)));
    const l = await must('核对服务', db.from('listing_masters').select('id, provider_id, status, images, attributes').in('id', want.map(w => w.listing)));
    const i = await must('核对报价项', db.from('listing_items').select('id, master_id').in('id', want.map(w => w.item)));
    const u = await must('核对账号资料', db.from('user_profiles').select('id, provider_profile_id').in('id', p.map(x => x.user_id)));
    const problems = [];
    for (const { m } of todo) {
        const w = ids(m);
        const provider = p.find(x => x.id === w.provider), listing = l.find(x => x.id === w.listing);
        if (!provider || provider.status !== 'INACTIVE') problems.push(`${m.name_zh}：服务者`);
        if (!u.some(x => x.id === provider?.user_id && x.provider_profile_id === w.provider)) problems.push(`${m.name_zh}：账号资料`);
        if (!listing || listing.status !== 'DRAFT' || listing.provider_id !== w.provider
            || listing.images?.length !== m.images.length || listing.attributes?.hideInMiniProgram !== true) problems.push(`${m.name_zh}：服务`);
        if (!i.some(x => x.id === w.item && x.master_id === w.listing)) problems.push(`${m.name_zh}：报价项`);
        for (const url of listing?.images || []) {
            const res = await fetch(url, { method: 'HEAD' });
            if (!res.ok) problems.push(`${m.name_zh}：图片打不开（${res.status}）`);
        }
    }
    return problems;
};

const publish = async ({ m }) => {
    const { provider, listing } = ids(m);
    await must(`启用服务者 ${m.name_zh}`, db.from('provider_profiles').update({ status: 'ACTIVE' }).eq('id', provider).select('id'));
    const done = await must(`发布服务 ${m.name_zh}`, db.from('listing_masters').update({
        status: 'PUBLISHED', metadata: { importSource: SOURCE, importKey: m.key },
    }).eq('id', listing).select('id'));
    if (done.length !== 1) throw new Error(`${m.name_zh}：发布失败`);
    // The old standalone directory no longer shows it.
    await must(`关闭旧名录 ${m.name_zh}`, db.from('directory_entries').update({ status: 'HIDDEN' }).eq('source_key', m.source_key).select('id'));
};

try {
    if (mode === '--hide') {
        await hide();
    } else if (mode === '--covers') {
        await updateCovers();
    } else {
        const { todo, skipped, missingCategories } = await plan();
        console.log(`\n将导入 ${todo.length} 家，跳过 ${skipped.length} 家，新增 ${missingCategories.length} 个分类`);
        for (const { m, user } of todo) console.log(`  ${m.key.padEnd(5)} ${m.name_zh} ｜ ${m.title_zh} ｜ ${m.images.length} 张图${user ? ' ｜ 接着上次继续' : ''}`);
        for (const [m, why] of skipped) console.log(`  跳过 ${m.key.padEnd(5)} ${m.name_zh}：${why}`);

        if (mode === '--preview') {
            console.log('\n这是预览，没有改动任何内容。确认后加 --apply 再运行。');
        } else if (todo.length) {
            if (missingCategories.length) {
                await must('新增分类', db.from('ref_codes').insert(missingCategories.map((c, n) => ({
                    ...c, type: 'CATEGORY', extra_data: {}, sort_order: 20 + n, is_active: true,
                }))).select('code_id'));
            }
            console.log('\n第 1 步：全部存为草稿（访客看不到这些服务）');
            for (const t of todo) { await importHidden(t); console.log(`  ✓ ${t.m.name_zh}`); }

            console.log('第 2 步：核对');
            const problems = await verify(todo);
            if (problems.length) {
                console.error(`发现 ${problems.length} 个问题，没有发布任何服务：\n  ${problems.join('\n  ')}`);
                process.exitCode = 1;
            } else {
                console.log('  ✓ 全部正确\n第 3 步：发布');
                for (const t of todo) await publish(t);
                console.log(`  ✓ 已发布 ${todo.length} 家`);
            }
        }
    }
} catch (error) {
    console.error(`\n已停止：${error.message}`);
    if (mode === '--apply' || mode === '--covers') console.error('问题解决后可以用同一条命令重新运行，会接着处理没完成的商家。');
    process.exitCode = 1;
}
