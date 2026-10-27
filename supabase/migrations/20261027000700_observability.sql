-- AI cost tracking and error log for the admin dashboard and the maintenance agent.

create table public.ai_usage (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid references public.profiles (id) on delete set null,
  menu_id uuid references public.menus (id) on delete set null,
  agent text not null check (agent in ('structurer', 'nutrition', 'chef')),
  model text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cache_read_tokens int not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  stop_reason text
);
create index ai_usage_created_idx on public.ai_usage (created_at desc);
create index ai_usage_user_idx on public.ai_usage (user_id, created_at desc);

create table public.app_errors (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  source text not null check (source in ('backend', 'edge', 'scraper', 'android', 'web')),
  level text not null default 'error' check (level in ('warning', 'error', 'fatal')),
  route text,
  message text not null,
  fingerprint text not null,            -- groups repeats of the same error
  context jsonb,
  user_id uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz
);
create index app_errors_recent_idx on public.app_errors (created_at desc) where resolved_at is null;
create index app_errors_fingerprint_idx on public.app_errors (fingerprint, created_at desc);

-- Service role only (backend, admin dashboard server side, maintenance agent).
alter table public.ai_usage enable row level security;
alter table public.app_errors enable row level security;

-- Admin dashboard aggregates (service role only).
create or replace function public.admin_metrics() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'users_total', (select count(*) from public.profiles),
    'users_30d', (select count(*) from public.profiles where created_at > now() - interval '30 days'),
    'active_subscriptions', (select count(*) from public.subscriptions
                             where status in ('active', 'trialing') and current_period_end > now()),
    'subscriptions_by_plan', (select coalesce(jsonb_object_agg(plan, n), '{}') from (
        select plan, count(*) n from public.subscriptions
        where status in ('active', 'trialing') and current_period_end > now() group by plan) p),
    -- MRR in EUR: weekly €8 x 52/12, monthly €20, yearly €200/12
    'mrr_eur', (select coalesce(round(sum(case plan when 'weekly' then 8 * 52 / 12.0
                                                    when 'monthly' then 20 else 200 / 12.0 end), 2), 0)
                from public.subscriptions where status in ('active', 'trialing') and current_period_end > now()
                  and not cancel_at_period_end),
    'refunds_30d', (select count(*) from public.subscriptions where refunded_at > now() - interval '30 days'),
    'menus_7d', (select count(*) from public.menus where created_at > now() - interval '7 days'),
    'menus_failed_7d', (select count(*) from public.menus where status = 'failed' and created_at > now() - interval '7 days'),
    'ai_cost_usd_30d', (select coalesce(round(sum(cost_usd), 2), 0) from public.ai_usage
                        where created_at > now() - interval '30 days'),
    'ai_cost_usd_per_menu_30d', (select coalesce(round(sum(cost_usd) / nullif(count(distinct menu_id), 0), 4), 0)
                                 from public.ai_usage where created_at > now() - interval '30 days'),
    'open_errors_24h', (select count(*) from public.app_errors
                        where resolved_at is null and created_at > now() - interval '24 hours')
  );
$$;

create or replace function public.admin_scraper_health(p_days int default 7)
returns table (source text, chain_code text, runs bigint, ok bigint, degraded bigint, failed bigint,
               success_rate numeric, last_ok timestamptz, last_error text)
language sql stable security definer set search_path = public as $$
  select r.source, r.chain_code, count(*),
         count(*) filter (where r.status = 'ok'),
         count(*) filter (where r.status = 'degraded'),
         count(*) filter (where r.status = 'failed'),
         round(100.0 * count(*) filter (where r.status = 'ok') / nullif(count(*), 0), 1),
         max(r.finished_at) filter (where r.status = 'ok'),
         (array_agg(r.error order by r.started_at desc) filter (where r.error is not null))[1]
  from public.scraper_runs r
  where r.started_at > now() - make_interval(days => p_days)
  group by r.source, r.chain_code
  order by r.chain_code;
$$;

create or replace function public.admin_ai_cost_by_user(p_days int default 30, p_limit int default 20)
returns table (user_id uuid, email text, menus bigint, calls bigint, input_tokens bigint, output_tokens bigint,
               cost_usd numeric)
language sql stable security definer set search_path = public as $$
  select u.user_id, p.email, count(distinct u.menu_id), count(*), sum(u.input_tokens), sum(u.output_tokens),
         round(sum(u.cost_usd), 4)
  from public.ai_usage u
  left join public.profiles p on p.id = u.user_id
  where u.created_at > now() - make_interval(days => p_days)
  group by u.user_id, p.email
  order by sum(u.cost_usd) desc
  limit least(greatest(p_limit, 1), 200);
$$;

revoke execute on function public.admin_metrics() from public, anon, authenticated;
revoke execute on function public.admin_scraper_health(int) from public, anon, authenticated;
revoke execute on function public.admin_ai_cost_by_user(int, int) from public, anon, authenticated;
