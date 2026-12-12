\set ON_ERROR_STOP on
-- One swap at a time per menu; paywall and daily limits counted under the claim, including swaps in progress.
begin;
insert into auth.users(id,email,email_confirmed_at) values
  ('00000000-0000-4000-8000-00000000d301','swap-owner@example.invalid',now()),
  ('00000000-0000-4000-8000-00000000d302','swap-other@example.invalid',now());
insert into public.profiles(id) values
  ('00000000-0000-4000-8000-00000000d301'),('00000000-0000-4000-8000-00000000d302') on conflict do nothing;
insert into public.menus(id,user_id,status,start_date,days,budget_eur,household_portions) values
  ('00000000-0000-4000-8000-00000000e301','00000000-0000-4000-8000-00000000d301','ready',current_date,7,80,2),
  ('00000000-0000-4000-8000-00000000e302','00000000-0000-4000-8000-00000000d301','ready',current_date,7,80,2);

do $swap$
declare
  owner constant uuid := '00000000-0000-4000-8000-00000000d301';
  other constant uuid := '00000000-0000-4000-8000-00000000d302';
  menu constant uuid := '00000000-0000-4000-8000-00000000e301';
  menu2 constant uuid := '00000000-0000-4000-8000-00000000e302';
  first_lease constant uuid := '00000000-0000-4000-8000-0000000f0001';
  second_lease constant uuid := '00000000-0000-4000-8000-0000000f0002';
  i int;
begin
  if public.claim_menu_swap(menu, other, first_lease, 3, 30) <> 'not_found' then
    raise exception 'a lease was claimed on someone else''s menu';
  end if;
  if public.claim_menu_swap(menu, owner, first_lease, 3, 30) <> 'claimed' then raise exception 'first claim failed'; end if;
  if public.claim_menu_swap(menu, owner, second_lease, 3, 30) <> 'busy' then
    raise exception 'a second concurrent swap of the same menu was allowed';
  end if;
  -- Releasing with a stale lease id does not free the running swap.
  perform public.release_menu_swap(menu, second_lease);
  if public.claim_menu_swap(menu, owner, second_lease, 3, 30) <> 'busy' then raise exception 'foreign release freed the lease'; end if;
  perform public.release_menu_swap(menu, first_lease);
  if public.claim_menu_swap(menu, owner, second_lease, 3, 30) <> 'claimed' then raise exception 'released lease not reusable'; end if;
  perform public.release_menu_swap(menu, second_lease);

  -- An abandoned lease (function crashed) expires instead of blocking the menu forever.
  update public.menu_swap_leases set expires_at = now() - interval '1 second';
  insert into public.menu_swap_leases(menu_id,user_id,lease_id,expires_at)
    values (menu, owner, first_lease, now() - interval '1 second');
  if public.claim_menu_swap(menu, owner, second_lease, 3, 30) <> 'claimed' then raise exception 'expired lease still blocks'; end if;
  perform public.release_menu_swap(menu, second_lease);

  -- The free per-menu limit counts logged swaps.
  for i in 1..3 loop
    insert into public.menu_swaps(menu_id,user_id,day,meal_index,reason,old_recipe_name,new_recipe_name)
      values (menu, owner, 0, 0, 'dislike_taste', 'Боб', 'Леща');
  end loop;
  if public.claim_menu_swap(menu, owner, first_lease, 3, 30) <> 'menu_limit' then raise exception 'menu limit bypassed'; end if;
  if (select count(*) from public.menu_swap_leases) <> 0 then raise exception 'a rejected claim left a lease'; end if;

  -- The daily limit counts swaps in progress on other menus too.
  if public.claim_menu_swap(menu2, owner, first_lease, 20, 4) <> 'claimed' then raise exception 'second menu claim failed'; end if;
  insert into public.menus(id,user_id,status,start_date,days,budget_eur,household_portions)
    values ('00000000-0000-4000-8000-00000000e303', owner, 'ready', current_date, 7, 80, 2);
  if public.claim_menu_swap('00000000-0000-4000-8000-00000000e303', owner, second_lease, 20, 4) <> 'day_limit' then
    raise exception 'daily limit ignored a swap in progress';
  end if;

  begin
    perform public.claim_menu_swap(menu, owner, first_lease, 3, 30, 0);
    raise exception 'a zero-second lease was accepted';
  exception when invalid_parameter_value then null;
  end;
end $swap$;

-- Only the service role reaches the lease table and functions.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-00000000d301',true);
do $privileges$
begin
  begin
    perform public.claim_menu_swap('00000000-0000-4000-8000-00000000e301','00000000-0000-4000-8000-00000000d301',
      '00000000-0000-4000-8000-0000000f0003', 99, 99);
    raise exception 'authenticated users can claim swap leases directly';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.release_menu_swap('00000000-0000-4000-8000-00000000e301','00000000-0000-4000-8000-0000000f0003');
    raise exception 'authenticated users can release swap leases directly';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.menu_swap_leases;
    raise exception 'authenticated users can read swap leases';
  exception when insufficient_privilege then null;
  end;
end $privileges$;
rollback;
select 'menu swap leases: ok';
