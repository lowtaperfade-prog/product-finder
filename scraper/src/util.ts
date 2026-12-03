/* eslint-disable @typescript-eslint/no-explicit-any */

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const logLines: string[] = [];
export function log(...parts: unknown[]) {
  const line = `[${new Date().toISOString().slice(11, 19)}] ` + parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ');
  console.log(line);
  logLines.push(line);
}

export function get(obj: any, path: string): any {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

/** First non-empty value among several possible field paths (APIs rename fields often). */
export function pick(obj: any, paths: string[]): any {
  for (const p of paths) {
    const v = get(obj, p);
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}

export function walk(node: any, visit: (n: any) => void, depth = 0, seen = new Set<any>()) {
  if (depth > 60 || node == null || typeof node !== 'object' || seen.has(node)) return;
  seen.add(node);
  visit(node);
  if (Array.isArray(node)) for (const x of node) walk(x, visit, depth + 1, seen);
  else for (const k of Object.keys(node)) walk(node[k], visit, depth + 1, seen);
}

export function findObjects(root: any, pred: (o: any) => boolean): any[] {
  const out: any[] = [];
  walk(root, (n) => {
    if (!Array.isArray(n)) {
      try {
        if (pred(n)) out.push(n);
      } catch {
        /* ignore */
      }
    }
  });
  return out;
}

/** Parse JSON that may be prefixed (for (;;);) or newline-delimited, as Facebook and TikTok responses often are. */
export function parseLoose(text: string): any[] {
  const t = text.replace(/^for\s*\(;;\);/, '').trim();
  if (!t || (t[0] !== '{' && t[0] !== '[')) return [];
  try {
    return [JSON.parse(t)];
  } catch {
    const out: any[] = [];
    for (const line of t.split('\n')) {
      const l = line.trim();
      if (!l || (l[0] !== '{' && l[0] !== '[')) continue;
      try {
        out.push(JSON.parse(l));
      } catch {
        /* ignore */
      }
    }
    return out;
  }
}

/** "1.2K" -> 1200, "10K+" -> 10000, "1,234 sold" -> 1234 */
export function parseCount(v: any): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v) : null;
  const s = String(v).replace(/,/g, '').trim();
  const m = s.match(/([\d.]+)\s*([KkMmBb])?/);
  if (!m) return null;
  let n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return null;
  const u = m[2]?.toUpperCase();
  if (u === 'K') n *= 1e3;
  else if (u === 'M') n *= 1e6;
  else if (u === 'B') n *= 1e9;
  return Math.round(n);
}

export function parseNum(v: any): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const m = String(v).replace(/,/g, '').match(/-?[\d.]+/);
  if (!m) return null;
  const n = parseFloat(m[0]);
  return Number.isFinite(n) ? n : null;
}

export function toDate(v: any): string | null {
  if (v === null || v === undefined || v === '') return null;
  let d: Date;
  if (typeof v === 'number') d = new Date(v < 1e12 ? v * 1000 : v);
  else if (/^\d+$/.test(String(v))) {
    const n = Number(v);
    d = new Date(n < 1e12 ? n * 1000 : n);
  } else d = new Date(String(v));
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

export function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

/** Shorten a product title into a search keyword: "Portable Mini Blender USB Rechargeable 380ml" -> "portable mini blender usb" */
export function keywordFromName(name: string, maxWords = 4): string {
  return name
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !/^\d+(ml|oz|pcs|pack|g|kg|in|cm)?$/i.test(w))
    .slice(0, maxWords)
    .join(' ')
    .trim();
}

export function str(v: any): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') return v.trim() || null;
  if (typeof v === 'object' && typeof v.text === 'string') return v.text.trim() || null;
  return String(v);
}

export function firstUrl(v: any): string | null {
  if (!v) return null;
  if (typeof v === 'string') return /^https?:\/\//.test(v) ? v : null;
  if (Array.isArray(v)) {
    for (const x of v) {
      const u = firstUrl(x);
      if (u) return u;
    }
    return null;
  }
  if (typeof v === 'object') {
    for (const k of ['url', 'url_list', '720p', '540p', '480p', 'original', 'src', 'uri']) {
      const u = firstUrl(v[k]);
      if (u) return u;
    }
    for (const k of Object.keys(v)) {
      const u = firstUrl(v[k]);
      if (u) return u;
    }
  }
  return null;
}
