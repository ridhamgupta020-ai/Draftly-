-- Read-only structural checks. Run after schema.sql. All seven tables should show RLS enabled.
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in
('profiles','articles','comments','likes','bookmarks','follows','notifications')
order by c.relname;

-- Expect private covers and public avatars.
select id, public, file_size_limit, allowed_mime_types
from storage.buckets where id in ('draftly-covers','draftly-avatars');

-- Expect policies on each of the seven public tables and Draftly storage objects.
select schemaname,tablename,policyname,cmd,roles
from pg_policies where
(schemaname='public' and tablename in ('profiles','articles','comments','likes','bookmarks','follows','notifications'))
or (schemaname='storage' and policyname like 'draftly_%')
order by schemaname,tablename,policyname;

-- Look for a profile corresponding to every existing auth user. Expect 0 missing.
select count(*) as missing_profiles
from auth.users u left join public.profiles p on p.id=u.id where p.id is null;

-- Structural checks don't prove authorization; also follow the two-account checklist in README.
