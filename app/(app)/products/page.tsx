import Link from 'next/link';
import { addTrackedProduct } from '@/app/actions';
import { Flash, ProductCell, ScoreBadge, SetupNotice, SourceBadge } from '@/components/Bits';
import { Sparkline } from '@/components/Charts';
import { SubmitButton } from '@/components/Client';
import { dbConfigured, q } from '@/lib/db';
import { fmtMoney, fmtNum, fmtPct, str, timeAgo } from '@/lib/format';

export const dynamic = 'force-dynamic';

type Row = {
  id: number;
  name: string;
  image_url: string | null;
  source: string;
  category: string | null;
  price: number | null;
  score: number | null;
  tracked: boolean;
  first_seen: Date;
  series: number[] | null;
  latest: number | null;
  growth: number | null;
  ad_count: number | null;
  ctr: number | null;
};

const SORTS: Record<string, string> = {
  score: 'p.score desc nulls last',
  growth: 's.growth desc nulls last',
  ads: 's.ad_count desc nulls last',
  newest: 'p.first_seen desc',
  volume: 's.latest desc nulls last',
};

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const search = str(sp.q).trim();
  const source = str(sp.source);
  const minScore = Number(str(sp.min) || 0);
  const tracked = str(sp.tracked) === '1';
  const sort = SORTS[str(sp.sort)] ? str(sp.sort) : 'score';
  const msg = str(sp.msg);

  if (!dbConfigured()) return <SetupNotice />;

  const where: string[] = [];
  const params: unknown[] = [];
  if (search) {
    params.push(`%${search}%`);
    where.push(`(p.name ilike $${params.length} or p.category ilike $${params.length})`);
  }
  if (source === 'tt_cc' || source === 'tt_shop') {
    params.push(source);
    where.push(`p.source = $${params.length}`);
  }
  if (minScore > 0) {
    params.push(minScore);
    where.push(`p.score >= $${params.length}`);
  }
  if (tracked) where.push('p.tracked');

  let rows: Row[] = [];
  try {
    rows = await q<Row>(
      `with s as (
         select product_id,
                json_agg(coalesce(sold_count, popularity, post_count) order by captured_on) as series,
                (array_agg(coalesce(sold_count, popularity, post_count) order by captured_on desc)
                   filter (where coalesce(sold_count, popularity, post_count) is not null))[1] as latest,
                (array_agg(coalesce(sold_count, popularity, post_count) order by captured_on asc)
                   filter (where coalesce(sold_count, popularity, post_count) is not null))[1] as earliest,
                max(ad_count) as ad_count,
                (array_agg(ctr order by captured_on desc) filter (where ctr is not null))[1] as ctr
           from product_snapshots where captured_on > current_date - 14 group by product_id)
       select p.id, p.name, p.image_url, p.source, p.category, p.price, p.score, p.tracked, p.first_seen,
              s.series, s.latest, s.ad_count, s.ctr,
              case when s.earliest > 0 then (s.latest - s.earliest) / s.earliest::float end as growth
         from products p left join s on s.product_id = p.id
        ${where.length ? 'where ' + where.join(' and ') : ''}
        order by ${SORTS[sort]}, p.id desc
        limit 200`,
      params,
    );
  } catch (e) {
    return <SetupNotice error={e} />;
  }

  const link = (patch: Record<string, string>) => {
    const u = new URLSearchParams();
    const merged = { q: search, source, min: minScore ? String(minScore) : '', tracked: tracked ? '1' : '', sort, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) u.set(k, v);
    return `/products?${u.toString()}`;
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Products</h1>
          <p>Creative Center top products and TikTok Shop listings, ranked by winning score.</p>
        </div>
        <form action={addTrackedProduct} className="toolbar">
          <input className="input" name="url" placeholder="Paste a TikTok Shop product link to track" style={{ width: 300 }} required />
          <SubmitButton pendingText="Adding…">+ Track</SubmitButton>
        </form>
      </div>
      <Flash msg={msg} />

      <form className="toolbar" method="get">
        <input className="input" name="q" defaultValue={search} placeholder="Search products or categories" style={{ width: 260 }} />
        <select className="select" name="source" defaultValue={source}>
          <option value="">All sources</option>
          <option value="tt_cc">TikTok Creative Center</option>
          <option value="tt_shop">TikTok Shop</option>
        </select>
        <select className="select" name="min" defaultValue={minScore ? String(minScore) : ''}>
          <option value="">Any score</option>
          <option value="50">Score 50+</option>
          <option value="75">Score 75+ (hot)</option>
        </select>
        <select className="select" name="sort" defaultValue={sort}>
          <option value="score">Sort: Winning score</option>
          <option value="growth">Sort: 14d growth</option>
          <option value="ads">Sort: Most Meta ads</option>
          <option value="volume">Sort: Volume</option>
          <option value="newest">Sort: Newest</option>
        </select>
        <button className="btn ghost" type="submit">
          Filter
        </button>
        <Link href={link({ tracked: tracked ? '' : '1' })} className={`chip${tracked ? ' on' : ''}`}>
          ★ Tracked only
        </Link>
      </form>

      <div className="card table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Product</th>
              <th>Score</th>
              <th className="right">14d trend</th>
              <th className="right">Growth</th>
              <th className="right">Volume</th>
              <th className="right">Meta ads</th>
              <th className="right">CTR</th>
              <th className="right">Price</th>
              <th className="right">Found</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td>
                  <ProductCell
                    id={p.id}
                    name={p.name}
                    image={p.image_url}
                    sub={
                      <span className="toolbar">
                        <SourceBadge source={p.source} />
                        {p.category ? <span>{p.category}</span> : null}
                        {p.tracked ? <span className="badge hot">★ tracked</span> : null}
                      </span>
                    }
                  />
                </td>
                <td>
                  <ScoreBadge score={p.score} />
                </td>
                <td className="right">
                  <Sparkline values={p.series} />
                </td>
                <td className={`right num ${p.growth == null ? '' : p.growth >= 0 ? 'pos' : 'neg'}`}>{fmtPct(p.growth)}</td>
                <td className="right num" title={p.source === 'tt_shop' ? 'Units sold' : 'Popularity'}>
                  {fmtNum(p.latest)}
                </td>
                <td className="right num">{fmtNum(p.ad_count)}</td>
                <td className="right num">{p.ctr != null ? `${p.ctr.toFixed(2)}%` : '—'}</td>
                <td className="right num">{fmtMoney(p.price)}</td>
                <td className="right small muted">{timeAgo(p.first_seen)}</td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={9} className="empty">
                  No products match.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
