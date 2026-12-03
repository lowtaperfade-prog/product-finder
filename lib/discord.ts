export async function sendDiscord(content: string, embeds: Record<string, unknown>[] = []): Promise<{ ok: boolean; error?: string }> {
  const url = process.env.DISCORD_WEBHOOK_URL;
  if (!url) return { ok: false, error: 'DISCORD_WEBHOOK_URL is not set in Vercel.' };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'Product Finder', content, embeds }),
    cache: 'no-store',
  });
  if (res.ok) return { ok: true };
  return { ok: false, error: `Discord returned ${res.status}` };
}
