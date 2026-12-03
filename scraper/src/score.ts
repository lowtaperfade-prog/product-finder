// Winning-product score (0-100). Each signal is scored 0-100, then combined with weights.
// Signals with no data are skipped and the remaining weights are rescaled.
import { q } from './db.ts';
import { log } from './util.ts';

export const WEIGHTS = {
  momentum: 0.3, // sales / popularity growth over the last ~7 days
  adActivity: 0.25, // how many active Meta ads are selling it right now
  longevity: 0.2, // median days those ads have been running (long-running ads = profitable)
  engagement: 0.15, // CTR/CVR (Creative Center) or rating/reviews (Shop)
  freshness: 0.1, // newly discovered products get a boost so you catch them early
};

const clamp = (n: number) => Math.max(0, Math.min(100, n));

type Snap = {
  captured_on: string;
  sold_count: number | null;
  popularity: number | null;
  post_count: number | null;
  ctr: number | null;
  cvr: number | null;
  rating: number | null;
  review_count: number | null;
};

function momentum(snaps: Snap[], source: string): number | null {
  const metric = (s: Snap) => (source === 'tt_shop' ? s.sold_count : (s.popularity ?? s.post_count));
  const pts = snaps.map((s) => ({ d: s.captured_on, v: metric(s) })).filter((p): p is { d: string; v: number } => p.v != null);
  if (pts.length < 2) return null;
  const last = pts[pts.length - 1];
  const cutoff = new Date(new Date(last.d).getTime() - 7 * 86_400_000).toISOString().slice(0, 10);
  const base = pts.find((p) => p.d >= cutoff) ?? pts[0];
  if (base === last || base.v <= 0) return null;
  const g = (last.v - base.v) / base.v;
  // 0% growth = 50, +100% = ~95, -50% = ~18
  return clamp(100 / (1 + Math.exp(-3 * g)));
}

function engagement(snaps: Snap[]): number | null {
  const s = [...snaps].reverse().find((x) => x.ctr != null || x.cvr != null || x.rating != null);
  if (!s) return null;
  if (s.ctr != null || s.cvr != null) {
    const ctr = s.ctr != null ? clamp((s.ctr / 3) * 100) : null; // 3% CTR = max
    const cvr = s.cvr != null ? clamp((s.cvr / 15) * 100) : null; // 15% CVR = max
    const parts = [ctr, cvr].filter((x): x is number => x != null);
    return parts.reduce((a, b) => a + b, 0) / parts.length;
  }
  const rating = s.rating != null ? clamp(((s.rating - 3.5) / 1.5) * 100) : 50;
  const reviews = s.review_count != null ? clamp((Math.log10(1 + s.review_count) / 4) * 100) : 50;
  return rating * 0.5 + reviews * 0.5;
}

export async function scoreProducts() {
  const products = await q<{ id: number; source: string; first_seen: Date }>(
    `select id, source, first_seen from products where tracked or last_seen > now() - interval '14 days'`,
  );
  const snaps = await q<Snap & { product_id: number }>(
    `select * from product_snapshots where captured_on > current_date - 15 order by captured_on`,
  );
  const adStats = await q<{ product_id: number; active_ads: number; median_days: number | null }>(
    `select product_id,
            count(*) filter (where active)::int as active_ads,
            percentile_cont(0.5) within group (order by current_date - started_at) as median_days
       from ads where source = 'meta' and product_id is not null group by product_id`,
  );
  const byProduct = new Map<number, Snap[]>();
  for (const s of snaps) {
    if (!byProduct.has(s.product_id)) byProduct.set(s.product_id, []);
    byProduct.get(s.product_id)!.push(s);
  }
  const adsBy = new Map(adStats.map((a) => [a.product_id, a]));

  for (const p of products) {
    const ss = byProduct.get(p.id) ?? [];
    const ads = adsBy.get(p.id);
    const ageDays = (Date.now() - new Date(p.first_seen).getTime()) / 86_400_000;
    const parts: Record<keyof typeof WEIGHTS, number | null> = {
      momentum: momentum(ss, p.source),
      adActivity: ads ? clamp((Math.log10(1 + ads.active_ads) / Math.log10(51)) * 100) : null, // 50+ active ads = max
      longevity: ads?.median_days != null ? clamp((ads.median_days / 60) * 100) : null, // 60+ days = max
      engagement: engagement(ss),
      freshness: clamp(100 - (ageDays / 30) * 100),
    };
    let total = 0;
    let weight = 0;
    for (const k of Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]) {
      const v = parts[k];
      if (v == null) continue;
      total += v * WEIGHTS[k];
      weight += WEIGHTS[k];
    }
    // Only freshness known = not enough evidence; cap so brand-new unknowns don't look like winners.
    const known = Object.entries(parts).filter(([k, v]) => k !== 'freshness' && v != null).length;
    let score = weight ? Math.round(total / weight) : 0;
    if (known === 0) score = Math.min(score, 30);
    else if (known === 1) score = Math.min(score, 70);

    const breakdown = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, v == null ? null : Math.round(v)]));
    await q(`update products set score = $2, score_breakdown = $3 where id = $1`, [p.id, score, JSON.stringify(breakdown)]);
    await q(
      `insert into product_snapshots (product_id, score) values ($1,$2)
       on conflict (product_id, captured_on) do update set score = excluded.score`,
      [p.id, score],
    );
  }
  log(`Scored ${products.length} products`);
}
