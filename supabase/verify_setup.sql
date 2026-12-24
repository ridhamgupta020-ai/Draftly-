-- Read-only structural checks. Safe before or after schema.sql, including when
-- one or more Draftly tables are absent.
with expected(table_name) as (values
 ('profiles'),('articles'),('comments'),('likes'),('bookmarks'),('follows'),('notifications')
)
select e.table_name, coalesce(c.relrowsecurity,false) as rls_enabled,
       (c.oid is not null) as table_exists
from expected e left join pg_namespace n on n.nspname='public'
left join pg_class c on c.relnamespace=n.oid and c.relname=e.table_name
order by e.table_name;

-- Expect private covers and public avatars. Storage schema is provided by Supabase.
select id, public, file_size_limit, allowed_mime_types
from storage.buckets where id in ('draftly-covers','draftly-avatars');

-- List policies that exist; an empty result is safe and indicates migration is needed.
select schemaname,tablename,policyname,cmd,roles
from pg_policies where
(schemaname='public' and tablename in ('profiles','articles','comments','likes','bookmarks','follows','notifications'))
or (schemaname='storage' and policyname like 'draftly_%')
order by schemaname,tablename,policyname;

-- Report profile coverage safely, even if public.profiles has not been created.
do $$
declare missing bigint;
begin
  if to_regclass('public.profiles') is null then
    raise notice 'missing_profiles: not checked because public.profiles does not exist';
  else
    execute 'select count(*) from auth.users u left join public.profiles p on p.id=u.id where p.id is null' into missing;
    raise notice 'missing_profiles: %', missing;
  end if;
end $$;

-- Structural checks don't prove authorization; follow the two-account checklist in README.
