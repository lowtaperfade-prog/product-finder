import { SetupNotice } from '@/components/Bits';
import { Sparkline } from '@/components/Charts';
import { dbConfigured, q } from '@/lib/db';
import { fmtNum, str } from '@/lib/format';

export const dynamic = 'force-dynamic';

type Tag = {
  name: string;
  industry: string | null;
  rank: number | null;
  posts: number | null;
  views: number | null;
  rank_change: number | null;
  ranks: number[] | null;
  first_seen: Date;
};

export default async function TrendsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const sort = str(sp.sort) === 'rank' ? 'rank' : 'rising';
  const industry = str(sp.industry);
  if (!dbConfigured()) return <SetupNotice />;

  let tags: Tag[] = [];
  let industries: string[] = [];
  try {
    const params: unknown[] = [];
    let filter = '';
    if (industry) {
      params.push(industry);
      filter = `and h.industry = $1`;
    }
    tags = await q<Tag>(
      `with latest as (select max(captured_on) as d from hashtag_snapshots)
       select h.name, h.industry, h.first_seen, s.rank, s.posts, s.views, s.rank_change,
              (select json_agg(s2.rank order by s2.captured_on) from hashtag_snapshots s2
                where s2.hashtag_id = h.id and s2.captured_on > current_date - 30) as ranks
         from hashtag_snapshots s join hashtags h on h.id = s.hashtag_id, latest
        where s.captured_on = latest.d ${filter}
        order by ${sort === 'rank' ? 's.rank asc nulls last' : 's.rank_change desc nulls last, s.rank asc'}
        limit 100`,
      params,
    );
    industries = (await q<{ industry: string }>(`select distinct industry from hashtags where industry is not null order by 1`)).map((r) => r.industry);
  } catch (e) {
    return <SetupNotice error={e} />;
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Trends</h1>
          <p>Trending TikTok hashtags in the US from Creative Center, with their rank history.</p>
        </div>
        <form className="toolbar" method="get">
          <select className="select" name="industry" defaultValue={industry}>
            <option value="">All industries</option>
            {industries.map((i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </select>
          <select className="select" name="sort" defaultValue={sort}>
            <option value="rising">Sort: Fastest rising</option>
            <option value="rank">Sort: Rank</option>
          </select>
          <button className="btn ghost" type="submit">
            Apply
          </button>
        </form>
      </div>

      <div className="card table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Rank</th>
              <th>Hashtag</th>
              <th>Industry</th>
              <th className="right">Change</th>
              <th className="right">30d rank</th>
              <th className="right">Posts</th>
              <th className="right">Views</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {tags.map((t) => (
              <tr key={t.name}>
                <td className="num">{t.rank ?? '—'}</td>
                <td style={{ fontWeight: 550 }}>#{t.name}</td>
                <td className="muted small">{t.industry ?? '—'}</td>
                <td className={`right num ${(t.rank_change ?? 0) > 0 ? 'pos' : (t.rank_change ?? 0) < 0 ? 'neg' : 'muted'}`}>
                  {t.rank_change ? (t.rank_change > 0 ? `▲ ${t.rank_change}` : `▼ ${Math.abs(t.rank_change)}`) : '–'}
                </td>
                <td className="right">
                  <Sparkline values={t.ranks} invert />
                </td>
                <td className="right num">{fmtNum(t.posts)}</td>
                <td className="right num">{fmtNum(t.views)}</td>
                <td className="right small">
                  <a className="muted" href={`https://www.tiktok.com/tag/${encodeURIComponent(t.name)}`} target="_blank" rel="noreferrer">
                    TikTok ↗
                  </a>
                </td>
              </tr>
            ))}
            {!tags.length ? (
              <tr>
                <td colSpan={8} className="empty">
                  No hashtag data yet. It fills in after the first daily scrape.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
