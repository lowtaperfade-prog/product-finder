import Link from 'next/link';
import { AdCard, type AdRow } from '@/components/AdCard';
import { ProductCell, ScoreBadge, SetupNotice, SourceBadge } from '@/components/Bits';
import { Sparkline } from '@/components/Charts';
import { dbConfigured, q } from '@/lib/db';
import { fmtNum, fmtPct, growth, timeAgo } from '@/lib/format';

export const dynamic = 'force-dynamic';

type Kpis = { products: number; hot: number; ads: number; proven: number; alerts7: number };
type TopProduct = { id: number; name: string; image_url: string | null; source: string; category: string | null; score: number | null; series: number[] | null; ad_count: number | null };
type Tag = { name: string; industry: string | null; rank: number | null; posts: number | null; rank_change: number | null; ranks: number[] | null };
type Alert = { id: number; title: string; detail: string | null; link: string | null; created_at: Date };

async function load() {
  const [kpis] = await q<Kpis>(`
    select (select count(*) from products)::int as products,
           (select count(*) from products where score >= 75)::int as hot,
           (select count(*) from ads)::int as ads,
           (select count(*) from ads where source = 'meta' and active and current_date - started_at >= 30)::int as proven,
           (select count(*) from alerts where created_at > now() - interval '7 days')::int as alerts7`);
  const products = await q<TopProduct>(`
    select p.id, p.name, p.image_url, p.source, p.category, p.score,
           (select json_agg(coalesce(s.sold_count, s.popularity, s.post_count) order by s.captured_on)
              from product_snapshots s where s.product_id = p.id and s.captured_on > current_date - 14) as series,
           (select max(ad_count) from product_snapshots s where s.product_id = p.id and s.captured_on > current_date - 3) as ad_count
      from products p where p.name <> 'Pending first scrape'
     order by p.score desc nulls last, p.last_seen desc limit 10`);
  const tags = await q<Tag>(`
    with latest as (select max(captured_on) as d from hashtag_snapshots)
    select h.name, h.industry, s.rank, s.posts, s.rank_change,
           (select json_agg(s2.rank order by s2.captured_on) from hashtag_snapshots s2
             where s2.hashtag_id = h.id and s2.captured_on > current_date - 14) as ranks
      from hashtag_snapshots s join hashtags h on h.id = s.hashtag_id, latest
     where s.captured_on = latest.d
     order by s.rank_change desc nulls last, s.rank asc limit 8`);
  const ads = await q<AdRow>(`
    select * from ads where source = 'meta' and active and started_at is not null and first_seen > now() - interval '14 days'
     order by started_at asc limit 4`);
  const alerts = await q<Alert>(`select id, title, detail, link, created_at from alerts order by created_at desc limit 6`);
  return { kpis, products, tags, ads, alerts };
}

export default async function Dashboard() {
  if (!dbConfigured()) return <SetupNotice />;
  let data: Awaited<ReturnType<typeof load>>;
  try {
    data = await load();
  } catch (e) {
    return <SetupNotice error={e} />;
  }
  const { kpis, products, tags, ads, alerts } = data;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p>What&apos;s winning right now across TikTok and Meta (US).</p>
        </div>
      </div>

      {kpis.products === 0 && kpis.ads === 0 ? (
        <div className="notice">
          No data yet. Hit <b>Run full scrape</b> at the top right. The first run takes about 10–20 minutes on GitHub Actions.
        </div>
      ) : null}

      <div className="kpis">
        {[
          ['Products tracked', kpis.products],
          ['Hot (score 75+)', kpis.hot],
          ['Ads in library', kpis.ads],
          ['Proven ads (30d+)', kpis.proven],
          ['Alerts this week', kpis.alerts7],
        ].map(([label, value]) => (
          <div key={label} className="card kpi">
            <div className="label">{label}</div>
            <div className="value">{fmtNum(value as number)}</div>
          </div>
        ))}
      </div>

      <div className="grid cols-2">
        <div className="card">
          <div className="card-head">
            <h2>Top winning products</h2>
            <Link href="/products" className="small muted">
              View all →
            </Link>
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Score</th>
                  <th className="right">14d trend</th>
                  <th className="right">Growth</th>
                  <th className="right">Meta ads</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const g = growth(p.series);
                  return (
                    <tr key={p.id}>
                      <td>
                        <ProductCell id={p.id} name={p.name} image={p.image_url} sub={<SourceBadge source={p.source} />} />
                      </td>
                      <td>
                        <ScoreBadge score={p.score} />
                      </td>
                      <td className="right">
                        <Sparkline values={p.series} />
                      </td>
                      <td className={`right num ${g == null ? '' : g >= 0 ? 'pos' : 'neg'}`}>{fmtPct(g)}</td>
                      <td className="right num">{fmtNum(p.ad_count)}</td>
                    </tr>
                  );
                })}
                {!products.length ? (
                  <tr>
                    <td colSpan={5} className="empty">
                      No products yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid" style={{ alignContent: 'start' }}>
          <div className="card">
            <div className="card-head">
              <h2>Rising hashtags</h2>
              <Link href="/trends" className="small muted">
                All →
              </Link>
            </div>
            <div className="list">
              {tags.map((t) => (
                <div key={t.name} className="list-row">
                  <div style={{ minWidth: 0 }}>
                    <div>#{t.name}</div>
                    <div className="small muted">
                      Rank {t.rank ?? '—'} · {fmtNum(t.posts)} posts
                    </div>
                  </div>
                  <div className="toolbar">
                    <Sparkline values={t.ranks} width={64} invert />
                    <span className={`num small ${(t.rank_change ?? 0) > 0 ? 'pos' : (t.rank_change ?? 0) < 0 ? 'neg' : 'muted'}`}>
                      {t.rank_change ? (t.rank_change > 0 ? `▲${t.rank_change}` : `▼${Math.abs(t.rank_change)}`) : '–'}
                    </span>
                  </div>
                </div>
              ))}
              {!tags.length ? <div className="empty small">No hashtag data yet.</div> : null}
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <h2>Latest alerts</h2>
              <Link href="/alerts" className="small muted">
                All →
              </Link>
            </div>
            <div className="list">
              {alerts.map((a) => (
                <Link key={a.id} href={a.link ?? '/alerts'} className="list-row">
                  <div style={{ minWidth: 0 }}>
                    <div>{a.title}</div>
                    <div className="small muted">{a.detail}</div>
                  </div>
                  <span className="small faint">{timeAgo(a.created_at)}</span>
                </Link>
              ))}
              {!alerts.length ? <div className="empty small">No alerts yet.</div> : null}
            </div>
          </div>
        </div>
      </div>

      <div className="page-head">
        <div>
          <h2>Proven ads found this week</h2>
          <p className="small">New to your library, but already running the longest, which usually means they&apos;re profitable.</p>
        </div>
        <Link href="/ads?sort=running" className="small muted">
          Open ad library →
        </Link>
      </div>
      <div className="adgrid">
        {ads.map((a) => (
          <AdCard key={a.id} ad={a} />
        ))}
        {!ads.length ? <div className="empty small">No Meta ads yet.</div> : null}
      </div>
    </>
  );
}
