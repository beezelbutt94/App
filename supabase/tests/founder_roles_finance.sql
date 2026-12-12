-- Contract checks for menu personalisation columns, founder identity, roles, blocks and the finance ledger.
do $$
declare t text;
begin
  foreach t in array array['user_roles', 'user_blocks', 'finance_entries', 'finance_settings', 'admin_audit'] loop
    if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = t and c.relrowsecurity) then
      raise exception 'RLS missing for %', t;
    end if;
    if has_table_privilege('anon', 'public.' || t, 'SELECT') or has_table_privilege('authenticated', 'public.' || t, 'INSERT')
       or has_table_privilege('authenticated', 'public.' || t, 'UPDATE') or has_table_privilege('authenticated', 'public.' || t, 'DELETE') then
      raise exception 'Unsafe client grants on %', t;
    end if;
  end loop;
  foreach t in array array['user_blocks', 'finance_entries', 'finance_settings', 'admin_audit'] loop
    if has_table_privilege('authenticated', 'public.' || t, 'SELECT') then raise exception 'Clients can read %', t; end if;
  end loop;
  if has_function_privilege('authenticated', 'public.has_role(uuid, text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.is_founder_user(uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.revoke_user_sessions(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.am_i_founder()', 'EXECUTE')
     or has_function_privilege('anon', 'public.am_i_moderator()', 'EXECUTE') then
    raise exception 'Privileged functions are callable by clients';
  end if;
end $$;

begin;
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000a1', 'bigar1234@gmail.com', now()),
  ('00000000-0000-4000-8000-0000000000a2', 'role-tester@example.invalid', now()),
  ('00000000-0000-4000-8000-0000000000a3', 'role-moderator@example.invalid', now()),
  ('00000000-0000-4000-8000-0000000000a4', 'role-plain@example.invalid', now()),
  ('00000000-0000-4000-8000-0000000000a5', 'role-other-admin@example.invalid', now())
on conflict do nothing;
insert into public.profiles (id) values
  ('00000000-0000-4000-8000-0000000000a1'), ('00000000-0000-4000-8000-0000000000a2'), ('00000000-0000-4000-8000-0000000000a3'),
  ('00000000-0000-4000-8000-0000000000a4'), ('00000000-0000-4000-8000-0000000000a5')
on conflict do nothing;
insert into public.app_admins (user_id, staff_marker) values
  ('00000000-0000-4000-8000-0000000000a1', 'KYM-TEST-00A1'), ('00000000-0000-4000-8000-0000000000a5', 'KYM-TEST-00A5')
on conflict (user_id) do nothing;
insert into public.user_roles (user_id, role, granted_by) values
  ('00000000-0000-4000-8000-0000000000a2', 'tester', '00000000-0000-4000-8000-0000000000a1'),
  ('00000000-0000-4000-8000-0000000000a3', 'moderator', '00000000-0000-4000-8000-0000000000a1');
insert into public.user_roles (user_id, role, expires_at) values
  ('00000000-0000-4000-8000-0000000000a4', 'tester', now() - interval '1 day');
insert into public.forum_posts (id, author_id, title, body, status) values
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a4', 'Pending subject', 'A pending forum post for review', 'pending');
insert into auth.sessions (id, user_id) values
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000a4'),
  ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000a4'),
  ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000a2');

do $$
begin
  -- The founder is the one account with both the grant and the founder's verified address.
  if not public.is_founder_user('00000000-0000-4000-8000-0000000000a1') then raise exception 'Founder not recognised'; end if;
  if public.is_founder_user('00000000-0000-4000-8000-0000000000a5') then raise exception 'Another administrator counts as founder'; end if;
  if public.is_founder_user('00000000-0000-4000-8000-0000000000a4') then raise exception 'A plain user counts as founder'; end if;
  -- Testers get Premium while the grant lasts; an expired grant gives nothing.
  if not public.has_active_subscription('00000000-0000-4000-8000-0000000000a2') then raise exception 'Tester has no Premium'; end if;
  if public.has_active_subscription('00000000-0000-4000-8000-0000000000a4') then raise exception 'Expired tester grant still gives Premium'; end if;
  if public.has_active_subscription('00000000-0000-4000-8000-0000000000a3') then raise exception 'Moderator role gives Premium'; end if;
  if not public.has_active_subscription('00000000-0000-4000-8000-0000000000a1') then raise exception 'Administrator lost Premium'; end if;
  -- Blocking ends every session of that account and nobody else's.
  if public.revoke_user_sessions('00000000-0000-4000-8000-0000000000a4') <> 2 then raise exception 'Sessions of the blocked account were not all revoked'; end if;
  if (select count(*) from auth.sessions where user_id = '00000000-0000-4000-8000-0000000000a2') <> 1 then raise exception 'Another account lost its session'; end if;
  insert into public.user_blocks (user_id, reason) values ('00000000-0000-4000-8000-0000000000a4', 'test');
  if not public.is_blocked('00000000-0000-4000-8000-0000000000a4') or public.is_blocked('00000000-0000-4000-8000-0000000000a2') then
    raise exception 'Block record is wrong'; end if;
end $$;

-- A founder whose address is not confirmed is not the founder.
update auth.users set email_confirmed_at = null where id = '00000000-0000-4000-8000-0000000000a1';
do $$ begin
  if public.is_founder_user('00000000-0000-4000-8000-0000000000a1') then raise exception 'Unconfirmed address counts as founder'; end if;
end $$;
update auth.users set email_confirmed_at = now() where id = '00000000-0000-4000-8000-0000000000a1';

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a3', true);
do $$
declare changed integer;
begin
  if not public.am_i_moderator() then raise exception 'Moderator role not recognised'; end if;
  if public.am_i_founder() then raise exception 'Moderator counts as founder'; end if;
  if (select count(*) from public.user_roles) <> 1 then raise exception 'A user must see only its own roles'; end if;
  update public.forum_posts set status = 'published', reviewed_at = now() where id = '00000000-0000-4000-8000-0000000000b1';
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Moderator cannot review a pending post'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a4', true);
do $$
declare changed integer;
begin
  if public.am_i_moderator() or public.am_i_founder() then raise exception 'Plain user has staff rights'; end if;
  update public.forum_posts set status = 'hidden' where id = '00000000-0000-4000-8000-0000000000b1';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Plain user can moderate'; end if;
  begin
    insert into public.user_roles (user_id, role) values ('00000000-0000-4000-8000-0000000000a4', 'moderator');
    raise exception 'A user granted itself a role';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
do $$ begin
  if not public.am_i_founder() or not public.am_i_moderator() then raise exception 'Founder session not recognised'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', true);

-- Ledger and preference constraints.
do $$
begin
  insert into public.finance_entries (kind, category, vendor, amount_cents, currency, eur_cents, occurred_on)
    values ('expense', 'hosting', 'Vercel', 2400, 'USD', 2208, '2026-11-03');
  insert into public.finance_entries (kind, category, vendor, amount_cents, eur_cents, occurred_on, source, external_id)
    values ('income', 'subscriptions', 'Stripe', 2000, 2000, '2026-11-04', 'stripe', 'txn_test_1');
  begin
    insert into public.finance_entries (kind, category, vendor, amount_cents, eur_cents, occurred_on, source, external_id)
      values ('income', 'subscriptions', 'Stripe', 2000, 2000, '2026-11-04', 'stripe', 'txn_test_1');
    raise exception 'The same Stripe transaction was recorded twice';
  exception when unique_violation then null;
  end;
  begin
    insert into public.finance_entries (kind, category, vendor, amount_cents, eur_cents, occurred_on) values ('expense', 'x', 'y', -5, 5, current_date);
    raise exception 'A negative amount was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.finance_entries (kind, category, vendor, amount_cents, eur_cents, occurred_on, source) values ('income', 'x', 'y', 5, 5, current_date, 'stripe');
    raise exception 'A Stripe row without its transaction id was accepted';
  exception when check_violation then null;
  end;
  if (select count(*) from public.finance_settings) <> 1 then raise exception 'Finance settings row missing'; end if;
  if exists (select 1 from public.finance_settings where vat_rate_pct is not null or income_tax_rate_pct is not null) then
    raise exception 'Tax rates must start unset'; end if;

  insert into public.preferences (user_id, budget_eur, household_children, children_ages, children_months, menu_goal, menu_style, allow_tofu, child_dislikes)
    values ('00000000-0000-4000-8000-0000000000a2', 80, 2, array[0, 5], array[7, 0], 'lose_weight', 'low_sugar', true, array['hake']);
  if (select menu_goal from public.preferences where user_id = '00000000-0000-4000-8000-0000000000a2') <> 'lose_weight' then
    raise exception 'Preference columns not stored'; end if;
  insert into public.preferences (user_id, budget_eur) values ('00000000-0000-4000-8000-0000000000a3', 80);
  if (select menu_goal || '/' || menu_style || '/' || allow_tofu::text from public.preferences where user_id = '00000000-0000-4000-8000-0000000000a3')
     <> 'balanced/balanced/false' then raise exception 'Preference defaults are wrong'; end if;
  begin
    update public.preferences set menu_goal = 'bulk' where user_id = '00000000-0000-4000-8000-0000000000a2';
    raise exception 'An unknown goal was accepted';
  exception when check_violation then null;
  end;
  begin
    update public.preferences set children_months = array[12] where user_id = '00000000-0000-4000-8000-0000000000a2';
    raise exception 'Twelve months was accepted';
  exception when check_violation then null;
  end;
  insert into public.personal_recipe_drafts (owner_id, title, servings, ingredients_json, origin)
    values ('00000000-0000-4000-8000-0000000000a2', 'Пиле с ориз', 4, '[{"ingredient_id":"rice","quantity":300,"unit":"g"}]', 'menu');
  begin
    insert into public.personal_recipe_drafts (owner_id, title, ingredients_json) values ('00000000-0000-4000-8000-0000000000a2', 'Без порции', '[{"ingredient_id":"rice","quantity":1,"unit":"g"}]');
    raise exception 'Mapped ingredients without servings were accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.personal_recipe_drafts (owner_id, title, servings, origin) values ('00000000-0000-4000-8000-0000000000a2', 'Лош произход', 2, 'robot');
    raise exception 'An unknown origin was accepted';
  exception when check_violation then null;
  end;
  insert into public.consents (user_id, document, version, accepted, locale)
    values ('00000000-0000-4000-8000-0000000000a2', 'child_menu_notice', 'child-menu-notice-1', true, 'bg');
end $$;
rollback;
select 'founder roles finance: ok';
