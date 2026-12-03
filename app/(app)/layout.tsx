import type { ReactNode } from 'react';
import { runScrape } from '@/app/actions';
import { SubmitButton } from '@/components/Client';
import { Sidebar } from '@/components/Sidebar';
import { dbConfigured, q } from '@/lib/db';
import { timeAgo } from '@/lib/format';

export const dynamic = 'force-dynamic';

async function lastRun() {
  if (!dbConfigured()) return null;
  try {
    const rows = await q<{ mode: string; status: string; started_at: Date; finished_at: Date | null }>(
      `select mode, status, started_at, finished_at from scrape_runs order by started_at desc limit 1`,
    );
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  const run = await lastRun();
  return (
    <div className="shell">
      <Sidebar />
      <div className="main">
        <header className="topbar">
          <div className="small muted">
            {run ? (
              <>
                Last scrape: <span className={`badge ${run.status}`}>{run.status}</span> {run.mode} · {timeAgo(run.finished_at ?? run.started_at)}
              </>
            ) : (
              'No scrapes yet'
            )}
          </div>
          <form action={runScrape}>
            <input type="hidden" name="mode" value="daily" />
            <SubmitButton className="btn sm" pendingText="Starting…">
              ↻ Run full scrape
            </SubmitButton>
          </form>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
