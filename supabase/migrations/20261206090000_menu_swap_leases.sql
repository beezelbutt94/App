-- One meal swap at a time per menu, with the paywall and daily limits enforced under a lock.
--
-- A swap takes up to two minutes (live prices, the planner, sometimes AI) and then rewrites menus.plan and the
-- shopping list from what it read at the start. Two swaps on the same menu at once would overwrite each other's plan
-- while both change grocery_items, and every request would pass the "fewer than N swaps" check before any of them was
-- logged. The API now claims a short lease on the menu before planning and releases it when the swap ends.

create table public.menu_swap_leases (
  menu_id uuid primary key references public.menus (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  lease_id uuid not null,
  expires_at timestamptz not null
);
create index menu_swap_leases_user_idx on public.menu_swap_leases (user_id, expires_at);

alter table public.menu_swap_leases enable row level security;
revoke all on public.menu_swap_leases from public, anon, authenticated; -- no policies: service role only

-- Returns 'claimed', 'busy' (another swap of this menu is running), 'menu_limit', 'day_limit' or 'not_found'.
-- Claims of one user are serialized on their profile row, so the counts include swaps still in progress.
create or replace function public.claim_menu_swap(
  p_menu uuid, p_user uuid, p_lease uuid, p_menu_limit int, p_day_limit int, p_seconds int default 150
) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_menu is null or p_user is null or p_lease is null or p_menu_limit is null or p_day_limit is null
     or p_seconds is null or p_seconds not between 1 and 600 then
    raise exception 'invalid swap lease request' using errcode = '22023';
  end if;
  perform 1 from public.profiles where id = p_user for update;
  if not found then return 'not_found'; end if;
  perform 1 from public.menus where id = p_menu and user_id = p_user for update;
  if not found then return 'not_found'; end if;
  delete from public.menu_swap_leases where user_id = p_user and expires_at <= now();
  if exists (select 1 from public.menu_swap_leases where menu_id = p_menu) then return 'busy'; end if;
  if (select count(*) from public.menu_swaps where menu_id = p_menu and user_id = p_user) >= p_menu_limit then
    return 'menu_limit';
  end if;
  if (select count(*) from public.menu_swaps where user_id = p_user and created_at >= now() - interval '24 hours')
     + (select count(*) from public.menu_swap_leases where user_id = p_user) >= p_day_limit then
    return 'day_limit';
  end if;
  insert into public.menu_swap_leases (menu_id, user_id, lease_id, expires_at)
    values (p_menu, p_user, p_lease, now() + make_interval(secs => p_seconds));
  return 'claimed';
end $$;
revoke execute on function public.claim_menu_swap(uuid, uuid, uuid, int, int, int) from public, anon, authenticated;
grant execute on function public.claim_menu_swap(uuid, uuid, uuid, int, int, int) to service_role;

-- Ends a swap's lease; only the holder's lease id releases it (a late finisher cannot free a newer swap's lease).
create or replace function public.release_menu_swap(p_menu uuid, p_lease uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.menu_swap_leases where menu_id = p_menu and lease_id = p_lease;
$$;
revoke execute on function public.release_menu_swap(uuid, uuid) from public, anon, authenticated;
grant execute on function public.release_menu_swap(uuid, uuid) to service_role;
