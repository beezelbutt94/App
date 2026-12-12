-- Automated contract checks for KoShiYam moderated community and sourced media.
DO $$
declare t text;
begin
  foreach t in array array['forum_posts','forum_replies','forum_reports','media_library'] loop
    if not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname=t and c.relrowsecurity) then
      raise exception 'RLS missing for %',t;
    end if;
  end loop;

  if has_table_privilege('anon','public.forum_posts','INSERT') or
     has_table_privilege('anon','public.forum_reports','SELECT') or
     has_table_privilege('anon','public.media_library','UPDATE') then
    raise exception 'Unsafe anonymous community grants';
  end if;

  if has_column_privilege('authenticated','public.forum_posts','body','UPDATE') or
     has_column_privilege('authenticated','public.forum_replies','body','UPDATE') or
     not has_column_privilege('authenticated','public.forum_posts','status','UPDATE') then
    raise exception 'Forum moderator column-level grants are incorrect';
  end if;

  if (select count(*) from pg_policies where schemaname='public'
      and tablename='forum_posts' and policyname in
      ('forum_posts_public','forum_posts_author','forum_posts_admin','forum_posts_submit','forum_posts_moderate'))<>5 then
    raise exception 'Forum RLS policy coverage incomplete';
  end if;

  if (select count(*) from pg_policies where schemaname='public'
      and tablename='media_library' and policyname in ('media_library_public','media_library_admin'))<>2 then
    raise exception 'Media RLS policy coverage incomplete';
  end if;
end $$;
-- RLS integration against temporary identities; rollback ensures no fixtures persist.
begin;
insert into auth.users (id,email) values
 ('00000000-0000-4000-8000-000000000091','forum-test-author@example.invalid'),
 ('00000000-0000-4000-8000-000000000092','forum-test-viewer@example.invalid'),
 ('00000000-0000-4000-8000-000000000093','forum-test-moderator@example.invalid')
on conflict do nothing;
insert into public.profiles (id) values
 ('00000000-0000-4000-8000-000000000091'),
 ('00000000-0000-4000-8000-000000000092'),
 ('00000000-0000-4000-8000-000000000093')
on conflict do nothing;
insert into public.app_admins(user_id, staff_marker) values ('00000000-0000-4000-8000-000000000093', 'KYM-TEST-0093')
on conflict (user_id) do nothing;
insert into public.forum_posts(id,author_id,title,body,status) values
 ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000091','Pending subject','Private pending forum post','pending'),
 ('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000091','Published subject','Public approved forum post','published');
insert into public.media_library(id,created_by,kind,title,source_label,source_url,status,valid_from,valid_to) values
 ('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000093',
  'brochure','Active brochure','Retail source','https://example.org/active.pdf','published',current_date-1,current_date+1),
 ('00000000-0000-4000-8000-000000000032','00000000-0000-4000-8000-000000000093',
  'brochure','Expired brochure','Retail source','https://example.org/expired.pdf','published',current_date-4,current_date-1);
set local role anon;
do $$
begin
 if (select count(*) from public.forum_posts where id in
   ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000012'))<>1
 then raise exception 'Anon must see only published topics'; end if;
 if (select count(*) from public.media_library where id in
   ('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000032'))<>1
 then raise exception 'Anon must not see expired brochure'; end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000092',true);
do $$
declare changes integer;
begin
 if exists (select 1 from public.forum_posts where id='00000000-0000-4000-8000-000000000011')
 then raise exception 'Another account can see pending topic'; end if;
 update public.forum_posts set status='hidden' where id='00000000-0000-4000-8000-000000000012';
 get diagnostics changes = row_count;
 if changes<>0 then raise exception 'Non-admin can moderate'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000091',true);
do $$
begin
 if not exists(select 1 from public.forum_posts where id='00000000-0000-4000-8000-000000000011')
 then raise exception 'Author cannot read their pending topic'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000093',true);
do $$
declare changes integer;
begin
 update public.forum_posts set status='published' where id='00000000-0000-4000-8000-000000000011';
 get diagnostics changes = row_count;
 if changes<>1 then raise exception 'Verified admin cannot moderate'; end if;
end $$;
reset role;
rollback;
select 'community media: ok';

