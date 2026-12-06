alter table public.user_roles drop constraint user_roles_role_check;
alter table public.user_roles add constraint user_roles_role_check
  check (role in ('tester', 'moderator', 'family_pack'));
alter table public.family_pack_interest add column withdrawn_at timestamptz;

create function public.can_operate_family_pack() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.users u join auth.sessions s on s.user_id = u.id
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null
      and s.id::text = ((select auth.jwt())->>'session_id')
      and (s.not_after is null or s.not_after > now())
      and not public.is_blocked(u.id)
      and (public.is_founder_user(u.id) or public.has_role(u.id, 'family_pack'))
  );
$$;
revoke all on function public.can_operate_family_pack() from public, anon, authenticated;
grant execute on function public.can_operate_family_pack() to authenticated;

create function public.family_pack_operator_requests() returns table (
  user_id uuid, created_at timestamptz, withdrawn_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.can_operate_family_pack() then
    raise insufficient_privilege using message = 'Family pack operator access required';
  end if;
  return query
    select i.user_id, i.created_at, i.withdrawn_at from public.family_pack_interest i
    order by i.created_at desc, i.user_id limit 100;
end;
$$;
revoke all on function public.family_pack_operator_requests() from public, anon, authenticated;
grant execute on function public.family_pack_operator_requests() to authenticated;

create function public.family_pack_mark_withdrawn(target uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_operate_family_pack() then
    raise insufficient_privilege using message = 'Family pack operator access required';
  end if;
  update public.family_pack_interest set withdrawn_at = now()
    where user_id = target and withdrawn_at is null;
  if not found then return false; end if;
  insert into public.admin_audit (actor_id, action, target_user_id)
    values ((select auth.uid()), 'pack.mark_withdrawn', target);
  return true;
end;
$$;
revoke all on function public.family_pack_mark_withdrawn(uuid) from public, anon, authenticated;
grant execute on function public.family_pack_mark_withdrawn(uuid) to authenticated;
