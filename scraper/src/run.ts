// Entry point. `daily` = full refresh of everything. `search` = on-demand scrape for one keyword.
import { generateAlerts, sendAlerts } from './alerts.ts';
import { launch } from './browser.ts';
import { ensureSchema, pool, q } from './db.ts';
import { saveAds, saveCCProducts, saveHashtags, saveShopProduct, upsertSnapshot } from './ingest.ts';
import { searchMetaAds } from './metaAds.ts';
import { scoreProducts } from './score.ts';
import { scrapeHashtags, scrapeTopAds, scrapeTopProducts } from './tiktokCC.ts';
import { discoverShop, scrapeShopProduct } from './tiktokShop.ts';
import { keywordFromName, log, logLines, sleep } from './util.ts';

const mode = (process.env.MODE || process.argv[2] || 'daily') === 'search' ? 'search' : 'daily';
const keyword = (process.env.KEYWORD || process.argv[3] || '').trim();
const MAX_PRODUCT_KEYWORDS = Number(process.env.MAX_PRODUCT_KEYWORDS ?? 10);
const MAX_SHOP_TRACKED = Number(process.env.MAX_SHOP_TRACKED ?? 40);

const summary: Record<string, number | string> = {};
let failures = 0;
let successes = 0;

async function step(name: string, fn: () => Promise<void>) {
  log(`▶ ${name}`);
  try {
    await fn();
    successes++;
  } catch (e) {
    failures++;
    log(`✖ ${name} failed: ${String((e as Error)?.stack ?? e).slice(0, 400)}`);
  }
}

async function main() {
  if (mode === 'search' && !keyword) throw new Error('search mode needs a KEYWORD');
  await ensureSchema();
  const [run] = await q<{ id: number }>(`insert into scrape_runs (mode, keyword) values ($1,$2) returning id`, [mode, keyword || null]);
  log(`Run #${run.id} (${mode}${keyword ? `: "${keyword}"` : ''})`);

  const { browser, context } = await launch();
  try {
    if (mode === 'daily') {
      await step('TikTok Creative Center: top products', async () => {
        const items = await scrapeTopProducts(context);
        await saveCCProducts(items);
        summary.cc_products = items.length;
      });

      await step('TikTok Creative Center: top ads', async () => {
        const ads = await scrapeTopAds(context);
        summary.cc_ads_new = await saveAds('tt_cc', ads, null, null);
        summary.cc_ads = ads.length;
      });

      await step('TikTok Creative Center: trending hashtags', async () => {
        const tags = await scrapeHashtags(context);
        await saveHashtags(tags);
        summary.hashtags = tags.length;
      });

      await step('TikTok Shop: tracked products', async () => {
        const tracked = await q<{ url: string }>(
          `select url from products where source = 'tt_shop' and url is not null and (tracked or last_seen > now() - interval '7 days')
           order by tracked desc, score desc nulls last limit $1`,
          [MAX_SHOP_TRACKED],
        );
        let ok = 0;
        for (const t of tracked) {
          const p = await scrapeShopProduct(context, t.url).catch(() => null);
          if (p) {
            await saveShopProduct(p);
            ok++;
          }
          await sleep(1500);
        }
        summary.shop_tracked = `${ok}/${tracked.length}`;
      });

      await step('TikTok Shop: discover listings for watched keywords', async () => {
        const kws = (await q<{ keyword: string }>(`select keyword from watch_keywords order by created_at desc limit 5`)).map((r) => r.keyword);
        let found = 0;
        for (const kw of kws) {
          for (const p of await discoverShop(context, kw).catch(() => [])) {
            if (p.name) {
              await saveShopProduct(p);
              found++;
            }
          }
        }
        summary.shop_discovered = found;
      });

      await step('Meta Ad Library: ads for top products + watched keywords', async () => {
        const products = await q<{ id: number; name: string }>(
          `select id, name from products where name <> 'Pending first scrape' and (tracked or last_seen > now() - interval '3 days')
           order by tracked desc, score desc nulls last, last_seen desc limit $1`,
          [MAX_PRODUCT_KEYWORDS],
        );
        let newAds = 0;
        for (const p of products) {
          const kw = keywordFromName(p.name);
          if (!kw) continue;
          const ads = await searchMetaAds(context, kw);
          newAds += await saveAds('meta', ads, kw, p.id);
          await upsertSnapshot(p.id, { ad_count: ads.filter((a) => a.active).length });
          await sleep(2000);
        }
        const kws = (await q<{ keyword: string }>(`select keyword from watch_keywords order by created_at desc limit 10`)).map((r) => r.keyword);
        for (const kw of kws) {
          newAds += await saveAds('meta', await searchMetaAds(context, kw), kw, null);
          await sleep(2000);
        }
        summary.meta_ads_new = newAds;
      });
    } else {
      await step(`Meta Ad Library: "${keyword}"`, async () => {
        const ads = await searchMetaAds(context, keyword, 8);
        summary.meta_ads = ads.length;
        summary.meta_ads_new = await saveAds('meta', ads, keyword, null);
      });
      await step(`TikTok Shop: "${keyword}"`, async () => {
        const found = await discoverShop(context, keyword, 20);
        for (const p of found) if (p.name) await saveShopProduct(p);
        summary.shop_discovered = found.length;
      });
    }

    await step('Score products', scoreProducts);
    await step('Alerts', async () => {
      await generateAlerts(mode === 'search' ? keyword : null);
      await sendAlerts();
    });
  } finally {
    await browser.close().catch(() => {});
    const status = failures === 0 ? 'ok' : successes > 2 ? 'partial' : 'failed';
    log(`Done: ${status}`, summary);
    await q(`update scrape_runs set status = $2, finished_at = now(), summary = $3, log = $4 where id = $1`, [
      run.id,
      status,
      JSON.stringify(summary),
      logLines.join('\n').slice(-20000),
    ]);
    await pool.end();
  }
}

main().catch(async (e) => {
  console.error(e);
  await pool.end().catch(() => {});
  process.exit(1);
});
