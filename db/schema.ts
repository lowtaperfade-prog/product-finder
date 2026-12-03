// Single source of truth for the database. Every statement is idempotent,
// so the scraper runs it at the start of each job and the app can run it too.
export const SCHEMA_SQL = `
create table if not exists products (
  id bigserial primary key,
  source text not null,                -- 'tt_cc' (Creative Center top products) | 'tt_shop' (TikTok Shop listing)
  external_id text not null,
  name text not null,
  category text,
  image_url text,
  url text,
  price numeric,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  score int,
  score_breakdown jsonb,
  tracked boolean not null default false,
  unique (source, external_id)
);

create table if not exists product_snapshots (
  product_id bigint not null references products(id) on delete cascade,
  captured_on date not null default current_date,
  sold_count bigint,
  ad_count int,
  popularity numeric,
  ctr numeric,
  cvr numeric,
  cpa numeric,
  post_count bigint,
  engagement bigint,
  rating numeric,
  review_count bigint,
  price numeric,
  score int,
  primary key (product_id, captured_on)
);

create table if not exists ads (
  id bigserial primary key,
  source text not null,                -- 'tt_cc' | 'meta'
  external_id text not null,
  advertiser text,
  title text,
  body text,
  landing_url text,
  video_url text,
  cover_url text,
  started_at date,
  active boolean not null default true,
  likes bigint,
  ctr numeric,
  industry text,
  keyword text,
  platforms text[],
  raw jsonb,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  saved boolean not null default false,
  tags text[] not null default '{}',
  hook text,
  notes text,
  product_id bigint references products(id) on delete set null,
  unique (source, external_id)
);
create index if not exists ads_keyword_idx on ads (lower(keyword));
create index if not exists ads_product_idx on ads (product_id);

create table if not exists hashtags (
  id bigserial primary key,
  name text not null unique,
  industry text,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

create table if not exists hashtag_snapshots (
  hashtag_id bigint not null references hashtags(id) on delete cascade,
  captured_on date not null default current_date,
  rank int,
  posts bigint,
  views bigint,
  rank_change int,
  primary key (hashtag_id, captured_on)
);

create table if not exists watch_keywords (
  id bigserial primary key,
  keyword text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists alerts (
  id bigserial primary key,
  kind text not null,                  -- hot_product | score_jump | sales_spike | keyword_ads | hashtag_rising
  title text not null,
  detail text,
  link text,
  created_at timestamptz not null default now(),
  sent boolean not null default false,
  dedupe_key text unique
);

create table if not exists scrape_runs (
  id bigserial primary key,
  mode text not null,
  keyword text,
  status text not null default 'running', -- running | ok | partial | failed
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  summary jsonb,
  log text
);
`;
