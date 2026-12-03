import { q } from './db.ts';
import type { CCAd, CCHashtag, CCProduct } from './tiktokCC.ts';
import type { MetaAd } from './metaAds.ts';
import type { ShopProduct } from './tiktokShop.ts';

type ProductIn = {
  source: 'tt_cc' | 'tt_shop';
  externalId: string;
  name: string;
  category?: string | null;
  imageUrl?: string | null;
  url?: string | null;
  price?: number | null;
};

export async function upsertProduct(p: ProductIn): Promise<number> {
  const rows = await q<{ id: number }>(
    `insert into products (source, external_id, name, category, image_url, url, price)
     values ($1,$2,$3,$4,$5,$6,$7)
     on conflict (source, external_id) do update set
       name = case when excluded.name <> '' then excluded.name else products.name end,
       category = coalesce(excluded.category, products.category),
       image_url = coalesce(excluded.image_url, products.image_url),
       url = coalesce(excluded.url, products.url),
       price = coalesce(excluded.price, products.price),
       last_seen = now()
     returning id`,
    [p.source, p.externalId, p.name, p.category ?? null, p.imageUrl ?? null, p.url ?? null, p.price ?? null],
  );
  return rows[0].id;
}

type SnapIn = Partial<{
  sold_count: number | null;
  ad_count: number | null;
  popularity: number | null;
  ctr: number | null;
  cvr: number | null;
  cpa: number | null;
  post_count: number | null;
  engagement: number | null;
  rating: number | null;
  review_count: number | null;
  price: number | null;
}>;

const SNAP_COLS = ['sold_count', 'ad_count', 'popularity', 'ctr', 'cvr', 'cpa', 'post_count', 'engagement', 'rating', 'review_count', 'price'] as const;

export async function upsertSnapshot(productId: number, s: SnapIn) {
  const cols = SNAP_COLS.filter((c) => s[c] !== undefined && s[c] !== null);
  if (!cols.length) {
    await q(`insert into product_snapshots (product_id) values ($1) on conflict do nothing`, [productId]);
    return;
  }
  const values = cols.map((c) => s[c]);
  await q(
    `insert into product_snapshots (product_id, ${cols.join(', ')})
     values ($1, ${cols.map((_, i) => `$${i + 2}`).join(', ')})
     on conflict (product_id, captured_on) do update set ${cols.map((c) => `${c} = excluded.${c}`).join(', ')}`,
    [productId, ...values],
  );
}

export async function saveCCProducts(items: CCProduct[]) {
  for (const p of items) {
    const id = await upsertProduct({
      source: 'tt_cc',
      externalId: p.externalId,
      name: p.name,
      category: p.category,
      imageUrl: p.imageUrl,
      url: `https://www.tiktok.com/search?q=${encodeURIComponent(p.name)}`,
    });
    await upsertSnapshot(id, { popularity: p.popularity, ctr: p.ctr, cvr: p.cvr, cpa: p.cpa, post_count: p.postCount, engagement: p.engagement });
  }
}

export async function saveShopProduct(p: ShopProduct): Promise<number> {
  const id = await upsertProduct({ source: 'tt_shop', externalId: p.externalId, name: p.name ?? '', imageUrl: p.imageUrl, url: p.url, price: p.price });
  await upsertSnapshot(id, { sold_count: p.soldCount, rating: p.rating, review_count: p.reviewCount, price: p.price });
  return id;
}

/** Returns how many of these ads were new to the database. */
export async function saveAds(source: 'tt_cc' | 'meta', ads: (CCAd | MetaAd)[], keyword: string | null, productId: number | null): Promise<number> {
  let inserted = 0;
  for (const a of ads) {
    const m = a as Partial<MetaAd> & Partial<CCAd>;
    const rows = await q<{ inserted: boolean }>(
      `insert into ads (source, external_id, advertiser, title, body, landing_url, video_url, cover_url, started_at, active,
                        likes, ctr, industry, keyword, platforms, raw, product_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       on conflict (source, external_id) do update set
         advertiser = coalesce(excluded.advertiser, ads.advertiser),
         title = coalesce(excluded.title, ads.title),
         body = coalesce(excluded.body, ads.body),
         landing_url = coalesce(excluded.landing_url, ads.landing_url),
         video_url = coalesce(excluded.video_url, ads.video_url),
         cover_url = coalesce(excluded.cover_url, ads.cover_url),
         started_at = coalesce(ads.started_at, excluded.started_at),
         active = excluded.active,
         likes = coalesce(excluded.likes, ads.likes),
         ctr = coalesce(excluded.ctr, ads.ctr),
         keyword = coalesce(ads.keyword, excluded.keyword),
         product_id = coalesce(ads.product_id, excluded.product_id),
         raw = excluded.raw,
         last_seen = now()
       returning (xmax = 0) as inserted`,
      [
        source,
        a.externalId,
        m.advertiser ?? null,
        m.title ?? null,
        m.body ?? null,
        m.landingUrl ?? null,
        m.videoUrl ?? null,
        m.coverUrl ?? null,
        m.startedAt ?? null,
        m.active ?? true,
        m.likes ?? null,
        m.ctr ?? null,
        m.industry ?? null,
        keyword,
        m.platforms ?? null,
        JSON.stringify(a.raw ?? {}),
        productId,
      ],
    );
    if (rows[0]?.inserted) inserted++;
  }
  return inserted;
}

export async function saveHashtags(tags: CCHashtag[]) {
  for (const t of tags) {
    const [{ id }] = await q<{ id: number }>(
      `insert into hashtags (name, industry) values ($1,$2)
       on conflict (name) do update set industry = coalesce(excluded.industry, hashtags.industry), last_seen = now()
       returning id`,
      [t.name, t.industry],
    );
    // Prefer our own day-over-day rank change; fall back to TikTok's.
    const prev = await q<{ rank: number | null }>(
      `select rank from hashtag_snapshots where hashtag_id = $1 and captured_on < current_date order by captured_on desc limit 1`,
      [id],
    );
    const own = prev[0]?.rank != null && t.rank != null ? prev[0].rank - t.rank : null;
    await q(
      `insert into hashtag_snapshots (hashtag_id, rank, posts, views, rank_change) values ($1,$2,$3,$4,$5)
       on conflict (hashtag_id, captured_on) do update set rank = excluded.rank, posts = excluded.posts, views = excluded.views, rank_change = excluded.rank_change`,
      [id, t.rank, t.posts, t.views, own ?? t.rankChange],
    );
  }
}
