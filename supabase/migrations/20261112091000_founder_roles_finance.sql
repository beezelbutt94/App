-- Founder-only administration: who the founder is, the roles the founder can hand out, blocked accounts, and the
-- money ledger of the project. Nothing here is writable from the apps: every change goes through the backend's
-- admin API (service role) after it has verified the founder's live session.

-- ---------------------------------------------------------------------------------------------------- founder
-- The founder is one account: it holds an app_admins grant AND its verified e-mail is the founder's address.
create or replace function public.is_founder_user(uid uuid) returns boolean
language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from public.app_admins a join auth.users u on u.id = a.user_id
    where a.user_id = uid and lower(u.email) = 'bigar1234@gmail.com' and u.email_confirmed_at is not null);
$$;
revoke execute on function public.is_founder_user(uuid) from public, anon, authenticated;

create or replace function public.am_i_founder() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_founder_user((select auth.uid()));
$$;
revoke execute on function public.am_i_founder() from public, anon;
grant execute on function public.am_i_founder() to authenticated;

-- ------------------------------------------------------------------------------------------------------ roles
--   tester     full Premium without a subscription, to try the product (optionally until expires_at)
--   moderator  may review forum posts, replies and reports; no dashboard, no user data
create table if not exists public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('tester', 'moderator')),
  granted_by uuid references public.profiles (id) on delete set null,
  granted_at timestamptz not null default now(),
  expires_at timestamptz,
  note text check (note is null or char_length(note) <= 300),
  primary key (user_id, role)
);
alter table public.user_roles enable row level security;
revoke all on public.user_roles from anon, authenticated;
grant select on public.user_roles to authenticated;
drop policy if exists user_roles_own on public.user_roles;
create policy user_roles_own on public.user_roles for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.has_role(uid uuid, wanted text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = uid and r.role = wanted and (r.expires_at is null or r.expires_at > now()));
$$;
revoke execute on function public.has_role(uuid, text) from public, anon, authenticated;

-- Premium: a paid or trial subscription, an administrator, or a tester the founder invited.
create or replace function public.has_active_subscription(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_app_admin(uid) or public.has_role(uid, 'tester') or exists (
    select 1 from public.subscriptions s
    where s.user_id = uid
      and s.status in ('active', 'trialing')
      and (s.current_period_end is null or s.current_period_end > now())
  );
$$;

create or replace function public.am_i_moderator() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_app_admin((select auth.uid())) or public.has_role((select auth.uid()), 'moderator');
$$;
revoke execute on function public.am_i_moderator() from public, anon;
grant execute on function public.am_i_moderator() to authenticated;

-- Forum moderation follows the moderator role (administrators included) instead of administrators only.
drop policy if exists forum_posts_admin on public.forum_posts;
create policy forum_posts_admin on public.forum_posts
  for select to authenticated using ((select public.am_i_moderator()));
drop policy if exists forum_posts_moderate on public.forum_posts;
create policy forum_posts_moderate on public.forum_posts
  for update to authenticated using ((select public.am_i_moderator())) with check ((select public.am_i_moderator()));
drop policy if exists forum_replies_admin on public.forum_replies;
create policy forum_replies_admin on public.forum_replies
  for select to authenticated using ((select public.am_i_moderator()));
drop policy if exists forum_replies_moderate on public.forum_replies;
create policy forum_replies_moderate on public.forum_replies
  for update to authenticated using ((select public.am_i_moderator())) with check ((select public.am_i_moderator()));
drop policy if exists forum_reports_admin on public.forum_reports;
create policy forum_reports_admin on public.forum_reports
  for select to authenticated using ((select public.am_i_moderator()));
drop policy if exists forum_reports_moderate on public.forum_reports;
create policy forum_reports_moderate on public.forum_reports
  for update to authenticated using ((select public.am_i_moderator())) with check ((select public.am_i_moderator()));

-- ----------------------------------------------------------------------------------------------------- blocks
-- Why and when an account was blocked. The block itself is a Supabase Auth ban set by the backend; this is the record.
create table if not exists public.user_blocks (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  reason text check (reason is null or char_length(reason) <= 300),
  blocked_by uuid references public.profiles (id) on delete set null,
  blocked_at timestamptz not null default now()
);
alter table public.user_blocks enable row level security;
revoke all on public.user_blocks from anon, authenticated; -- no policies: service role only

-- End every session of a blocked account at once, so the API stops answering before its token would expire.
create or replace function public.revoke_user_sessions(p_user uuid) returns integer
language plpgsql security definer set search_path = public, auth as $$
declare removed integer;
begin
  delete from auth.sessions where user_id = p_user;
  get diagnostics removed = row_count;
  return removed;
end $$;
revoke execute on function public.revoke_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.revoke_user_sessions(uuid) to service_role;

-- A blocked account loses the founder-granted roles' effects as well.
create or replace function public.is_blocked(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_blocks b where b.user_id = uid);
$$;
revoke execute on function public.is_blocked(uuid) from public, anon, authenticated;
grant execute on function public.is_blocked(uuid) to service_role;

-- ---------------------------------------------------------------------------------------------------- finance
-- One ledger for the project's money. Amounts are integer cents; every row also carries its value in euro cents at
-- the rate used when it was entered, so reports never re-convert history.
--   expense  what the project paid (hosting, data, tools, payment fees...)
--   income   what customers paid (Stripe charges, or entered by hand)
--   refund   money returned to customers; reduces income
create table if not exists public.finance_entries (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('expense', 'income', 'refund')),
  category text not null check (char_length(category) between 1 and 40),
  vendor text not null check (char_length(vendor) between 1 and 80),
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 100000000),
  currency text not null default 'EUR' check (currency in ('EUR', 'USD')),
  eur_cents bigint not null check (eur_cents > 0 and eur_cents <= 100000000),
  occurred_on date not null,
  note text check (note is null or char_length(note) <= 500),
  source text not null default 'manual' check (source in ('manual', 'stripe')),
  external_id text unique,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((source = 'stripe') = (external_id is not null))
);
create index if not exists finance_entries_occurred_on on public.finance_entries (occurred_on desc);
alter table public.finance_entries enable row level security;
revoke all on public.finance_entries from anon, authenticated; -- no policies: service role only

-- Tax rates are the founder's to set with an accountant; until then reports show no after-tax figures.
create table if not exists public.finance_settings (
  singleton boolean primary key default true check (singleton),
  vat_rate_pct numeric(5, 2) check (vat_rate_pct is null or vat_rate_pct between 0 and 100),
  income_tax_rate_pct numeric(5, 2) check (income_tax_rate_pct is null or income_tax_rate_pct between 0 and 100),
  usd_to_eur numeric(10, 6) check (usd_to_eur is null or usd_to_eur between 0.1 and 10),
  updated_at timestamptz not null default now()
);
insert into public.finance_settings (singleton) values (true) on conflict do nothing;
alter table public.finance_settings enable row level security;
revoke all on public.finance_settings from anon, authenticated; -- no policies: service role only

-- What the founder did, for the record: every role change, block and ledger edit.
create table if not exists public.admin_audit (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null check (char_length(action) between 1 and 60),
  target_user_id uuid,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_created_at on public.admin_audit (created_at desc);
alter table public.admin_audit enable row level security;
revoke all on public.admin_audit from anon, authenticated; -- no policies: service role only
