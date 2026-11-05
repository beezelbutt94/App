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
select 'community media: ok';
