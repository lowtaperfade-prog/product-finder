import Link from 'next/link';
import { runScrape } from '@/app/actions';
import { AdCard, type AdRow } from '@/components/AdCard';
import { Flash, ProductCell, ScoreBadge, SetupNotice, SourceBadge } from '@/components/Bits';
import { AutoRefresh, SubmitButton } from '@/components/Client';
import { dbConfigured, q } from '@/lib/db';
import { fmtNum, str, timeAgo } from '@/lib/format';

export const dynamic = 'force-dynamic';

type Run = { id: number; mode: string; keyword: string | null; status: string; started_at: Date; finished_at: Date | null; summary: Record<string, unknown> | null; log: string | null };
type Prod = { id: number; name: string; image_url: string | null; source: string; score: number | null; sold: number | null };

export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const kw = str(sp.q).trim();
  const msg = str(sp.msg);
  if (!dbConfigured()) return <SetupNotice />;

  let runs: Run[] = [];
  let ads: AdRow[] = [];
  let products: Prod[] = [];
  try {
    runs = await q<Run>(`select * from scrape_runs order by started_at desc limit 8`);
    if (kw) {
      ads = await q<AdRow>(
        `select * from ads where lower(keyword) = lower($1) or body ilike $2 or title ilike $2
          order by active desc, started_at asc nulls last limit 48`,
        [kw, `%${kw}%`],
      );
      products = await q<Prod>(
        `select p.id, p.name, p.image_url, p.source, p.score,
                (select sold_count from product_snapshots s where s.product_id = p.id and sold_count is not null order by captured_on desc limit 1) as sold
           from products p where p.name ilike $1 order by p.score desc nulls last limit 20`,
        [`%${kw}%`],
      );
    }
  } catch (e) {
    return <SetupNotice error={e} />;
  }
  // A just-dispatched run takes ~30s to appear (GitHub has to boot a runner), so treat it as queued until then.
  const queued = msg === 'started' && !(runs[0] && Date.now() - new Date(runs[0].started_at).getTime() < 10 * 60_000);
  const running = runs.some((r) => r.status === 'running') || queued;
  const proven = ads.filter((a) => a.started_at && (Date.now() - new Date(a.started_at).getTime()) / 86_400_000 >= 30).length;

  return (
    <>
      <AutoRefresh active={running} />
      <div className="page-head">
        <div>
          <h1>Search</h1>
          <p>Scrape the Meta Ad Library and TikTok Shop for any keyword on demand.</p>
        </div>
      </div>

      <form action={runScrape} className="card card-pad toolbar">
        <input type="hidden" name="mode" value="search" />
        <input className="input" name="keyword" defaultValue={kw} placeholder="e.g. posture corrector, led face mask, pet hair remover" style={{ flex: 1, minWidth: 240 }} required />
        <label className="small muted toolbar" style={{ gap: 6 }}>
          <input type="checkbox" name="watch" /> Also watch daily &amp; alert me
        </label>
        <SubmitButton pendingText="Starting…">Scrape now</SubmitButton>
      </form>
      <Flash msg={msg} />

      {kw ? (
        <>
          <div className="kpis">
            <div className="card kpi">
              <div className="label">Ads found</div>
              <div className="value">{ads.length}</div>
            </div>
            <div className="card kpi">
              <div className="label">Running 30+ days</div>
              <div className="value">{proven}</div>
            </div>
            <div className="card kpi">
              <div className="label">Advertisers</div>
              <div className="value">{new Set(ads.map((a) => a.advertiser).filter(Boolean)).size}</div>
            </div>
            <div className="card kpi">
              <div className="label">Shop listings</div>
              <div className="value">{products.filter((p) => p.source === 'tt_shop').length}</div>
            </div>
            <div className="card kpi">
              <div className="label">Saturation</div>
              <div className="value" style={{ fontSize: 16, marginTop: 10 }}>
                {ads.length === 0 ? '—' : ads.length < 10 ? 'Low (early)' : ads.length < 35 ? 'Medium' : 'High'}
              </div>
            </div>
          </div>

          {products.length ? (
            <div className="card table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Matching products</th>
                    <th>Score</th>
                    <th className="right">Units sold</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <ProductCell id={p.id} name={p.name} image={p.image_url} sub={<SourceBadge source={p.source} />} />
                      </td>
                      <td>
                        <ScoreBadge score={p.score} />
                      </td>
                      <td className="right num">{fmtNum(p.sold)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          <div className="adgrid">
            {ads.map((a) => (
              <AdCard key={a.id} ad={a} />
            ))}
          </div>
          {!ads.length ? (
            <div className="card empty">
              {running ? 'Scraping… this page refreshes on its own.' : `Nothing saved for "${kw}" yet. Hit Scrape now.`}
            </div>
          ) : null}
        </>
      ) : null}

      <div className="card">
        <div className="card-head">
          <h2>Recent scrape runs</h2>
          <span className="small muted">{running ? 'Auto-refreshing…' : ''}</span>
        </div>
        <div className="list">
          {runs.map((r) => (
            <details key={r.id} className="list-row" style={{ display: 'block' }}>
              <summary style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <span>
                  <span className={`badge ${r.status}`}>{r.status}</span>{' '}
                  {r.mode === 'search' ? (
                    <Link href={`/search?q=${encodeURIComponent(r.keyword ?? '')}`}>Search &ldquo;{r.keyword}&rdquo;</Link>
                  ) : (
                    'Full daily scrape'
                  )}
                  {r.summary ? (
                    <span className="small muted">
                      {' '}
                      ·{' '}
                      {Object.entries(r.summary)
                        .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`)
                        .join(' · ')}
                    </span>
                  ) : null}
                </span>
                <span className="small faint">{timeAgo(r.started_at)}</span>
              </summary>
              {r.log ? <pre className="log">{r.log}</pre> : null}
            </details>
          ))}
          {!runs.length ? <div className="empty small">No runs yet.</div> : null}
        </div>
      </div>
    </>
  );
}
