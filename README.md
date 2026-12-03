# Product Finder

A private, $0 alternative to TrendTrack and Kalodata. It pulls from free public sources, scores products, and pings you on Discord when something takes off.

| Source | What it pulls | Reliability |
|---|---|---|
| TikTok Creative Center | Top products (CTR, CVR, CPA, popularity), top ads, trending hashtags (US) | Good |
| Meta Ad Library | Active FB/IG ads per keyword, how long each has run, creatives | Good, but breaks occasionally when Meta changes its page |
| TikTok Shop | Sold counts, price, rating for listings you track, plus keyword discovery | Flaky. TikTok blocks bots, so expect some misses |

**How it works:** a scraper (Playwright) runs on free GitHub Actions every day at about 5am Pacific, and whenever you hit **Run full scrape** or **Search**. It writes to a free Neon Postgres database, and the dashboard on Vercel reads from it.

```
GitHub Actions (scraper/) ──writes──▶ Neon Postgres ◀──reads── Vercel dashboard (app/)
        ▲                                                            │
        └──────────── "Run scrape" button (workflow_dispatch) ───────┘
```

## Setup (about 15 minutes, all free)

### 1. Database: Neon
1. Sign up at [neon.tech](https://neon.tech) (free plan) and create a project. Pick region **US West** if you're on the West Coast.
2. Copy the connection string. It looks like `postgresql://user:pass@ep-xxx.us-west-2.aws.neon.tech/neondb?sslmode=require`.

Tables are created automatically on first use.

### 2. Discord alerts
In your Discord server, go to **Server Settings → Integrations → Webhooks → New Webhook**, pick a channel, then **Copy Webhook URL**.

### 3. GitHub secrets for the scraper
In this repo, go to **Settings → Secrets and variables → Actions**.
- **Secrets** tab, add:
  - `DATABASE_URL`: the Neon string
  - `DISCORD_WEBHOOK_URL`: the webhook URL
- **Variables** tab, add:
  - `APP_URL`: your Vercel URL, e.g. `https://product-finder-xyz.vercel.app` (makes the Discord alerts clickable)

### 4. GitHub token so the dashboard's buttons can start scrapes
Go to [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new) and create a **fine-grained token**:
- Repository access: **Only select repositories → product-finder**
- Permissions → Repository → **Actions: Read and write**
- Expiration: up to a year (set a reminder to renew it)

### 5. Deploy on Vercel
Import this repo at [vercel.com/new](https://vercel.com/new). The framework is auto-detected as Next.js. Add these environment variables:

| Name | Value |
|---|---|
| `APP_PASSWORD` | the password you'll log in with |
| `DATABASE_URL` | the Neon string |
| `GH_DISPATCH_TOKEN` | the token from step 4 |
| `GH_REPO` | `lowtaperfade-prog/product-finder` |
| `DISCORD_WEBHOOK_URL` | the webhook (only used by the "Send test" button) |

Deploy, log in, then hit **Run full scrape**. The first run takes 10–20 minutes. You can watch it under the repo's **Actions** tab, and its log shows up on the Search page.

## Using it
- **Dashboard:** top products by winning score, rising hashtags, newest alerts, and proven ads (30+ days running).
- **Products:** filter and sort by score, growth, Meta ad count, or volume. Paste a TikTok Shop link to **track** it daily.
- **Ad Library:** watch ads, ★ save them, and add tags, the hook, and notes. Filter by run time, saved, or tag.
- **Trends:** US hashtags with 30-day rank history.
- **Search:** scrape Meta and TikTok Shop for any keyword on demand (2–5 minutes). Tick "watch" to also track it daily.
- **Alerts:** manage watched keywords and see alert history.

## Winning score (0–100)
| Signal | Weight | Meaning |
|---|---|---|
| Momentum | 30% | Growth in units sold (Shop) or popularity (Creative Center) over about 7 days |
| Ad activity | 25% | Number of active Meta ads for it (50+ = max) |
| Ad longevity | 20% | Median days those ads have run (60+ = max). Advertisers don't keep paying for losing ads. |
| Engagement | 15% | CTR/CVR, or rating and reviews |
| Freshness | 10% | Newly found products get a boost |

Missing signals are skipped and the rest are re-weighted. Scores are capped at 30 with one signal and 70 with two, so thin data can't look like a winner. You can tune this in `scraper/src/score.ts`.

## Alerts (Discord)
- 🔥 Score reaches 75+ (`HOT_SCORE`, at most once a week per product)
- 📈 Score jumps 15+ in a day (`SCORE_JUMP`)
- 💸 TikTok Shop sold count jumps by 30% and at least 100 units in a day
- 🎯 New ads for a watched keyword
- #️⃣ Hashtag climbs 20+ places into the top 50

## Good to know
- **Cost is $0.** GitHub Actions is free and unlimited for public repos, and Neon and Vercel Hobby are free.
- **Scheduled runs pause** if the repo has no commits for 60 days (a GitHub rule). Re-enable them in the Actions tab.
- **Video links expire.** TikTok and Meta sign their video URLs, so old ads may not play inline. "Original ↗" always works.
- **Scraping is against TikTok's and Meta's terms.** This is built for personal, low-volume use. Don't resell the data.
- **When a source breaks,** that step logs an error and the rest of the run continues. Check the run log on the Search page.

## Run the scraper locally (optional)
```bash
cd scraper && npm install && npx playwright install chromium
DATABASE_URL=... npx tsx src/run.ts daily
MODE=search KEYWORD="led face mask" DATABASE_URL=... npx tsx src/run.ts
```
