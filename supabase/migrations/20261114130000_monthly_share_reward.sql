create table public.monthly_share_claims (
  user_id uuid not null references public.profiles(id) on delete cascade,
  reward_month date not null,
  primary key (user_id, reward_month)
);
alter table public.monthly_share_claims enable row level security;
revoke all on public.monthly_share_claims from public, anon, authenticated;
grant select, insert on public.monthly_share_claims to service_role;

alter table public.menus add column share_reward_month date;
alter table public.menus add column first_free_generation boolean not null default false;
alter table public.menus add foreign key (user_id, share_reward_month)
  references public.monthly_share_claims(user_id, reward_month);
create unique index menus_one_live_share_reward
  on public.menus(user_id, share_reward_month)
  where share_reward_month is not null and status <> 'failed';

create unique index menus_one_live_first_free_generation
  on public.menus(user_id)
  where first_free_generation and status <> 'failed';

create function public.count_first_free_generation() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  update public.profiles set free_plans_used = free_plans_used + 1 where id = new.user_id;
  return new;
end;
$$;
revoke execute on function public.count_first_free_generation() from public, anon, authenticated;
grant execute on function public.count_first_free_generation() to service_role;
create trigger count_first_free_generation
after update of status on public.menus for each row
when (new.first_free_generation and old.status = 'generating' and new.status = 'ready')
execute function public.count_first_free_generation();
