import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { log, parseLoose } from './util.ts';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export async function launch(): Promise<{ browser: Browser; context: BrowserContext }> {
  const browser = await chromium.launch({
    headless: true,
    args: ['--disable-blink-features=AutomationControlled'],
  });
  const context = await browser.newContext({
    userAgent: UA,
    locale: 'en-US',
    timezoneId: 'America/New_York',
    viewport: { width: 1366, height: 900 },
  });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  });
  // Skip downloading videos and fonts: we only need the data, which saves a lot of time.
  await context.route('**/*', (route) => {
    const t = route.request().resourceType();
    if (t === 'media' || t === 'font') return route.abort();
    return route.continue();
  });
  return { browser, context };
}

/** Clicks away cookie banners / login nags if they show up. */
export async function dismissPopups(page: Page) {
  for (const re of [/^accept all$/i, /allow all cookies/i, /^got it$/i, /^accept$/i, /^not now$/i, /^close$/i]) {
    const btn = page.getByRole('button', { name: re }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click({ timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(500);
    }
  }
}

/** Records the JSON bodies of every response whose URL passes `match` while the page is open. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function collectJson(page: Page, match: (url: string) => boolean): any[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const docs: any[] = [];
  page.on('response', async (res) => {
    const url = res.url();
    if (!match(url)) return;
    try {
      const text = await res.text();
      docs.push(...parseLoose(text));
    } catch {
      /* body not available (redirect etc.) */
    }
  });
  return docs;
}

/** JSON embedded in the HTML (server-rendered data). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function embeddedJson(page: Page): Promise<any[]> {
  const texts = await page
    .$$eval('script[type="application/json"], script#__NEXT_DATA__, script#__MODERN_ROUTER_DATA__, script#__UNIVERSAL_DATA_FOR_REHYDRATION__', (els) =>
      els.map((e) => e.textContent || ''),
    )
    .catch(() => [] as string[]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const out: any[] = [];
  for (const t of texts) out.push(...parseLoose(t));
  return out;
}

export async function withPage<T>(context: BrowserContext, fn: (page: Page) => Promise<T>): Promise<T> {
  const page = await context.newPage();
  try {
    return await fn(page);
  } finally {
    await page.close().catch(() => {});
  }
}

export async function safeGoto(page: Page, url: string) {
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    return true;
  } catch (e) {
    log('  goto failed:', url, String(e).slice(0, 160));
    return false;
  }
}
