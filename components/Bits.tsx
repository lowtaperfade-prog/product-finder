import Link from 'next/link';
import type { ReactNode } from 'react';
import { sourceLabel } from '@/lib/format';

export function ScoreBadge({ score }: { score: number | null | undefined }) {
  if (score === null || score === undefined) return <span className="faint small">—</span>;
  const color = score >= 75 ? 'var(--accent)' : score >= 50 ? 'var(--warn)' : 'var(--faint)';
  return (
    <span className="score" title="Winning-product score (0–100)">
      <span className="score-num" style={{ color }}>
        {score}
      </span>
      <span className="score-bar">
        <span style={{ width: `${score}%`, background: color }} />
      </span>
    </span>
  );
}

export function SourceBadge({ source }: { source: string }) {
  return <span className={`badge ${source}`}>{sourceLabel(source)}</span>;
}

export function Thumb({ src, size = 44 }: { src: string | null | undefined; size?: number }) {
  if (!src) return <div className="thumb placeholder" style={{ width: size, height: size }}>◇</div>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="thumb" src={src} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" />;
}

export function ProductCell({ id, name, image, sub }: { id: number; name: string; image: string | null; sub?: ReactNode }) {
  return (
    <Link href={`/products/${id}`} className="prod">
      <Thumb src={image} />
      <div style={{ minWidth: 0 }}>
        <div className="prod-name">{name}</div>
        {sub ? <div className="muted small">{sub}</div> : null}
      </div>
    </Link>
  );
}

export function SetupNotice({ error }: { error?: unknown }) {
  const missingDb = !process.env.DATABASE_URL;
  return (
    <div className="notice bad">
      {missingDb ? (
        <>
          <b>Database not connected.</b> Add <code>DATABASE_URL</code> in your Vercel project settings (see the README), then redeploy.
        </>
      ) : (
        <>
          <b>Couldn&apos;t load data.</b> {String((error as Error)?.message ?? error).slice(0, 200)}
        </>
      )}
    </div>
  );
}

export function Flash({ msg }: { msg: string }) {
  if (!msg) return null;
  const map: Record<string, [string, string]> = {
    started: ['good', 'Scrape started on GitHub Actions. Results show up here in about 2–5 minutes (search) or 10–20 minutes (full run).'],
    tracked: ['good', 'Product added. It gets scraped on the next run.'],
    'bad-url': ['bad', "That doesn't look like a TikTok Shop product link."],
    'test-sent': ['good', 'Test alert sent to Discord.'],
  };
  const [kind, text] = map[msg] ?? ['bad', decodeURIComponent(msg)];
  return <div className={`notice ${kind}`}>{text}</div>;
}
