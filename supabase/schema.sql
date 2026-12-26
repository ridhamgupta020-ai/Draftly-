-- Draftly | Repeatable, data-preserving Supabase migration.
-- Apply the complete file in SQL Editor. Existing rows are retained.
begin;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,40}$'),
  display_name text not null check (char_length(display_name) between 1 and 80),
  bio text not null default '' check (char_length(bio) <= 500),
  avatar_path text,
  created_at timestamptz not null default now()
);
create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 180),
  subtitle text not null default '' check (char_length(subtitle) <= 300),
  body text not null default '' check (char_length(body) <= 200000),
  tags text[] not null default '{}' check (cardinality(tags) <= 5 and char_length(array_to_string(tags, ',')) <= 160),
  cover_path text,
  status text not null default 'draft' check (status in ('draft','published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  check (status <> 'published' or (char_length(btrim(title)) > 0 and char_length(btrim(body)) > 0 and published_at is not null)),
  check (cover_path is null or split_part(cover_path,'/',1) = author_id::text)
);
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid='public.profiles'::regclass and conname='avatar_owner_path') then
    alter table public.profiles add constraint avatar_owner_path check (avatar_path is null or split_part(avatar_path,'/',1) = id::text);
  end if;
end $$;
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.articles(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create table if not exists public.likes (
  article_id uuid not null references public.articles(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (article_id,user_id)
);
create table if not exists public.bookmarks (
  article_id uuid not null references public.articles(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (article_id,user_id)
);
create table if not exists public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id,following_id),
  check (follower_id <> following_id)
);
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  article_id uuid references public.articles(id) on delete cascade,
  kind text not null check (kind in ('like','comment','follow')),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists articles_published_idx on public.articles(published_at desc) where status='published';
create index if not exists articles_author_idx on public.articles(author_id, updated_at desc);
create index if not exists articles_tags_idx on public.articles using gin(tags);
create index if not exists articles_search_idx on public.articles using gin(to_tsvector('english', title || ' ' || subtitle || ' ' || body));
create index if not exists comments_article_idx on public.comments(article_id,created_at);
create index if not exists likes_user_idx on public.likes(user_id);
create index if not exists bookmarks_user_idx on public.bookmarks(user_id,created_at desc);
create index if not exists follows_following_idx on public.follows(following_id);
create index if not exists notifications_inbox_idx on public.notifications(recipient_id,created_at desc);

-- Every auth user automatically receives a public profile without exposing email.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  base text;
  candidate text;
  suffix_len integer := 8;
  id_hex text := replace(new.id::text,'-','');
begin
  base := nullif(trim(both '_' from regexp_replace(lower(coalesce(
    nullif(btrim(new.raw_user_meta_data->>'full_name'),''),
    nullif(btrim(new.raw_user_meta_data->>'name'),''),'writer')),'[^a-z0-9]+','_','g')),'');
  base := coalesce(base,'writer');
  candidate := left(base,40-suffix_len-1) || '_' || substr(id_hex,1,suffix_len);
  while exists(select 1 from public.profiles where username=candidate) loop
    if suffix_len >= 32 then
      candidate := 'writer_' || id_hex;
      exit;
    end if;
    suffix_len := least(suffix_len+4,32);
    candidate := left(base,40-suffix_len-1) || '_' || substr(id_hex,1,suffix_len);
  end loop;
  insert into public.profiles(id,username,display_name)
  values (new.id, candidate,
    left(coalesce(nullif(btrim(new.raw_user_meta_data->>'full_name'),''),
    nullif(btrim(new.raw_user_meta_data->>'name'),''),'New writer'),80));
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
drop trigger if exists draftly_on_auth_user_created on auth.users;
create trigger draftly_on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Support a test user already created in an otherwise fresh project.
insert into public.profiles(id,username,display_name)
select id,'writer_' || substr(replace(id::text,'-',''),1,32),
left(coalesce(nullif(btrim(raw_user_meta_data->>'full_name'),''),nullif(btrim(raw_user_meta_data->>'name'),''),'New writer'),80)
from auth.users on conflict (id) do nothing;

-- Give existing automatically generated handles a readable base while keeping
-- user-selected handles intact. Existing profile URLs in this app use stable IDs.
do $$
declare
  p record;
  base text;
  candidate text;
  suffix_len integer;
  id_hex text;
begin
  for p in select id,display_name from public.profiles
    where username ~ '^writer_[0-9a-f]{32}$'
  loop
    id_hex := replace(p.id::text,'-','');
    base := nullif(trim(both '_' from regexp_replace(lower(p.display_name),'[^a-z0-9]+','_','g')),'');
    base := coalesce(base,'writer');
    suffix_len := 8;
    candidate := left(base,40-suffix_len-1) || '_' || substr(id_hex,1,suffix_len);
    while exists(select 1 from public.profiles where username=candidate and id<>p.id) loop
      if suffix_len >= 32 then
        candidate := 'writer_' || id_hex;
        exit;
      end if;
      suffix_len := least(suffix_len+4,32);
      candidate := left(base,40-suffix_len-1) || '_' || substr(id_hex,1,suffix_len);
    end loop;
    update public.profiles set username=candidate where id=p.id;
  end loop;
end;
$$;

create or replace function public.reject_reserved_username() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.username in ('admin','api','auth','blog','dashboard','discover','login','logout','notifications','profile','settings','signin','signup','support','system','write') then
    if tg_op='INSERT' or new.username is distinct from old.username then
      raise exception using errcode='23514', message='This username is reserved.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.reject_reserved_username() from public,anon,authenticated;
drop trigger if exists draftly_reserved_username on public.profiles;
create trigger draftly_reserved_username before insert or update of username on public.profiles
for each row execute function public.reject_reserved_username();

create or replace function public.touch_article() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if new.status = 'published' then
    if tg_op = 'INSERT' then new.published_at := now();
    elsif old.status <> 'published' then new.published_at := now();
    else new.published_at := old.published_at;
    end if;
  else new.published_at := null;
  end if;
  return new;
end;
$$;
revoke all on function public.touch_article() from public, anon, authenticated;
drop trigger if exists draftly_article_timestamps on public.articles;
create trigger draftly_article_timestamps before insert or update on public.articles
for each row execute function public.touch_article();

-- Replace all policies on Draftly-owned tables so stale permissive policies cannot
-- broaden access when this migration is applied to a partially configured project.
do $$ declare item record; begin
  for item in select schemaname, tablename, policyname from pg_policies
    where schemaname='public' and tablename in ('profiles','articles','comments','likes','bookmarks','follows','notifications')
  loop execute format('drop policy %I on %I.%I', item.policyname, item.schemaname, item.tablename); end loop;
end $$;

-- Default-deny row security; access is based on authenticated identity, not client checks.
alter table public.profiles enable row level security;
alter table public.articles enable row level security;
alter table public.comments enable row level security;
alter table public.likes enable row level security;
alter table public.bookmarks enable row level security;
alter table public.follows enable row level security;
alter table public.notifications enable row level security;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to anon, authenticated using (true);
drop policy if exists profiles_edit on public.profiles;
create policy profiles_edit on public.profiles for update to authenticated using (id=(select auth.uid())) with check (id=(select auth.uid()));
drop policy if exists articles_read on public.articles;
create policy articles_read on public.articles for select to anon, authenticated using (status='published' or author_id=(select auth.uid()));
drop policy if exists articles_insert on public.articles;
create policy articles_insert on public.articles for insert to authenticated with check (author_id=(select auth.uid()));
drop policy if exists articles_update on public.articles;
create policy articles_update on public.articles for update to authenticated using (author_id=(select auth.uid())) with check (author_id=(select auth.uid()));
drop policy if exists articles_delete on public.articles;
create policy articles_delete on public.articles for delete to authenticated using (author_id=(select auth.uid()));

drop policy if exists comments_read on public.comments;
create policy comments_read on public.comments for select to anon, authenticated using (
 exists(select 1 from public.articles a where a.id=article_id and (a.status='published' or a.author_id=(select auth.uid()))));
drop policy if exists comments_insert on public.comments;
create policy comments_insert on public.comments for insert to authenticated with check (
 author_id=(select auth.uid()) and exists(select 1 from public.articles a where a.id=article_id and a.status='published'));
drop policy if exists comments_delete on public.comments;
create policy comments_delete on public.comments for delete to authenticated using (
 author_id=(select auth.uid()) or exists(select 1 from public.articles a where a.id=article_id and a.author_id=(select auth.uid())));

drop policy if exists likes_read on public.likes;
create policy likes_read on public.likes for select to anon, authenticated using (
 exists(select 1 from public.articles a where a.id=article_id and a.status='published') or user_id=(select auth.uid()));
drop policy if exists likes_insert on public.likes;
create policy likes_insert on public.likes for insert to authenticated with check (
 user_id=(select auth.uid()) and exists(select 1 from public.articles a where a.id=article_id and a.status='published'));
drop policy if exists likes_delete on public.likes;
create policy likes_delete on public.likes for delete to authenticated using (user_id=(select auth.uid()));

drop policy if exists bookmarks_read on public.bookmarks;
create policy bookmarks_read on public.bookmarks for select to authenticated using (user_id=(select auth.uid()));
drop policy if exists bookmarks_insert on public.bookmarks;
create policy bookmarks_insert on public.bookmarks for insert to authenticated with check (
 user_id=(select auth.uid()) and exists(select 1 from public.articles a where a.id=article_id and a.status='published'));
drop policy if exists bookmarks_delete on public.bookmarks;
create policy bookmarks_delete on public.bookmarks for delete to authenticated using (user_id=(select auth.uid()));

drop policy if exists follows_read on public.follows;
create policy follows_read on public.follows for select to anon, authenticated using (true);
drop policy if exists follows_insert on public.follows;
create policy follows_insert on public.follows for insert to authenticated with check (follower_id=(select auth.uid()));
drop policy if exists follows_delete on public.follows;
create policy follows_delete on public.follows for delete to authenticated using (follower_id=(select auth.uid()));

drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated using (recipient_id=(select auth.uid()));
drop policy if exists notifications_mark_read on public.notifications;
create policy notifications_mark_read on public.notifications for update to authenticated using (recipient_id=(select auth.uid())) with check (recipient_id=(select auth.uid()));

-- Notifications are server-generated. Clients cannot forge actor/recipient.
create or replace function public.notify_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare recipient uuid; actor uuid; story uuid; activity text;
begin
  if tg_table_name = 'follows' then
    recipient := new.following_id; actor := new.follower_id; activity := 'follow'; story := null;
  else
    story := new.article_id;
    select author_id into recipient from public.articles where id=story and status='published';
    if tg_table_name = 'likes' then actor := new.user_id; activity := 'like';
    else actor := new.author_id; activity := 'comment'; end if;
  end if;
  if recipient is not null and recipient <> actor then
    insert into public.notifications(recipient_id,actor_id,article_id,kind)
    values(recipient,actor,story,activity);
  end if;
  return new;
end;
$$;
revoke all on function public.notify_activity() from public, anon, authenticated;
drop trigger if exists draftly_notify_like on public.likes;
create trigger draftly_notify_like after insert on public.likes for each row execute function public.notify_activity();
drop trigger if exists draftly_notify_comment on public.comments;
create trigger draftly_notify_comment after insert on public.comments for each row execute function public.notify_activity();
drop trigger if exists draftly_notify_follow on public.follows;
create trigger draftly_notify_follow after insert on public.follows for each row execute function public.notify_activity();

-- Narrow privileges: even with own-row access, clients cannot change IDs or forge notification fields.
revoke all on public.profiles,public.articles,public.comments,public.likes,public.bookmarks,public.follows,public.notifications from public,anon,authenticated;
grant select on public.profiles,public.articles,public.comments,public.likes,public.follows to anon,authenticated;
grant update(username,display_name,bio,avatar_path) on public.profiles to authenticated;
grant insert(author_id,title,subtitle,body,tags,cover_path,status) on public.articles to authenticated;
grant update(title,subtitle,body,tags,cover_path,status) on public.articles to authenticated;
grant delete on public.articles to authenticated;
grant insert(article_id,author_id,body),delete on public.comments to authenticated;
grant insert(article_id,user_id),delete on public.likes to authenticated;
grant select,delete on public.bookmarks to authenticated;
grant insert(article_id,user_id) on public.bookmarks to authenticated;
grant insert(follower_id,following_id),delete on public.follows to authenticated;
grant select on public.notifications to authenticated;
grant update(read_at) on public.notifications to authenticated;

-- Search returns only published articles, under the calling role's RLS.
create or replace function public.search_articles(query_text text, max_results integer default 40)
returns setof public.articles language sql stable security invoker set search_path = '' as $$
  select a.* from public.articles a
  where a.status='published' and (
    to_tsvector('english', a.title || ' ' || a.subtitle || ' ' || a.body) @@ websearch_to_tsquery('english',query_text)
    or lower(a.title) like '%' || lower(query_text) || '%'
    or exists(select 1 from unnest(a.tags) tag where lower(tag) like '%' || lower(query_text) || '%'))
  order by a.published_at desc limit least(greatest(coalesce(max_results,40),1),100);
$$;
revoke all on function public.search_articles(text,integer) from public;
grant execute on function public.search_articles(text,integer) to anon,authenticated;

-- Storage: cover files remain private until attached to a published article.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('draftly-covers','draftly-covers',false,5242880,array['image/jpeg','image/png','image/webp','image/avif']),
       ('draftly-avatars','draftly-avatars',true,2097152,array['image/jpeg','image/png','image/webp','image/avif'])
on conflict (id) do update set name=excluded.name, public=excluded.public, file_size_limit=excluded.file_size_limit, allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists draftly_cover_read on storage.objects;
create policy draftly_cover_read on storage.objects for select to anon,authenticated using (
 bucket_id='draftly-covers' and (
 (storage.foldername(name))[1]=(select auth.uid())::text
 or exists(select 1 from public.articles a where a.cover_path=storage.objects.name and a.status='published')));
drop policy if exists draftly_avatar_read on storage.objects;
create policy draftly_avatar_read on storage.objects for select to anon,authenticated using (bucket_id='draftly-avatars');
drop policy if exists draftly_media_upload on storage.objects;
create policy draftly_media_upload on storage.objects for insert to authenticated with check (
 bucket_id in ('draftly-covers','draftly-avatars') and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists draftly_media_delete on storage.objects;
create policy draftly_media_delete on storage.objects for delete to authenticated using (
 bucket_id in ('draftly-covers','draftly-avatars') and (storage.foldername(name))[1]=(select auth.uid())::text);
-- Notify PostgREST to reload its schema after the transaction commits.
notify pgrst, 'reload schema';
commit;
