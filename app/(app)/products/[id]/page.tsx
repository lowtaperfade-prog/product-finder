import Link from 'next/link';
import { notFound } from 'next/navigation';
import { toggleTrackProduct } from '@/app/actions';
import { AdCard, type AdRow } from '@/components/AdCard';
import { ScoreBadge, SetupNotice, SourceBadge, Thumb } from '@/components/Bits';
import { LineChart } from '@/components/Charts';
import { dbConfigured, q } from '@/lib/db';
import { fmtMoney, fmtNum, timeAgo } from '@/lib/format';

export const dynamic = 'force-dynamic';

type Product = {
  id: number;
  source: string;
  name: string;
  category: string | null;
  image_url: string | null;
  url: string | null;
  price: number | null;
  score: number | null;
  score_breakdown: Record<string, number | null> | null;
  tracked: boolean;
  first_seen: Date;
  last_seen: Date;
};
type Snap = {
  captured_on: string;
  sold_count: number | null;
  ad_count: number | null;
  popularity: number | null;
  post_count: number | null;
  ctr: number | null;
  cvr: number | null;
  rating: number | null;
  review_count: number | null;
  score: number | null;
};

const LABELS: Record<string, [string, string]> = {
  momentum: ['Momentum', 'Sales or popularity growth over ~7 days'],
  adActivity: ['Ad activity', 'How many active Meta ads are pushing it'],
  longevity: ['Ad longevity', 'Median days those ads have run'],
  engagement: ['Engagement', 'CTR/CVR or rating & reviews'],
  freshness: ['Freshness', 'How recently it showed up'],
};

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pid = Number(id);
  if (!Number.isInteger(pid)) notFound();
  if (!dbConfigured()) return <SetupNotice />;

  let product: Product | undefined;
  let snaps: Snap[] = [];
  let ads: AdRow[] = [];
  try {
    [product] = await q<Product>(`select * from products where id = $1`, [pid]);
    snaps = await q<Snap>(`select * from product_snapshots where product_id = $1 order by captured_on asc limit 120`, [pid]);
    ads = await q<AdRow>(`select * from ads where product_id = $1 order by active desc, started_at asc nulls last limit 24`, [pid]);
  } catch (e) {
    return <SetupNotice error={e} />;
  }
  if (!product) notFound();

  const latest = [...snaps].reverse();
  const last = (k: keyof Snap) => latest.find((s) => s[k] != null)?.[k] as number | undefined;
  const volumeKey: keyof Snap = product.source === 'tt_shop' ? 'sold_count' : snaps.some((s) => s.popularity != null) ? 'popularity' : 'post_count';
  const label = (d: string) => d.slice(5);

  return (
    <>
      <Link href="/products" className="small muted">
        ← Products
      </Link>
      <div className="card card-pad" style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
        <Thumb src={product.image_url} size={88} />
        <div style={{ flex: 1, minWidth: 220 }}>
          <div className="toolbar">
            <SourceBadge source={product.source} />
            {product.category ? <span className="muted small">{product.category}</span> : null}
          </div>
          <h1 style={{ marginTop: 6 }}>{product.name}</h1>
          <div className="muted small" style={{ marginTop: 4 }}>
            First seen {timeAgo(product.first_seen)} · updated {timeAgo(product.last_seen)}
            {product.price != null ? ` · ${fmtMoney(product.price)}` : ''}
          </div>
        </div>
        <div className="toolbar">
          <ScoreBadge score={product.score} />
          {product.url ? (
            <a className="btn ghost sm" href={product.url} target="_blank" rel="noreferrer">
              Open on TikTok ↗
            </a>
          ) : null}
          <a className="btn ghost sm" href={`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=US&q=${encodeURIComponent(product.name)}&search_type=keyword_unordered`} target="_blank" rel="noreferrer">
            Meta Ad Library ↗
          </a>
          <form action={toggleTrackProduct}>
            <input type="hidden" name="id" value={product.id} />
            <button className={`btn sm${product.tracked ? '' : ' ghost'}`} type="submit">
              {product.tracked ? '★ Tracking' : '☆ Track daily'}
            </button>
          </form>
        </div>
      </div>

      <div className="kpis">
        {[
          [product.source === 'tt_shop' ? 'Units sold' : 'Popularity', fmtNum(last(volumeKey))],
          ['Active Meta ads', fmtNum(last('ad_count'))],
          [product.source === 'tt_shop' ? 'Rating' : 'CTR', product.source === 'tt_shop' ? (last('rating')?.toFixed(1) ?? '—') : last('ctr') != null ? `${last('ctr')!.toFixed(2)}%` : '—'],
          [product.source === 'tt_shop' ? 'Reviews' : 'CVR', product.source === 'tt_shop' ? fmtNum(last('review_count')) : last('cvr') != null ? `${last('cvr')!.toFixed(2)}%` : '—'],
          ['Days of data', String(snaps.length)],
        ].map(([l, v]) => (
          <div key={l} className="card kpi">
            <div className="label">{l}</div>
            <div className="value">{v}</div>
          </div>
        ))}
      </div>

      <div className="grid cols-2">
        <div className="card">
          <div className="card-head">
            <h2>{product.source === 'tt_shop' ? 'Units sold over time' : 'Popularity over time'}</h2>
          </div>
          <div className="card-pad">
            <LineChart id="vol" points={snaps.map((s) => ({ label: label(s.captured_on), value: s[volumeKey] as number | null }))} />
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <h2>Why this score</h2>
          </div>
          <div className="card-pad breakdown">
            {Object.entries(LABELS).map(([k, [name, help]]) => {
              const v = product.score_breakdown?.[k];
              return (
                <div key={k} className="breakdown-row" title={help}>
                  <span className="muted">{name}</span>
                  <div className="meter">
                    <span style={{ width: `${v ?? 0}%`, opacity: v == null ? 0 : 1 }} />
                  </div>
                  <span className="num right small">{v ?? 'n/a'}</span>
                </div>
              );
            })}
            <p className="small faint" style={{ margin: 0 }}>
              Signals marked n/a have no data yet and are left out of the score.
            </p>
          </div>
        </div>
      </div>

      <div className="grid cols-2">
        <div className="card">
          <div className="card-head">
            <h2>Active Meta ads over time</h2>
          </div>
          <div className="card-pad">
            <LineChart id="ads" color="var(--violet)" points={snaps.map((s) => ({ label: label(s.captured_on), value: s.ad_count }))} />
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <h2>Score history</h2>
          </div>
          <div className="card-pad">
            <LineChart id="score" color="var(--pos)" points={snaps.map((s) => ({ label: label(s.captured_on), value: s.score }))} />
          </div>
        </div>
      </div>

      <h2>Ads selling this ({ads.length})</h2>
      <div className="adgrid">
        {ads.map((a) => (
          <AdCard key={a.id} ad={a} />
        ))}
        {!ads.length ? <div className="empty small">No linked ads yet. Track this product and the daily scrape will search Meta for it.</div> : null}
      </div>
    </>
  );
}
