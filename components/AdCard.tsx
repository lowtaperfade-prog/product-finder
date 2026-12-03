import { toggleSaveAd, updateAdMeta } from '@/app/actions';
import { daysSince, fmtNum } from '@/lib/format';
import { SourceBadge } from './Bits';

export type AdRow = {
  id: number;
  source: string;
  external_id: string;
  advertiser: string | null;
  title: string | null;
  body: string | null;
  landing_url: string | null;
  video_url: string | null;
  cover_url: string | null;
  started_at: string | null;
  active: boolean;
  likes: number | null;
  ctr: number | null;
  keyword: string | null;
  platforms: string[] | null;
  saved: boolean;
  tags: string[];
  hook: string | null;
  notes: string | null;
};

export function originalUrl(ad: Pick<AdRow, 'source' | 'external_id'>) {
  return ad.source === 'meta'
    ? `https://www.facebook.com/ads/library/?id=${ad.external_id}`
    : `https://ads.tiktok.com/business/creativecenter/topads/${ad.external_id}/pc/en`;
}

export function AdCard({ ad }: { ad: AdRow }) {
  const days = daysSince(ad.started_at);
  return (
    <div className="card adcard">
      <div className="admedia">
        {ad.video_url ? (
          <video src={ad.video_url} poster={ad.cover_url ?? undefined} controls preload="none" playsInline />
        ) : ad.cover_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={ad.cover_url} alt="" loading="lazy" referrerPolicy="no-referrer" />
        ) : (
          <div className="empty small">No preview</div>
        )}
        <div className="over">
          <SourceBadge source={ad.source} />
          {days !== null ? <span className={`days${days >= 30 ? ' proven' : ''}`}>{days}d running</span> : null}
        </div>
      </div>
      <div className="adbody">
        <div className="adtitle">{ad.advertiser || ad.title || 'Unknown advertiser'}</div>
        {ad.hook ? <div className="hook">Hook: {ad.hook}</div> : null}
        <div className="adcopy">{ad.body || ad.title || ''}</div>
        <div className="toolbar small muted">
          {ad.likes != null ? <span>♥ {fmtNum(ad.likes)}</span> : null}
          {ad.ctr != null ? <span>CTR {ad.ctr.toFixed(2)}%</span> : null}
          {ad.platforms?.length ? <span>{ad.platforms.join(' · ')}</span> : null}
          {ad.keyword ? <span className="chip">{ad.keyword}</span> : null}
          {ad.tags.map((t) => (
            <span key={t} className="chip on">
              {t}
            </span>
          ))}
        </div>
        <div className="adfoot">
          <form action={toggleSaveAd}>
            <input type="hidden" name="id" value={ad.id} />
            <button className={`btn sm${ad.saved ? '' : ' ghost'}`} type="submit">
              {ad.saved ? '★ Saved' : '☆ Save'}
            </button>
          </form>
          <div className="toolbar small">
            {ad.landing_url ? (
              <a href={ad.landing_url} target="_blank" rel="noreferrer" className="muted">
                Store ↗
              </a>
            ) : null}
            <a href={originalUrl(ad)} target="_blank" rel="noreferrer" className="muted">
              Original ↗
            </a>
          </div>
        </div>
        <details className="edit">
          <summary>✎ Tags, hook &amp; notes</summary>
          <form action={updateAdMeta}>
            <input type="hidden" name="id" value={ad.id} />
            <input className="input" name="tags" placeholder="tags, comma separated" defaultValue={ad.tags.join(', ')} />
            <input className="input" name="hook" placeholder="What's the hook?" defaultValue={ad.hook ?? ''} />
            <textarea className="input" name="notes" rows={2} placeholder="Notes" defaultValue={ad.notes ?? ''} />
            <button className="btn sm" type="submit">
              Save notes
            </button>
          </form>
        </details>
      </div>
    </div>
  );
}
