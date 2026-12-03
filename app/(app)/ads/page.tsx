import Link from 'next/link';
import { AdCard, type AdRow } from '@/components/AdCard';
import { SetupNotice } from '@/components/Bits';
import { dbConfigured, q } from '@/lib/db';
import { str } from '@/lib/format';

export const dynamic = 'force-dynamic';

const PER_PAGE = 48;
const SORTS: Record<string, string> = {
  running: 'started_at asc nulls last',
  newest: 'first_seen desc',
  likes: 'likes desc nulls last',
  ctr: 'ctr desc nulls last',
};

export default async function AdsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const search = str(sp.q).trim();
  const source = str(sp.source);
  const saved = str(sp.saved) === '1';
  const tag = str(sp.tag).trim().toLowerCase();
  const minDays = Number(str(sp.days) || 0);
  const sort = SORTS[str(sp.sort)] ? str(sp.sort) : 'newest';
  const page = Math.max(1, Number(str(sp.page) || 1));

  if (!dbConfigured()) return <SetupNotice />;

  const where: string[] = [];
  const params: unknown[] = [];
  if (search) {
    params.push(`%${search}%`);
    const i = params.length;
    where.push(`(advertiser ilike $${i} or title ilike $${i} or body ilike $${i} or keyword ilike $${i} or hook ilike $${i})`);
  }
  if (source === 'meta' || source === 'tt_cc') {
    params.push(source);
    where.push(`source = $${params.length}`);
  }
  if (saved) where.push('saved');
  if (tag) {
    params.push(tag);
    where.push(`$${params.length} = any(tags)`);
  }
  if (minDays > 0) {
    params.push(minDays);
    where.push(`current_date - started_at >= $${params.length}`);
  }
  if (sort === 'running') where.push('active');

  let ads: AdRow[] = [];
  let total = 0;
  let allTags: string[] = [];
  try {
    const w = where.length ? 'where ' + where.join(' and ') : '';
    [{ total }] = await q<{ total: number }>(`select count(*)::int as total from ads ${w}`, params);
    ads = await q<AdRow>(`select * from ads ${w} order by ${SORTS[sort]}, id desc limit ${PER_PAGE} offset ${(page - 1) * PER_PAGE}`, params);
    allTags = (await q<{ t: string }>(`select distinct unnest(tags) as t from ads order by 1 limit 40`)).map((r) => r.t);
  } catch (e) {
    return <SetupNotice error={e} />;
  }

  const link = (patch: Record<string, string>) => {
    const u = new URLSearchParams();
    const merged = { q: search, source, saved: saved ? '1' : '', tag, days: minDays ? String(minDays) : '', sort, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) u.set(k, v);
    return `/ads?${u.toString()}`;
  };
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Ad Library</h1>
          <p>
            {total.toLocaleString()} ads from TikTok Creative Center and the Meta Ad Library. Ads running 30+ days are highlighted, since they&apos;re usually profitable.
          </p>
        </div>
      </div>

      <form className="toolbar" method="get">
        <input className="input" name="q" defaultValue={search} placeholder="Search advertiser, copy, keyword, hook" style={{ width: 280 }} />
        <select className="select" name="source" defaultValue={source}>
          <option value="">All sources</option>
          <option value="meta">Meta (FB / IG)</option>
          <option value="tt_cc">TikTok top ads</option>
        </select>
        <select className="select" name="days" defaultValue={minDays ? String(minDays) : ''}>
          <option value="">Any run time</option>
          <option value="7">Running 7+ days</option>
          <option value="30">Running 30+ days</option>
          <option value="90">Running 90+ days</option>
        </select>
        <select className="select" name="sort" defaultValue={sort}>
          <option value="newest">Sort: Newest found</option>
          <option value="running">Sort: Longest running</option>
          <option value="likes">Sort: Most liked</option>
          <option value="ctr">Sort: Highest CTR</option>
        </select>
        {saved ? <input type="hidden" name="saved" value="1" /> : null}
        {tag ? <input type="hidden" name="tag" value={tag} /> : null}
        <button className="btn ghost" type="submit">
          Filter
        </button>
        <Link href={link({ saved: saved ? '' : '1', page: '' })} className={`chip${saved ? ' on' : ''}`}>
          ★ Saved
        </Link>
        {allTags.map((t) => (
          <Link key={t} href={link({ tag: tag === t ? '' : t, page: '' })} className={`chip${tag === t ? ' on' : ''}`}>
            #{t}
          </Link>
        ))}
      </form>

      <div className="adgrid">
        {ads.map((a) => (
          <AdCard key={a.id} ad={a} />
        ))}
      </div>
      {!ads.length ? <div className="card empty">No ads match these filters.</div> : null}

      {pages > 1 ? (
        <div className="pager">
          {page > 1 ? (
            <Link className="btn ghost sm" href={link({ page: String(page - 1) })}>
              ← Prev
            </Link>
          ) : null}
          <span className="muted small" style={{ alignSelf: 'center' }}>
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link className="btn ghost sm" href={link({ page: String(page + 1) })}>
              Next →
            </Link>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
