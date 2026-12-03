/* eslint-disable @typescript-eslint/no-explicit-any */
// TikTok Shop public product pages. This is the least reliable source: TikTok blocks bots hard,
// so every call is best-effort and failures are logged and skipped, never fatal.
import type { BrowserContext } from 'playwright';
import { dismissPopups, embeddedJson, safeGoto, withPage } from './browser.ts';
import { findObjects, firstUrl, log, parseCount, parseNum, pick, sleep, str } from './util.ts';

export type ShopProduct = {
  externalId: string;
  name: string | null;
  url: string;
  imageUrl: string | null;
  price: number | null;
  soldCount: number | null;
  rating: number | null;
  reviewCount: number | null;
};

export function productIdFromUrl(url: string): string | null {
  const m =
    url.match(/\/product\/(\d{10,})/) ||
    url.match(/\/pdp\/(?:[^/?#]+\/)?(\d{10,})/) ||
    url.match(/[?&]product_id=(\d{10,})/) ||
    url.match(/(\d{15,})/);
  return m ? m[1] : null;
}

function money(v: any): number | null {
  if (v && typeof v === 'object') v = pick(v, ['sale_price_decimal', 'real_price', 'sale_price', 'min_price', 'price_val', 'format_price']);
  const n = parseNum(v);
  if (n === null) return null;
  // Some endpoints send cents as an integer string
  return Number.isInteger(n) && n > 10000 ? n / 100 : n;
}

export async function scrapeShopProduct(context: BrowserContext, url: string): Promise<ShopProduct | null> {
  const id = productIdFromUrl(url);
  if (!id) return null;
  return withPage(context, async (page) => {
    if (!(await safeGoto(page, url))) return null;
    await page.waitForTimeout(5000);
    await dismissPopups(page);
    const docs = await embeddedJson(page);

    const info =
      findObjects(docs, (o) => ('sold_count' in o || 'format_sold_count' in o || 'sale_count' in o) && (o.product_name || o.title || o.product_id))[0] ?? {};
    const name = str(pick(info, ['product_name', 'title'])) ?? (await page.locator('meta[property="og:title"]').getAttribute('content').catch(() => null));
    let soldCount = parseCount(pick(info, ['sold_count', 'format_sold_count', 'sale_count']));
    if (soldCount === null) {
      const text = await page.evaluate(() => document.body.innerText).catch(() => '');
      soldCount = parseCount(text.match(/([\d.,]+\s*[KkMm]?\+?)\s+sold/)?.[1]);
    }
    const imageUrl =
      firstUrl(pick(info, ['images', 'image', 'main_images', 'cover'])) ??
      (await page.locator('meta[property="og:image"]').getAttribute('content').catch(() => null));
    const priceNode = pick(info, ['price', 'sale_price', 'min_price', 'skus.0.price']);

    const result: ShopProduct = {
      externalId: id,
      name: name ?? null,
      url,
      imageUrl,
      price: money(priceNode),
      soldCount,
      rating: parseNum(pick(info, ['rating', 'product_rating', 'review_info.rating', 'overall_score'])),
      reviewCount: parseCount(pick(info, ['review_count', 'review_info.review_count', 'total_review_count'])),
    };
    log(`  Shop ${id}: ${result.name?.slice(0, 50) ?? '(no title)'} | sold ${result.soldCount ?? '?'}`);
    return result.name || result.soldCount !== null ? result : null;
  });
}

/** Best-effort discovery of TikTok Shop listings for a keyword via TikTok's public shop search page. */
export async function discoverShop(context: BrowserContext, keyword: string, limit = 12): Promise<ShopProduct[]> {
  const url = `https://www.tiktok.com/shop/s/${encodeURIComponent(keyword.replace(/\s+/g, '-'))}`;
  return withPage(context, async (page) => {
    if (!(await safeGoto(page, url))) return [];
    await page.waitForTimeout(6000);
    await dismissPopups(page);
    await page.mouse.wheel(0, 4000);
    await sleep(2000);
    const cards = await page
      .$$eval('a[href*="/shop/pdp/"], a[href*="/view/product/"]', (els) =>
        els.map((a) => ({ href: (a as HTMLAnchorElement).href, text: (a as HTMLElement).innerText || '', img: a.querySelector('img')?.getAttribute('src') ?? null })),
      )
      .catch(() => [] as { href: string; text: string; img: string | null }[]);

    const out = new Map<string, ShopProduct>();
    for (const c of cards) {
      const id = productIdFromUrl(c.href);
      if (!id || out.has(id)) continue;
      const lines = c.text.split('\n').map((s) => s.trim()).filter(Boolean);
      const soldLine = lines.find((l) => /sold/i.test(l));
      const priceLine = lines.find((l) => /\$\s?\d/.test(l));
      out.set(id, {
        externalId: id,
        name: lines.find((l) => l.length > 12 && !/sold|\$/i.test(l)) ?? null,
        url: c.href.split('?')[0],
        imageUrl: c.img,
        price: priceLine ? parseNum(priceLine) : null,
        soldCount: soldLine ? parseCount(soldLine) : null,
        rating: null,
        reviewCount: null,
      });
      if (out.size >= limit) break;
    }
    log(`  Shop search "${keyword}" -> ${out.size} listings`);
    return [...out.values()];
  });
}
