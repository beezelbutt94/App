-- Blog with three sections, written by agents and published on koshiyam.app/blog.
--
--   maintenance  what changed in the app: one plain-language post per merged pull request (fixes, new features)
--   tricks       entertaining tips that make cooking, shopping and using the app easier
--   food         "know your food": how to choose, check, store and use each kind of food (a small encyclopedia)
--
-- Agents write with the service role (no client can insert). An article is published only when every automated
-- check passed; anything else waits as 'review' for the founder. The founder publishes or withdraws through
-- founder_set_blog_status(), which is audited. Everybody can read published posts.
--
-- Articles are original writing. Sources are stored as links (title, url, publisher); no third-party text is copied.

create table if not exists public.blog_posts (
  id bigint generated always as identity primary key,
  section text not null check (section in ('maintenance', 'tricks', 'food')),
  locale text not null check (locale in ('bg', 'en')),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 90),
  -- The same article in both languages shares this key; the page links the two versions.
  translation_key text not null check (translation_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(translation_key) <= 90),
  title text not null check (char_length(title) between 5 and 140),
  summary text not null check (char_length(summary) between 20 and 400),
  -- {"sections":[{"heading":..,"paragraphs":[..],"bullets":[..]}],"quick_tips":[..],"fun_fact":..}
  body jsonb not null check (jsonb_typeof(body) = 'object' and jsonb_typeof(body -> 'sections') = 'array'),
  food_category text check (food_category is null or food_category ~ '^[a-z_]{2,30}$'),
  tags text[] not null default '{}' check (cardinality(tags) <= 12),
  -- [{"title":..,"url":"https://..","publisher":..}]
  sources jsonb not null default '[]' check (jsonb_typeof(sources) = 'array' and jsonb_array_length(sources) <= 12),
  reading_minutes int check (reading_minutes is null or reading_minutes between 1 and 60),
  status text not null default 'review' check (status in ('review', 'published', 'withdrawn')),
  check_notes text[] not null default '{}' check (cardinality(check_notes) <= 30),
  origin text not null check (origin in ('agent', 'seed', 'founder')),
  -- What the post was made from, e.g. 'pr:259' or 'topic:12'; one post per source and language.
  source_ref text check (source_ref is null or char_length(source_ref) <= 80),
  agent_run text check (agent_run is null or char_length(agent_run) <= 200),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (locale, slug),
  unique (locale, translation_key),
  check (status <> 'published' or published_at is not null),
  check (section = 'food' or food_category is null)
);
create unique index if not exists blog_posts_source_ref on public.blog_posts (source_ref, locale) where source_ref is not null;
create index if not exists blog_posts_listing on public.blog_posts (locale, section, published_at desc) where status = 'published';

alter table public.blog_posts enable row level security;
revoke all on public.blog_posts from anon, authenticated;
grant select on public.blog_posts to anon, authenticated;
drop policy if exists blog_posts_public_read on public.blog_posts;
create policy blog_posts_public_read on public.blog_posts for select to anon, authenticated using (status = 'published');
drop policy if exists blog_posts_founder_read on public.blog_posts;
create policy blog_posts_founder_read on public.blog_posts for select to authenticated using ((select public.am_i_founder()));

-- Research queue for the tricks and food agents. Highest priority first; categories take turns so every kind of food
-- is covered. Service role only.
create table if not exists public.blog_topics (
  id bigint generated always as identity primary key,
  section text not null check (section in ('tricks', 'food')),
  food_category text check (food_category is null or food_category ~ '^[a-z_]{2,30}$'),
  topic_bg text not null check (char_length(topic_bg) between 5 and 160),
  topic_en text not null check (char_length(topic_en) between 5 and 160),
  -- Search phrasings people use, in English and Bulgarian.
  queries text[] not null check (cardinality(queries) between 1 and 6),
  priority int not null default 50 check (priority between 0 and 100),
  status text not null default 'queued' check (status in ('queued', 'written', 'failed', 'skipped')),
  attempts int not null default 0 check (attempts between 0 and 20),
  last_error text check (last_error is null or char_length(last_error) <= 500),
  translation_key text unique check (translation_key is null or translation_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  updated_at timestamptz not null default now(),
  unique (section, topic_en),
  check (section = 'food' or food_category is null)
);
alter table public.blog_topics enable row level security;
revoke all on public.blog_topics from anon, authenticated;
drop policy if exists blog_topics_founder_read on public.blog_topics;
create policy blog_topics_founder_read on public.blog_topics for select to authenticated using ((select public.am_i_founder()));
grant select on public.blog_topics to authenticated;

create or replace function public.touch_blog_updated_at() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists blog_posts_touch on public.blog_posts;
create trigger blog_posts_touch before update on public.blog_posts for each row execute function public.touch_blog_updated_at();
drop trigger if exists blog_topics_touch on public.blog_topics;
create trigger blog_topics_touch before update on public.blog_topics for each row execute function public.touch_blog_updated_at();

-- The founder publishes or withdraws a post (both language versions of the article together). Audited.
create or replace function public.founder_set_blog_status(p_translation_key text, p_status text) returns int
language plpgsql security definer set search_path = public as $$
declare changed int;
begin
  if not public.am_i_founder() then raise exception 'founder only' using errcode = '42501'; end if;
  if p_status not in ('published', 'withdrawn', 'review') then raise exception 'invalid status' using errcode = '22023'; end if;
  update public.blog_posts
     set status = p_status,
         published_at = case when p_status = 'published' then coalesce(published_at, now()) else published_at end
   where translation_key = p_translation_key;
  get diagnostics changed = row_count;
  insert into public.admin_audit (actor_id, action, detail)
    values ((select auth.uid()), 'blog_status', jsonb_build_object('translation_key', p_translation_key, 'status', p_status, 'rows', changed));
  return changed;
end $$;
revoke execute on function public.founder_set_blog_status(text, text) from public, anon;
grant execute on function public.founder_set_blog_status(text, text) to authenticated;

comment on table public.blog_posts is 'Blog articles (maintenance, tricks, food knowledge). Agents write via service role; public reads published.';
comment on table public.blog_topics is 'Research queue for the tricks and food-knowledge agents. Service role writes; founder reads.';

-- The blog agents' AI calls are costed like every other agent's.
alter table public.ai_usage drop constraint if exists ai_usage_agent_check;
alter table public.ai_usage add constraint ai_usage_agent_check
  check (agent in ('structurer', 'nutrition', 'chef', 'dietologist', 'financist', 'logistics', 'cmo', 'ceo', 'blog'));
