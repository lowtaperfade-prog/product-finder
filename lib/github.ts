// Starts the scraper workflow on GitHub Actions (free), which is where the browser-based scraping runs.
export async function dispatchScrape(mode: 'daily' | 'search', keyword = ''): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.GH_DISPATCH_TOKEN;
  const repo = process.env.GH_REPO; // e.g. lowtaperfade-prog/product-finder
  const ref = process.env.GH_BRANCH || 'main';
  if (!token || !repo) return { ok: false, error: 'GH_DISPATCH_TOKEN and GH_REPO must be set in Vercel.' };

  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/scrape.yml/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ref, inputs: { mode, keyword } }),
    cache: 'no-store',
  });
  if (res.status === 204) return { ok: true };
  const text = await res.text().catch(() => '');
  return { ok: false, error: `GitHub returned ${res.status}: ${text.slice(0, 200)}` };
}
