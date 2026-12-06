-- Disposable CI fixtures only. This proves constraints and client denial, not browser sharing or concurrent HTTP requests.
begin;
insert into auth.users (id, email) values
  ('83aaaaaa-0000-4000-8000-000000000001', 'reward-a@example.invalid'),
  ('83aaaaaa-0000-4000-8000-000000000002', 'reward-b@example.invalid');
insert into public.profiles (id) values
  ('83aaaaaa-0000-4000-8000-000000000001'), ('83aaaaaa-0000-4000-8000-000000000002')
on conflict (id) do nothing;
insert into public.monthly_share_claims (user_id, reward_month) values
  ('83aaaaaa-0000-4000-8000-000000000001', '2026-11-01'),
  ('83aaaaaa-0000-4000-8000-000000000002', '2026-11-01');

do $$
declare role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if has_table_privilege(role_name, 'public.monthly_share_claims', 'SELECT')
      or has_table_privilege(role_name, 'public.monthly_share_claims', 'INSERT')
      or has_table_privilege(role_name, 'public.monthly_share_claims', 'UPDATE')
      or has_table_privilege(role_name, 'public.monthly_share_claims', 'DELETE') then
      raise exception 'Client can access share claims: %', role_name;
    end if;
  end loop;
  if not has_table_privilege('service_role', 'public.monthly_share_claims', 'SELECT')
    or not has_table_privilege('service_role', 'public.monthly_share_claims', 'INSERT') then
    raise exception 'Service role cannot claim rewards';
  end if;
end $$;

insert into public.menus (id, user_id, start_date, days, budget_eur, household_portions, share_reward_month)
values ('83aaaaaa-0000-4000-8000-000000000011', '83aaaaaa-0000-4000-8000-000000000001', current_date, 3, 50, 1, '2026-11-01');
do $$
begin
  begin
    insert into public.menus (user_id, start_date, days, budget_eur, household_portions, share_reward_month)
    values ('83aaaaaa-0000-4000-8000-000000000001', current_date, 3, 50, 1, '2026-11-01');
    raise exception 'Duplicate live reward was accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public.menus (user_id, start_date, days, budget_eur, household_portions, share_reward_month)
    values ('83aaaaaa-0000-4000-8000-000000000001', current_date, 3, 50, 1, '2026-12-01');
    raise exception 'Reward without claim was accepted';
  exception when foreign_key_violation then null;
  end;
end $$;
-- Another account has its own allowance; a failed reservation can be retried.
insert into public.menus (user_id, start_date, days, budget_eur, household_portions, share_reward_month)
values ('83aaaaaa-0000-4000-8000-000000000002', current_date, 3, 50, 1, '2026-11-01');
update public.menus set status = 'failed' where id = '83aaaaaa-0000-4000-8000-000000000011';
insert into public.menus (user_id, start_date, days, budget_eur, household_portions, share_reward_month)
values ('83aaaaaa-0000-4000-8000-000000000001', current_date, 3, 50, 1, '2026-11-01');

insert into public.menus (id, user_id, start_date, days, budget_eur, household_portions, first_free_generation)
values ('83aaaaaa-0000-4000-8000-000000000012', '83aaaaaa-0000-4000-8000-000000000001', current_date, 3, 50, 1, true);
update public.menus set status = 'ready' where id = '83aaaaaa-0000-4000-8000-000000000012';
update public.menus set status = 'ready' where id = '83aaaaaa-0000-4000-8000-000000000012';
do $$
begin
  if (select free_plans_used from public.profiles where id = '83aaaaaa-0000-4000-8000-000000000001') <> 1 then
    raise exception 'First free generation was not counted exactly once';
  end if;
  if (select free_plans_used from public.profiles where id = '83aaaaaa-0000-4000-8000-000000000002') <> 0 then
    raise exception 'Another profile allowance changed';
  end if;
  begin
    insert into public.menus (user_id, start_date, days, budget_eur, household_portions, first_free_generation)
    values ('83aaaaaa-0000-4000-8000-000000000001', current_date, 3, 50, 1, true);
    raise exception 'Duplicate first free menu was accepted';
  exception when unique_violation then null;
  end;
end $$;
rollback;
select 'monthly share reward: ok';
