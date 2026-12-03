import { q } from './db.ts';
import { log } from './util.ts';

const HOT_SCORE = Number(process.env.HOT_SCORE ?? 75);
const JUMP = Number(process.env.SCORE_JUMP ?? 15);
const APP_URL = (process.env.APP_URL ?? '').replace(/\/$/, '');

async function add(kind: string, title: string, detail: string, link: string | null, dedupe: string) {
  await q(
    `insert into alerts (kind, title, detail, link, dedupe_key) values ($1,$2,$3,$4,$5) on conflict (dedupe_key) do nothing`,
    [kind, title, detail, link, dedupe],
  );
}

export async function generateAlerts(searchKeyword: string | null) {
  const today = new Date().toISOString().slice(0, 10);
  const week = `${new Date().getUTCFullYear()}-w${Math.ceil((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 1)) / 604_800_000)}`;

  // 1) Hot products
  for (const p of await q<{ id: number; name: string; score: number }>(`select id, name, score from products where score >= $1`, [HOT_SCORE])) {
    await add('hot_product', `🔥 ${p.name}`, `Winning score ${p.score}/100`, `/products/${p.id}`, `hot:${p.id}:${week}`);
  }

  // 2) Score jumps vs. the previous snapshot
  const jumps = await q<{ id: number; name: string; now: number; prev: number }>(
    `select p.id, p.name, t.score as now, y.score as prev
       from products p
       join product_snapshots t on t.product_id = p.id and t.captured_on = current_date
       join lateral (select score from product_snapshots where product_id = p.id and captured_on < current_date and score is not null
                     order by captured_on desc limit 1) y on true
      where t.score - y.score >= $1`,
    [JUMP],
  );
  for (const j of jumps) {
    await add('score_jump', `📈 ${j.name}`, `Score jumped ${j.prev} → ${j.now}`, `/products/${j.id}`, `jump:${j.id}:${today}`);
  }

  // 3) TikTok Shop sales spikes
  const spikes = await q<{ id: number; name: string; now: number; prev: number }>(
    `select p.id, p.name, t.sold_count as now, y.sold_count as prev
       from products p
       join product_snapshots t on t.product_id = p.id and t.captured_on = current_date
       join lateral (select sold_count from product_snapshots where product_id = p.id and captured_on < current_date and sold_count is not null
                     order by captured_on desc limit 1) y on true
      where p.source = 'tt_shop' and t.sold_count - y.sold_count >= greatest(100, y.sold_count * 0.3)`,
  );
  for (const s of spikes) {
    await add('sales_spike', `💸 ${s.name}`, `Sold count ${s.prev.toLocaleString()} → ${s.now.toLocaleString()}`, `/products/${s.id}`, `sales:${s.id}:${today}`);
  }

  // 4) New ads for watched keywords (and the on-demand search keyword)
  const kws = (await q<{ keyword: string }>(`select keyword from watch_keywords`)).map((r) => r.keyword);
  if (searchKeyword) kws.push(searchKeyword);
  for (const kw of new Set(kws.map((k) => k.toLowerCase()))) {
    const [r] = await q<{ fresh: number; proven: number }>(
      `select count(*) filter (where first_seen::date = current_date)::int as fresh,
              count(*) filter (where first_seen::date = current_date and current_date - started_at >= 30)::int as proven
         from ads where lower(keyword) = $1`,
      [kw],
    );
    if (r && r.fresh > 0) {
      await add(
        'keyword_ads',
        `🎯 "${kw}": ${r.fresh} new ads`,
        r.proven ? `${r.proven} of them have been running 30+ days` : 'None running 30+ days yet',
        `/ads?q=${encodeURIComponent(kw)}`,
        `kw:${kw}:${today}`,
      );
    }
  }

  // 5) Hashtags climbing fast into the top 50
  const tags = await q<{ id: number; name: string; rank: number; rank_change: number }>(
    `select h.id, h.name, s.rank, s.rank_change from hashtag_snapshots s join hashtags h on h.id = s.hashtag_id
      where s.captured_on = current_date and s.rank <= 50 and s.rank_change >= 20`,
  );
  for (const t of tags) {
    await add('hashtag_rising', `#${t.name}`, `Up ${t.rank_change} places to #${t.rank}`, `/trends`, `tag:${t.id}:${today}`);
  }
}

export async function sendAlerts() {
  const url = process.env.DISCORD_WEBHOOK_URL;
  const pending = await q<{ id: number; title: string; detail: string | null; link: string | null; kind: string }>(
    `select id, title, detail, link, kind from alerts where not sent order by created_at limit 40`,
  );
  if (!pending.length) return;
  if (!url) {
    log(`${pending.length} alerts waiting (no DISCORD_WEBHOOK_URL set, so they stay in the dashboard only)`);
    return;
  }
  const colors: Record<string, number> = { hot_product: 0xff3d71, score_jump: 0x22c55e, sales_spike: 0xf5b301, keyword_ads: 0x7c5cff, hashtag_rising: 0x00c2d1 };
  for (let i = 0; i < pending.length; i += 10) {
    const batch = pending.slice(i, i + 10);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'Product Finder',
        embeds: batch.map((a) => ({
          title: a.title.slice(0, 250),
          description: a.detail ?? undefined,
          url: APP_URL && a.link ? APP_URL + a.link : undefined,
          color: colors[a.kind] ?? 0x888888,
        })),
      }),
    });
    if (!res.ok) {
      log(`Discord webhook failed: ${res.status}`);
      return;
    }
    await q(`update alerts set sent = true where id = any($1)`, [batch.map((a) => a.id)]);
    await new Promise((r) => setTimeout(r, 1200));
  }
  log(`Sent ${pending.length} alerts to Discord`);
}
