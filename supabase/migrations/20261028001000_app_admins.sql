-- Administrators: full Premium without a subscription (menus of any length, unlimited plans and swaps), and an
-- "Administrator" badge in the app. The web admin dashboard keeps its own allowlist (ADMIN_EMAILS in Vercel).
-- Grant or revoke in the SQL editor:  insert into public.app_admins (user_id) select id from auth.users where email = '…';

create table public.app_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  granted_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated; -- no policies: service role and the functions below only

create or replace function public.is_app_admin(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_admins a where a.user_id = uid);
$$;
revoke execute on function public.is_app_admin(uuid) from public, anon, authenticated;

-- Same as before, plus administrators.
create or replace function public.has_active_subscription(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_app_admin(uid) or exists (
    select 1 from public.subscriptions s
    where s.user_id = uid
      and s.status in ('active', 'trialing')
      and (s.current_period_end is null or s.current_period_end > now())
  );
$$;

-- The app may only ask about itself.
create or replace function public.am_i_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_app_admin((select auth.uid()));
$$;
revoke execute on function public.am_i_admin() from public, anon;
grant execute on function public.am_i_admin() to authenticated;

-- The owner's account.
insert into public.app_admins (user_id)
select p.id from public.profiles p join auth.users u on u.id = p.id
where lower(u.email) = 'bigar1234@gmail.com'
on conflict do nothing;
