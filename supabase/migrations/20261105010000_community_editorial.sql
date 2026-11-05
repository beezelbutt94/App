-- KoShiYam forum and sourced editorial media. Defaults are deliberately private/pending.
-- Admin authority comes from the existing session-bound public.am_i_admin() RPC,
-- NOT the client-editable profile/email fields. No service-role key is used in web clients.
create table public.forum_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 5 and 160),
  body text not null check (char_length(body) between 10 and 10000),
  status text not null default 'pending' check (status in ('pending','published','hidden')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index forum_posts_public_idx on public.forum_posts(created_at desc) where status='published';
create index forum_posts_author_idx on public.forum_posts(author_id, created_at desc);

create table public.forum_replies (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.forum_posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 2 and 5000),
  status text not null default 'pending' check (status in ('pending','published','hidden')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index forum_replies_post_idx on public.forum_replies(post_id, created_at);

create table public.forum_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid references public.forum_posts(id) on delete cascade,
  reply_id uuid references public.forum_replies(id) on delete cascade,
  reason text not null check (char_length(reason) between 10 and 2000),
  status text not null default 'open' check (status in ('open','reviewed','dismissed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  constraint forum_reports_exactly_one_target check ((post_id is not null) <> (reply_id is not null))
);
create unique index forum_reports_one_post_per_user on public.forum_reports(reporter_id,post_id) where post_id is not null;
create unique index forum_reports_one_reply_per_user on public.forum_reports(reporter_id,reply_id) where reply_id is not null;
create index forum_reports_review_idx on public.forum_reports(created_at desc) where status='open';

create table public.media_library (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('video','brochure')),
  title text not null check (char_length(title) between 5 and 180),
  description text not null default '' check (char_length(description) <= 3000),
  source_label text not null check (char_length(source_label) between 2 and 150),
  source_url text not null check (source_url ~* '^https://[^[:space:]]+$$' and char_length(source_url) <= 2048),
  valid_from date,
  valid_to date,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  constraint media_valid_dates check (valid_to is null or valid_from is not null and valid_to >= valid_from),
  constraint brochure_requires_validity check (kind <> 'brochure' or valid_from is not null and valid_to is not null)
);
create index media_library_public_idx on public.media_library(kind,created_at desc) where status='published';

alter table public.forum_posts enable row level security;
alter table public.forum_replies enable row level security;
alter table public.forum_reports enable row level security;
alter table public.media_library enable row level security;
revoke all on public.forum_posts,public.forum_replies,public.forum_reports,public.media_library from public,anon,authenticated;

grant select on public.forum_posts,public.forum_replies,public.media_library to anon,authenticated;
grant select,insert on public.forum_reports to authenticated;
grant insert on public.forum_posts,public.forum_replies to authenticated;
-- Only moderation fields can be altered by an authenticated caller,
-- and an admin-only RLS policy decides whether that caller is allowed.
grant update(status,reviewed_at) on public.forum_posts,public.forum_replies,public.forum_reports to authenticated;
grant insert,update,delete on public.media_library to authenticated;

create policy forum_posts_public on public.forum_posts
 for select to anon,authenticated using (status='published');
create policy forum_posts_author on public.forum_posts
 for select to authenticated using (author_id=(select auth.uid()));
create policy forum_posts_admin on public.forum_posts
 for select to authenticated using ((select public.am_i_admin()));
create policy forum_posts_submit on public.forum_posts
 for insert to authenticated with check (author_id=(select auth.uid()) and status='pending' and reviewed_at is null);
create policy forum_posts_moderate on public.forum_posts
 for update to authenticated using ((select public.am_i_admin())) with check ((select public.am_i_admin()));

create policy forum_replies_public on public.forum_replies
 for select to anon,authenticated using (status='published' and exists (
   select 1 from public.forum_posts p where p.id=post_id and p.status='published'));
create policy forum_replies_author on public.forum_replies
 for select to authenticated using (author_id=(select auth.uid()));
create policy forum_replies_admin on public.forum_replies
 for select to authenticated using ((select public.am_i_admin()));
create policy forum_replies_submit on public.forum_replies
 for insert to authenticated with check (
   author_id=(select auth.uid()) and status='pending' and reviewed_at is null and
   exists (select 1 from public.forum_posts p where p.id=post_id and p.status='published'));
create policy forum_replies_moderate on public.forum_replies
 for update to authenticated using ((select public.am_i_admin())) with check ((select public.am_i_admin()));

create policy forum_reports_own on public.forum_reports
 for select to authenticated using (reporter_id=(select auth.uid()));
create policy forum_reports_admin on public.forum_reports
 for select to authenticated using ((select public.am_i_admin()));
create policy forum_reports_submit on public.forum_reports
 for insert to authenticated with check (
   reporter_id=(select auth.uid()) and status='open' and reviewed_at is null and
   ((post_id is not null and exists (select 1 from public.forum_posts p where p.id=post_id and p.status='published'))
    or (reply_id is not null and exists (select 1 from public.forum_replies r
       join public.forum_posts p on p.id=r.post_id where r.id=reply_id and r.status='published' and p.status='published'))));
create policy forum_reports_moderate on public.forum_reports
 for update to authenticated using ((select public.am_i_admin())) with check ((select public.am_i_admin()));

create policy media_library_public on public.media_library
 for select to anon,authenticated using (
   status='published' and (valid_from is null or valid_from<=current_date) and (valid_to is null or valid_to>=current_date));
create policy media_library_admin on public.media_library
 for all to authenticated using ((select public.am_i_admin())) with check ((select public.am_i_admin()));

-- Pending submissions still consume storage. Enforce per-user limits atomically.
create function public.community_submission_limit() returns trigger
language plpgsql security definer set search_path='' as $$
declare who uuid; frequency int; cap int;
begin
  -- Read only fields present in the triggering table's row type.
  if TG_TABLE_NAME='forum_reports' then
    who := new.reporter_id;
  else
    who := new.author_id;
  end if;
  -- Do not allow clients to predate submissions and bypass the hourly cap.
  new.created_at := now();
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(TG_TABLE_NAME),pg_catalog.hashtext(who::text));
  if TG_TABLE_NAME='forum_posts' then
    select count(*) into frequency from public.forum_posts
      where author_id=who and created_at>now()-interval '1 hour';
    cap:=5;
  elsif TG_TABLE_NAME='forum_replies' then
    select count(*) into frequency from public.forum_replies
      where author_id=who and created_at>now()-interval '1 hour';
    cap:=20;
  elsif TG_TABLE_NAME='forum_reports' then
    select count(*) into frequency from public.forum_reports
      where reporter_id=who and created_at>now()-interval '1 hour';
    cap:=10;
  else
    raise exception 'Unsupported community resource';
  end if;
  if frequency>=cap then
    raise exception 'Community request rate limited' using errcode='P0001', hint='rate_limited';
  end if;
  return new;
end $$;
revoke all on function public.community_submission_limit() from public,anon,authenticated;
create trigger forum_posts_rate_limit before insert on public.forum_posts
 for each row execute function public.community_submission_limit();
create trigger forum_replies_rate_limit before insert on public.forum_replies
 for each row execute function public.community_submission_limit();
create trigger forum_reports_rate_limit before insert on public.forum_reports
 for each row execute function public.community_submission_limit();

comment on table public.forum_posts is 'Moderator-reviewed user forum; new posts are pending, never auto-published';
comment on table public.forum_reports is 'Private abuse reports; moderators/admins can review';
comment on table public.media_library is 'Verified-admin media library; public brochures automatically expire';
