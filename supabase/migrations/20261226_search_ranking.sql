-- Optional Draftly search ranking migration.
-- Review and apply to a staging Supabase project first. This file has not been run.
begin;

create or replace function public.search_articles(query_text text, max_results integer default 40)
returns setof public.articles
language sql stable security invoker set search_path = '' as $$
  with input as materialized (
    select left(btrim(coalesce(query_text,'')),120) as q,
           websearch_to_tsquery('english',left(btrim(coalesce(query_text,'')),120)) as tsq
  ), scored as (
    select a.id,
      case
        when lower(a.title)=lower(i.q) then 600
        when strpos(lower(a.title),lower(i.q))>0 then 500
        when exists(select 1 from unnest(a.tags) tag where lower(tag)=lower(i.q)) then 400
        when exists(select 1 from unnest(a.tags) tag where strpos(lower(tag),lower(i.q))>0) then 300
        when to_tsvector('english',a.title || ' ' || a.subtitle || ' ' || a.body) @@ i.tsq then 200
        when strpos(lower(a.subtitle),lower(i.q))>0 then 100
        else 0
      end as match_score,
      coalesce(ts_rank_cd(to_tsvector('english',a.title || ' ' || a.subtitle || ' ' || a.body),i.tsq),0) as text_rank,
      a.published_at
    from public.articles a cross join input i
    where i.q<>'' and a.status='published' and (
      lower(a.title)=lower(i.q)
      or strpos(lower(a.title),lower(i.q))>0
      or exists(select 1 from unnest(a.tags) tag where strpos(lower(tag),lower(i.q))>0)
      or to_tsvector('english',a.title || ' ' || a.subtitle || ' ' || a.body) @@ i.tsq
      or strpos(lower(a.subtitle),lower(i.q))>0
    )
  )
  select a.* from public.articles a join scored s on s.id=a.id
  order by s.match_score desc,s.text_rank desc,s.published_at desc,a.id desc
  limit least(greatest(coalesce(max_results,40),1),100);
$$;

revoke all on function public.search_articles(text,integer) from public;
grant execute on function public.search_articles(text,integer) to anon,authenticated;
notify pgrst,'reload schema';
commit;
