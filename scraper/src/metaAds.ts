/* eslint-disable @typescript-eslint/no-explicit-any */
// Meta Ad Library (public website, no login, US). We load the normal search page and read the
// ad records from the JSON embedded in the HTML plus the GraphQL responses fired while scrolling.
import type { BrowserContext, Page } from 'playwright';
import { collectJson, dismissPopups, embeddedJson, safeGoto, withPage } from './browser.ts';
import { findObjects, firstUrl, log, pick, str, toDate } from './util.ts';

export type MetaAd = {
  externalId: string;
  advertiser: string | null;
  title: string | null;
  body: string | null;
  landingUrl: string | null;
  videoUrl: string | null;
  coverUrl: string | null;
  startedAt: string | null;
  active: boolean;
  platforms: string[];
  raw: Record<string, unknown>;
};

export function libraryUrl(keyword: string) {
  const p = new URLSearchParams({
    active_status: 'active',
    ad_type: 'all',
    country: 'US',
    is_targeted_country: 'false',
    media_type: 'all',
    q: keyword,
    search_type: 'keyword_unordered',
  });
  return `https://www.facebook.com/ads/library/?${p.toString()}`;
}

function normalize(n: any): MetaAd | null {
  const id = n.ad_archive_id ?? n.adArchiveID;
  if (!id) return null;
  const s = n.snapshot ?? {};
  const card = Array.isArray(s.cards) && s.cards.length ? s.cards[0] : {};
  const video = Array.isArray(s.videos) && s.videos.length ? s.videos[0] : null;
  const image = Array.isArray(s.images) && s.images.length ? s.images[0] : null;
  return {
    externalId: String(id),
    advertiser: str(pick(s, ['page_name']) ?? n.page_name),
    title: str(pick(s, ['title']) ?? card.title),
    body: str(pick(s, ['body.text', 'body']) ?? card.body),
    landingUrl: str(pick(s, ['link_url']) ?? card.link_url),
    videoUrl: firstUrl(video?.video_hd_url ?? video?.video_sd_url ?? card.video_hd_url ?? card.video_sd_url),
    coverUrl: firstUrl(
      video?.video_preview_image_url ?? image?.resized_image_url ?? image?.original_image_url ?? card.video_preview_image_url ?? card.resized_image_url ?? card.original_image_url,
    ),
    startedAt: toDate(n.start_date ?? n.startDate),
    active: n.is_active !== false && n.isActive !== false,
    platforms: Array.isArray(n.publisher_platform) ? n.publisher_platform.map((x: any) => String(x).toLowerCase()) : [],
    raw: {
      collation_count: n.collation_count ?? null,
      cta: s.cta_text ?? null,
      format: s.display_format ?? null,
      page_id: n.page_id ?? s.page_id ?? null,
    },
  };
}

/** Fallback if Meta changes its JSON: read "Library ID" and "Started running on" straight from the page text. */
async function fromPageText(page: Page): Promise<MetaAd[]> {
  const text = await page.evaluate(() => document.body.innerText).catch(() => '');
  const out: MetaAd[] = [];
  for (const chunk of text.split(/Library ID:\s*/).slice(1)) {
    const id = chunk.match(/^(\d{6,})/)?.[1];
    if (!id) continue;
    const started = chunk.match(/Started running on\s+([A-Z][a-z]{2} \d{1,2}, \d{4})/)?.[1];
    out.push({
      externalId: id,
      advertiser: null,
      title: null,
      body: chunk.split('\n').slice(4, 8).join(' ').slice(0, 500) || null,
      landingUrl: null,
      videoUrl: null,
      coverUrl: null,
      startedAt: started ? toDate(started) : null,
      active: true,
      platforms: [],
      raw: { fallback: true },
    });
  }
  return out;
}

export async function searchMetaAds(context: BrowserContext, keyword: string, scrolls = 4): Promise<MetaAd[]> {
  return withPage(context, async (page) => {
    const docs = collectJson(page, (u) => u.includes('/api/graphql'));
    if (!(await safeGoto(page, libraryUrl(keyword)))) return [];
    await page.waitForTimeout(5000);
    await dismissPopups(page);
    docs.push(...(await embeddedJson(page)));
    for (let i = 0; i < scrolls; i++) {
      await page.mouse.wheel(0, 7000);
      await page.waitForTimeout(2500);
    }
    await page.waitForTimeout(1500);

    const byId = new Map<string, MetaAd>();
    for (const n of findObjects(docs, (o) => (o.ad_archive_id || o.adArchiveID) && (o.snapshot || o.page_name || o.start_date))) {
      const ad = normalize(n);
      if (ad && !byId.has(ad.externalId)) byId.set(ad.externalId, ad);
    }
    if (byId.size === 0) {
      for (const ad of await fromPageText(page)) byId.set(ad.externalId, ad);
      if (byId.size) log(`  (used page-text fallback for "${keyword}")`);
    }
    log(`  Meta "${keyword}" -> ${byId.size} ads`);
    return [...byId.values()];
  });
}
