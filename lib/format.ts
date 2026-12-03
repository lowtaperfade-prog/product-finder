export function fmtNum(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(digits).replace(/\.0$/, '') + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(digits).replace(/\.0$/, '') + 'M';
  if (a >= 1e3) return (n / 1e3).toFixed(digits).replace(/\.0$/, '') + 'K';
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export function fmtPct(n: number | null | undefined, signed = true): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const v = n * 100;
  const s = Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1);
  return (signed && v > 0 ? '+' : '') + s + '%';
}

export function fmtMoney(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return '$' + n.toFixed(2);
}

export function daysSince(date: string | Date | null | undefined): number | null {
  if (!date) return null;
  const d = typeof date === 'string' ? new Date(date + (date.length === 10 ? 'T00:00:00Z' : '')) : date;
  const ms = Date.now() - d.getTime();
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.floor(ms / 86_400_000));
}

export function timeAgo(date: string | Date | null | undefined): string {
  if (!date) return 'never';
  const d = typeof date === 'string' ? new Date(date) : date;
  const s = Math.floor((Date.now() - d.getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function growth(series: (number | null)[] | null | undefined): number | null {
  const v = (series ?? []).filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  if (v.length < 2 || v[0] <= 0) return null;
  return (v[v.length - 1] - v[0]) / v[0];
}

export function sourceLabel(s: string): string {
  switch (s) {
    case 'tt_cc':
      return 'TikTok CC';
    case 'tt_shop':
      return 'TikTok Shop';
    case 'meta':
      return 'Meta';
    default:
      return s;
  }
}

export function str(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? '';
}
