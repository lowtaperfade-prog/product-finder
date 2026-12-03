import Link from 'next/link';
import { addKeyword, removeKeyword, sendTestAlert } from '@/app/actions';
import { Flash, SetupNotice } from '@/components/Bits';
import { SubmitButton } from '@/components/Client';
import { dbConfigured, q } from '@/lib/db';
import { str, timeAgo } from '@/lib/format';

export const dynamic = 'force-dynamic';

type Kw = { id: number; keyword: string; ads: number };
type Alert = { id: number; kind: string; title: string; detail: string | null; link: string | null; created_at: Date; sent: boolean };

const KINDS: Record<string, string> = {
  hot_product: 'Hot product',
  score_jump: 'Score jump',
  sales_spike: 'Sales spike',
  keyword_ads: 'Keyword ads',
  hashtag_rising: 'Hashtag rising',
};

export default async function AlertsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const msg = str(sp.msg);
  if (!dbConfigured()) return <SetupNotice />;

  let kws: Kw[] = [];
  let alerts: Alert[] = [];
  try {
    kws = await q<Kw>(
      `select w.id, w.keyword, (select count(*) from ads a where lower(a.keyword) = w.keyword)::int as ads from watch_keywords w order by w.created_at desc`,
    );
    alerts = await q<Alert>(`select * from alerts order by created_at desc limit 100`);
  } catch (e) {
    return <SetupNotice error={e} />;
  }
  const discord = Boolean(process.env.DISCORD_WEBHOOK_URL);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Alerts</h1>
          <p>You get pinged on Discord when a product turns hot, a score or sales jump, a watched keyword gets new ads, or a hashtag climbs fast.</p>
        </div>
        <form action={sendTestAlert}>
          <SubmitButton className="btn ghost sm" pendingText="Sending…">
            Send test to Discord
          </SubmitButton>
        </form>
      </div>
      <Flash msg={msg} />
      {!discord ? (
        <div className="notice">
          Discord isn&apos;t connected in Vercel yet. Alerts still show below. Add <code>DISCORD_WEBHOOK_URL</code> to Vercel and GitHub secrets to get pings.
        </div>
      ) : null}

      <div className="grid cols-2">
        <div className="card">
          <div className="card-head">
            <h2>Alert history</h2>
          </div>
          <div className="list">
            {alerts.map((a) => (
              <Link key={a.id} href={a.link ?? '#'} className="list-row">
                <div style={{ minWidth: 0 }}>
                  <div>{a.title}</div>
                  <div className="small muted">
                    {KINDS[a.kind] ?? a.kind} · {a.detail}
                  </div>
                </div>
                <div className="toolbar small faint" style={{ flexWrap: 'nowrap' }}>
                  {a.sent ? <span title="Sent to Discord">✓</span> : null}
                  {timeAgo(a.created_at)}
                </div>
              </Link>
            ))}
            {!alerts.length ? <div className="empty small">No alerts yet.</div> : null}
          </div>
        </div>

        <div className="card" style={{ alignSelf: 'start' }}>
          <div className="card-head">
            <h2>Watched keywords</h2>
          </div>
          <div className="card-pad">
            <form action={addKeyword} className="toolbar">
              <input className="input" name="keyword" placeholder="e.g. magnetic phone mount" style={{ flex: 1 }} required />
              <SubmitButton className="btn sm" pendingText="…">
                Add
              </SubmitButton>
            </form>
            <p className="small faint">Every daily scrape searches Meta Ads and TikTok Shop for these and alerts you about new ads.</p>
          </div>
          <div className="list">
            {kws.map((k) => (
              <div key={k.id} className="list-row">
                <Link href={`/search?q=${encodeURIComponent(k.keyword)}`}>
                  {k.keyword} <span className="small muted">· {k.ads} ads</span>
                </Link>
                <form action={removeKeyword}>
                  <input type="hidden" name="id" value={k.id} />
                  <button className="btn ghost sm" type="submit">
                    Remove
                  </button>
                </form>
              </div>
            ))}
            {!kws.length ? <div className="empty small">No keywords yet.</div> : null}
          </div>
        </div>
      </div>
    </>
  );
}
