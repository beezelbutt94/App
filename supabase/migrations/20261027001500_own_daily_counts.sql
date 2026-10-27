-- The daily-limit helpers took a user id, so any signed-in user could read how many tickets or store
-- requests another account filed today. They now count the caller's own rows only.

drop policy store_requests_insert_own on public.store_requests;
drop policy support_tickets_insert_own on public.support_tickets;
drop function public.store_requests_today(uuid);
drop function public.support_tickets_today(uuid);

-- Counted outside row level security (a policy may not query its own table).
create function public.my_store_requests_today() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.store_requests
  where user_id = (select auth.uid()) and created_at > now() - interval '1 day';
$$;
create function public.my_support_tickets_today() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.support_tickets
  where user_id = (select auth.uid()) and created_at > now() - interval '1 day';
$$;
revoke execute on function public.my_store_requests_today() from public, anon;
revoke execute on function public.my_support_tickets_today() from public, anon;
grant execute on function public.my_store_requests_today() to authenticated;
grant execute on function public.my_support_tickets_today() to authenticated;

create policy store_requests_insert_own on public.store_requests
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.my_store_requests_today() < 5);
create policy support_tickets_insert_own on public.support_tickets
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.my_support_tickets_today() < 10
    and (menu_id is null or exists (select 1 from public.menus m where m.id = menu_id and m.user_id = (select auth.uid())))
  );
