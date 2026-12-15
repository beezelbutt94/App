-- Contract checks for the blog: who can read, who can write, and how the founder publishes.
do $$
begin
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'blog_posts' and c.relrowsecurity) then raise exception 'RLS missing on blog_posts'; end if;
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'blog_topics' and c.relrowsecurity) then raise exception 'RLS missing on blog_topics'; end if;
  if has_table_privilege('anon', 'public.blog_posts', 'INSERT') or has_table_privilege('authenticated', 'public.blog_posts', 'INSERT')
     or has_table_privilege('authenticated', 'public.blog_posts', 'UPDATE') or has_table_privilege('authenticated', 'public.blog_posts', 'DELETE') then
    raise exception 'Clients can write blog posts'; end if;
  if has_table_privilege('anon', 'public.blog_topics', 'SELECT') or has_table_privilege('authenticated', 'public.blog_topics', 'INSERT')
     or has_table_privilege('authenticated', 'public.blog_topics', 'UPDATE') then raise exception 'Unsafe grants on blog_topics'; end if;
  if has_function_privilege('anon', 'public.founder_set_blog_status(text, text)', 'EXECUTE') then
    raise exception 'Anonymous visitors can change blog status'; end if;
end $$;

begin;
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000d1', 'bigar1234@gmail.com', now()),
  ('00000000-0000-4000-8000-0000000000d2', 'blog-reader@example.invalid', now())
on conflict do nothing;
insert into public.profiles (id) values ('00000000-0000-4000-8000-0000000000d1'), ('00000000-0000-4000-8000-0000000000d2') on conflict do nothing;
insert into public.app_admins (user_id, staff_marker) values ('00000000-0000-4000-8000-0000000000d1', 'KYM-TEST-00D1') on conflict (user_id) do nothing;

insert into public.blog_posts (section, locale, slug, translation_key, title, summary, body, food_category, sources, status, origin, published_at)
values
  ('food', 'bg', 'kak-da-izberem-domati', 'choose-tomatoes', 'Как да изберем домати', 'Какво да проверим преди да купим домати и как да ги съхраняваме у дома.',
   '{"sections":[{"heading":"Цвят","paragraphs":["Равномерен цвят."],"bullets":[]}],"quick_tips":[]}', 'vegetables',
   '[{"title":"Source","url":"https://www.efsa.europa.eu/","publisher":"EFSA"}]', 'published', 'seed', now()),
  ('food', 'en', 'how-to-choose-tomatoes', 'choose-tomatoes', 'How to choose tomatoes', 'What to check before buying tomatoes and how to store them at home.',
   '{"sections":[{"heading":"Colour","paragraphs":["Even colour."],"bullets":[]}],"quick_tips":[]}', 'vegetables', '[]', 'published', 'seed', now()),
  ('tricks', 'bg', 'chernova-statia', 'draft-trick', 'Чернова за проверка', 'Статия, която чака основателя, защото проверка не е минала.',
   '{"sections":[]}', null, '[]', 'review', 'agent', null);

do $$
begin
  begin
    insert into public.blog_posts (section, locale, slug, translation_key, title, summary, body, status, origin)
      values ('food', 'bg', 'bez-data', 'no-date', 'Без дата на публикуване', 'Публикувана статия трябва да има дата на публикуване.', '{"sections":[]}', 'published', 'agent');
    raise exception 'A published post without a date was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.blog_posts (section, locale, slug, translation_key, title, summary, body, food_category, origin)
      values ('tricks', 'bg', 'kategoria', 'category-on-trick', 'Категория на трик', 'Само статиите за храна имат категория на храната.', '{"sections":[]}', 'fruit', 'agent');
    raise exception 'A tricks post with a food category was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.blog_posts (section, locale, slug, translation_key, title, summary, body, origin)
      values ('food', 'bg', 'Bad Slug', 'bad-slug', 'Лош адрес на статия', 'Адресът на статията трябва да е само с малки латински букви.', '{"sections":[]}', 'agent');
    raise exception 'An invalid slug was accepted';
  exception when check_violation then null;
  end;
end $$;

-- A visitor sees only published posts and cannot change anything.
set local role anon;
do $$
declare n int;
begin
  select count(*) into n from public.blog_posts;
  if n <> 2 then raise exception 'Visitors see % posts, expected the 2 published', n; end if;
  begin
    perform public.founder_set_blog_status('draft-trick', 'published');
    raise exception 'A visitor published a post';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- A signed-in reader is not the founder.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000d2', true);
do $$
declare n int;
begin
  select count(*) into n from public.blog_posts;
  if n <> 2 then raise exception 'A reader sees % posts, expected the 2 published', n; end if;
  if (select count(*) from public.blog_topics) <> 0 then raise exception 'A reader sees the topic queue'; end if;
  begin
    perform public.founder_set_blog_status('draft-trick', 'published');
    raise exception 'A reader published a post';
  exception when insufficient_privilege then null;
  end;
end $$;

-- The founder sees drafts and publishes both language versions at once; the change is audited.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000d1', true);
do $$
declare n int;
begin
  select count(*) into n from public.blog_posts;
  if n <> 3 then raise exception 'The founder sees % posts, expected 3', n; end if;
  if public.founder_set_blog_status('draft-trick', 'published') <> 1 then raise exception 'Publishing changed nothing'; end if;
  if public.founder_set_blog_status('choose-tomatoes', 'withdrawn') <> 2 then raise exception 'Withdrawing must cover both languages'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', true);
do $$
begin
  if (select published_at from public.blog_posts where translation_key = 'draft-trick') is null then raise exception 'Publishing set no date'; end if;
  if exists (select 1 from public.blog_posts where translation_key = 'choose-tomatoes' and status <> 'withdrawn') then
    raise exception 'Withdrawn post still visible'; end if;
  if (select count(*) from public.admin_audit where action = 'blog_status') <> 2 then raise exception 'Blog status changes are not audited'; end if;
end $$;
rollback;

select 'blog posts: ok';
