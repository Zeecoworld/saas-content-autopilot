-- Run in Supabase SQL editor. Service-role key is used server-side only.
create table if not exists public.saas_profile (
  id text primary key default 'default',
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.content_bundles (
  id uuid primary key,
  status text not null check (status in ('pending_approval','approved','published','partial_failed','failed')),
  scheduled_for timestamptz,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists content_bundles_due_idx on public.content_bundles (status, scheduled_for);
alter table public.saas_profile enable row level security;
alter table public.content_bundles enable row level security;
-- No anon policies: only the service role (server-side) can read/write.

-- Closed-loop feedback engine (weekly sync-analytics).
create table if not exists public.post_metrics (
  platform text not null,
  post_id text not null,
  bundle_id uuid,
  likes integer not null default 0,
  comments integer not null default 0,
  shares integer not null default 0,
  saves integer not null default 0,
  views integer not null default 0,
  engagement_score numeric not null default 0,
  fetched_at timestamptz not null default now(),
  unavailable boolean not null default false,
  primary key (platform, post_id)
);
-- The current top-5 winning patterns, fed back into ideaGenNode.
create table if not exists public.winning_patterns (
  id text primary key default 'top5',
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.post_metrics enable row level security;
alter table public.winning_patterns enable row level security;
-- No anon policies: only the service role (server-side) can read/write.

-- Rendered videos (public so the platforms can fetch them).
insert into storage.buckets (id, name, public) values ('videos', 'videos', true) on conflict (id) do nothing;

-- One publish run per bundle at a time.
create table if not exists public.publish_locks (
  bundle_id uuid primary key,
  locked_at timestamptz not null default now()
);
alter table public.publish_locks enable row level security;
