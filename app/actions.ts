'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { q } from '@/lib/db';
import { sendDiscord } from '@/lib/discord';
import { dispatchScrape } from '@/lib/github';

function id(fd: FormData) {
  const n = Number(fd.get('id'));
  if (!Number.isInteger(n)) throw new Error('bad id');
  return n;
}

export async function toggleSaveAd(fd: FormData) {
  await q(`update ads set saved = not saved where id = $1`, [id(fd)]);
  revalidatePath('/ads');
  revalidatePath('/');
}

export async function updateAdMeta(fd: FormData) {
  const tags = String(fd.get('tags') ?? '')
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 12);
  const hook = String(fd.get('hook') ?? '').trim() || null;
  const notes = String(fd.get('notes') ?? '').trim() || null;
  await q(`update ads set tags = $2, hook = $3, notes = $4, saved = true where id = $1`, [id(fd), tags, hook, notes]);
  revalidatePath('/ads');
}

export async function toggleTrackProduct(fd: FormData) {
  const pid = id(fd);
  await q(`update products set tracked = not tracked where id = $1`, [pid]);
  revalidatePath(`/products/${pid}`);
  revalidatePath('/products');
}

export async function addTrackedProduct(fd: FormData) {
  const url = String(fd.get('url') ?? '').trim();
  const m = url.match(/\/product\/(\d{10,})/) || url.match(/\/pdp\/(?:[^/?#]+\/)?(\d{10,})/) || url.match(/(\d{15,})/);
  if (!m || !/tiktok/i.test(url)) redirect('/products?msg=bad-url');
  await q(
    `insert into products (source, external_id, name, url, tracked) values ('tt_shop', $1, 'Pending first scrape', $2, true)
     on conflict (source, external_id) do update set tracked = true, url = excluded.url`,
    [m![1], url.split('?')[0]],
  );
  revalidatePath('/products');
  redirect('/products?msg=tracked');
}

export async function addKeyword(fd: FormData) {
  const kw = String(fd.get('keyword') ?? '').trim().toLowerCase().slice(0, 80);
  if (kw) await q(`insert into watch_keywords (keyword) values ($1) on conflict do nothing`, [kw]);
  revalidatePath('/alerts');
}

export async function removeKeyword(fd: FormData) {
  await q(`delete from watch_keywords where id = $1`, [id(fd)]);
  revalidatePath('/alerts');
}

export async function runScrape(fd: FormData) {
  const mode = fd.get('mode') === 'search' ? 'search' : 'daily';
  const keyword = String(fd.get('keyword') ?? '').trim().slice(0, 80);
  if (mode === 'search' && !keyword) redirect('/search');
  if (mode === 'search' && fd.get('watch') === 'on') {
    await q(`insert into watch_keywords (keyword) values ($1) on conflict do nothing`, [keyword.toLowerCase()]);
  }
  const res = await dispatchScrape(mode, keyword);
  const qs = new URLSearchParams();
  if (keyword) qs.set('q', keyword);
  qs.set('msg', res.ok ? 'started' : encodeURIComponent(res.error ?? 'Could not start the scrape'));
  redirect(`/search?${qs.toString()}`);
}

export async function sendTestAlert() {
  const res = await sendDiscord('', [{ title: '✅ Product Finder is connected', description: 'Alerts will show up here.', color: 0xff3d71 }]);
  redirect(`/alerts?msg=${res.ok ? 'test-sent' : encodeURIComponent(res.error ?? 'Failed')}`);
}
