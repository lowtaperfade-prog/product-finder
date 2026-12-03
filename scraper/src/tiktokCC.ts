/* eslint-disable @typescript-eslint/no-explicit-any */
// TikTok Creative Center (public, no login). We open the real pages and record the JSON the
// page itself fetches from `creative_radar_api`, so we never have to forge TikTok's request signatures.
import type { BrowserContext, Page } from 'playwright';
import { collectJson, dismissPopups, safeGoto, withPage } from './browser.ts';
import { firstUrl, log, parseCount, parseNum, pick, slug, str, walk } from './util.ts';

const BASE = 'https://ads.tiktok.com/business/creativecenter';
const Q = 'region=US&period=7';

const PAGES = {
  products: [`${BASE}/top-products/pc/en?${Q}`, `${BASE}/inspiration/top-products/pc/en?${Q}`],
  ads: [`${BASE}/inspiration/topads/pc/en?${Q}`, `${BASE}/topads/pc/en?${Q}`],
  hashtags: [`${BASE}/inspiration/popular/hashtag/pc/en?${Q}`],
};

export type CCProduct = {
  externalId: string;
  name: string;
  category: string | null;
  imageUrl: string | null;
  popularity: number | null;
  ctr: number | null;
  cvr: number | null;
  cpa: number | null;
  postCount: number | null;
  engagement: number | null;
};

export type CCAd = {
  externalId: string;
  title: string | null;
  advertiser: string | null;
  industry: string | null;
  likes: number | null;
  ctr: number | null;
  coverUrl: string | null;
  videoUrl: string | null;
  landingUrl: string | null;
  raw: Record<string, unknown>;
};

export type CCHashtag = {
  name: string;
  industry: string | null;
  rank: number | null;
  posts: number | null;
  views: number | null;
  rankChange: number | null;
};

async function loadMore(page: Page, rounds: number) {
  for (let i = 0; i < rounds; i++) {
    const more = page.getByText(/^(view more|load more)$/i).first();
    if (await more.isVisible().catch(() => false)) {
      await more.click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(3500);
    } else {
      await page.mouse.wheel(0, 5000);
      await page.waitForTimeout(1800);
    }
  }
}

/** Find every array in the captured JSON whose items look like the records we want. */
function collectItems(docs: any[], isItem: (o: any) => boolean): any[] {
  const out: any[] = [];
  walk(docs, (n) => {
    if (Array.isArray(n) && n.length && n.filter((x) => x && typeof x === 'object' && isItem(x)).length >= Math.ceil(n.length / 2)) {
      for (const x of n) if (x && typeof x === 'object' && isItem(x)) out.push(x);
    }
  });
  return out;
}

async function capture(context: BrowserContext, urls: string[], apiHint: RegExp, isItem: (o: any) => boolean, rounds = 3) {
  for (const url of urls) {
    const items = await withPage(context, async (page) => {
      const docs = collectJson(page, (u) => u.includes('creative_radar_api') && apiHint.test(u));
      if (!(await safeGoto(page, url))) return [];
      await page.waitForTimeout(6000);
      await dismissPopups(page);
      await loadMore(page, rounds);
      await page.waitForTimeout(1500);
      return collectItems(docs, isItem);
    });
    if (items.length) {
      log(`  ${url.split('/creativecenter')[1]} -> ${items.length} items`);
      return items;
    }
    log(`  no data from ${url}`);
  }
  return [];
}

/** CTR/CVR sometimes arrive as fractions (0.012) and sometimes as percents (1.2). Store as percent. */
function pct(v: any): number | null {
  const n = parseNum(v);
  if (n === null) return null;
  return n > 0 && n < 0.2 ? n * 100 : n;
}

export async function scrapeTopProducts(context: BrowserContext): Promise<CCProduct[]> {
  const raw = await capture(
    context,
    PAGES.products,
    /product/i,
    (o) => Boolean(pick(o, ['url_title', 'product_name', 'title', 'first_ecom_category.label'])) && ['ctr', 'cvr', 'cpa', 'impression', 'post', 'cost', 'popularity'].some((k) => k in o),
  );
  const seen = new Set<string>();
  const out: CCProduct[] = [];
  for (const o of raw) {
    const name = str(pick(o, ['url_title', 'product_name', 'title', 'first_ecom_category.label', 'first_ecom_category.value']));
    if (!name) continue;
    const externalId = String(pick(o, ['id', 'product_id', 'ecom_category_id']) ?? slug(name));
    if (seen.has(externalId)) continue;
    seen.add(externalId);
    out.push({
      externalId,
      name,
      category: str(pick(o, ['first_ecom_category.value', 'first_ecom_category.label', 'category_name', 'industry'])),
      imageUrl: firstUrl(pick(o, ['cover_url', 'image_url', 'cover', 'img_url'])),
      popularity: parseNum(pick(o, ['impression', 'popularity', 'play_cnt', 'cost'])),
      ctr: pct(pick(o, ['ctr'])),
      cvr: pct(pick(o, ['cvr'])),
      cpa: parseNum(pick(o, ['cpa'])),
      postCount: parseCount(pick(o, ['post', 'post_cnt', 'video_cnt'])),
      engagement: parseCount(pick(o, ['like', 'likes', 'engagement'])),
    });
  }
  return out;
}

export async function scrapeTopAds(context: BrowserContext): Promise<CCAd[]> {
  const raw = await capture(context, PAGES.ads, /top_?ads/i, (o) => Boolean(o.ad_title !== undefined || (o.video_info && (o.id || o.material_id))));
  const seen = new Set<string>();
  const out: CCAd[] = [];
  for (const o of raw) {
    const id = pick(o, ['id', 'material_id', 'video_info.vid']);
    if (!id || seen.has(String(id))) continue;
    seen.add(String(id));
    out.push({
      externalId: String(id),
      title: str(pick(o, ['ad_title', 'title'])),
      advertiser: str(pick(o, ['brand_name', 'advertiser_name'])),
      industry: str(pick(o, ['industry_key', 'industry'])),
      likes: parseCount(pick(o, ['like', 'likes'])),
      ctr: pct(pick(o, ['ctr'])),
      coverUrl: firstUrl(pick(o, ['video_info.cover', 'cover', 'cover_url'])),
      videoUrl: firstUrl(pick(o, ['video_info.video_url', 'video_url'])),
      landingUrl: str(pick(o, ['landing_page', 'landing_url'])),
      raw: { cost: o.cost ?? null, objective: o.objective_key ?? null, duration: o.video_info?.duration ?? null },
    });
  }
  return out;
}

export async function scrapeHashtags(context: BrowserContext): Promise<CCHashtag[]> {
  const raw = await capture(context, PAGES.hashtags, /hashtag/i, (o) => typeof o.hashtag_name === 'string', 4);
  const seen = new Set<string>();
  const out: CCHashtag[] = [];
  for (const o of raw) {
    const name = String(o.hashtag_name).toLowerCase();
    if (seen.has(name)) continue;
    seen.add(name);
    let rankChange = parseNum(o.rank_diff);
    // rank_diff_type: 1 = up, 2 = down, 3 = new (observed); keep sign meaning "places gained"
    if (rankChange !== null && o.rank_diff_type === 2) rankChange = -Math.abs(rankChange);
    out.push({
      name,
      industry: str(pick(o, ['industry_info.value', 'industry_info.label'])),
      rank: parseNum(o.rank),
      posts: parseCount(pick(o, ['publish_cnt', 'post_cnt'])),
      views: parseCount(pick(o, ['video_views', 'view_cnt'])),
      rankChange,
    });
  }
  return out;
}
