import {safeImage,validateImage,validateImageContent} from './utils.js';
import {normalizeSearchQuery,preserveRankedHits} from './search.js';
export const cfg=window.DRAFTLY_CONFIG||{};
export let db=null;
export function configured(){return Boolean(cfg.SUPABASE_URL?.trim() && cfg.SUPABASE_PUBLISHABLE_KEY?.trim())}
export async function connect(){
  if(!configured())return null;
  const url=new URL(cfg.SUPABASE_URL);
  if(url.protocol!=='https:' && !['localhost','127.0.0.1'].includes(url.hostname))throw Error('Supabase URL must use HTTPS.');
  const key=cfg.SUPABASE_PUBLISHABLE_KEY.trim();
  if(key.startsWith('sb_secret_'))throw Error('Use a public publishable key, not a secret key.');
  if(key.split('.').length===3){let payload;try{payload=JSON.parse(atob(key.split('.')[1].replaceAll('-','+').replaceAll('_','/')))}catch{}if(payload?.role && payload.role!=='anon')throw Error('Use a public anon key, not an elevated credential.')}
  const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');
  db=createClient(url.href.replace(/\/$/,''),key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}});
  return db;
}
export async function result(p){const {data,error}=await p;if(error){const message=error.message||'Supabase request failed.';if(error.code==='42P01'||error.code==='PGRST205'||error.code==='PGRST204')throw Error(`${message} The Draftly schema may not be installed or the PostgREST schema cache may be stale. Run supabase/schema.sql, then refresh the schema cache.`);throw Error(message)}return data}
const columns='*,profiles:profiles!articles_author_id_fkey(id,display_name,username,bio,avatar_path),likes(count),comments(count)';
export async function stories({tag='',following=null,author=null,offset=0,limit=12}={}){
  let q=db.from('articles').select(columns).eq('status','published').order('published_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+limit-1);
  if(tag)q=q.contains('tags',[tag]);
  if(author)q=q.eq('author_id',author);
  if(following!==null){if(!following.length)return [];q=q.in('author_id',following)}
  return result(q);
}
export async function search(query){
  const normalized=normalizeSearchQuery(query);if(!normalized)return [];
  // Full-text search RPC respects RLS. Fetch card metadata in a second query.
  const hits=await result(db.rpc('search_articles',{query_text:normalized,max_results:60}));
  if(!hits?.length)return [];
  const rows=await result(db.from('articles').select(columns).in('id',hits.map(x=>x.id)).eq('status','published'));
  return preserveRankedHits(hits,rows);
}
export const story=id=>result(db.from('articles').select(columns).eq('id',id).maybeSingle());
export const profile=id=>result(db.from('profiles').select('*').eq('id',id).maybeSingle());
export const myStories=id=>result(db.from('articles').select(columns).eq('author_id',id).order('updated_at',{ascending:false}));
export const follows=id=>result(db.from('follows').select('following_id').eq('follower_id',id));
export const saved=id=>result(db.from('bookmarks').select('article_id,created_at,articles('+columns+')').eq('user_id',id).order('created_at',{ascending:false}));
export const comments=id=>result(db.from('comments').select('*,profiles:profiles!comments_author_id_fkey(id,display_name,username,avatar_path)').eq('article_id',id).order('created_at',{ascending:true}));
export const notifications=id=>result(db.from('notifications').select('*,actor:profiles!notifications_actor_id_fkey(id,display_name,username,avatar_path)').eq('recipient_id',id).order('created_at',{ascending:false}).limit(100));
export const count = async (table,filter)=>{let q=db.from(table).select('*',{head:true,count:'exact'});for(const [k,v] of Object.entries(filter))q=q.eq(k,v);const {count,error}=await q;if(error)throw Error(error.message);return count||0};
export const liked=async (article,user)=>Boolean(await result(db.from('likes').select('article_id').eq('article_id',article).eq('user_id',user).maybeSingle()));
export const bookmarked=async (article,user)=>Boolean(await result(db.from('bookmarks').select('article_id').eq('article_id',article).eq('user_id',user).maybeSingle()));
export const isFollowing=async (target,user)=>Boolean(await result(db.from('follows').select('following_id').eq('following_id',target).eq('follower_id',user).maybeSingle()));
export async function toggle(table,keys,exists){if(exists){let q=db.from(table).delete();for(const [k,v] of Object.entries(keys))q=q.eq(k,v);return result(q)}return result(db.from(table).insert(keys))}
const coverCache=new Map(),coverRequests=new Map();let mediaCacheGeneration=0;
export async function coverUrl(path){
  if(!path||!db)return '';const cached=coverCache.get(path);if(cached&&cached.expires>Date.now())return cached.url;
  const generation=mediaCacheGeneration,key=generation+':'+path,pending=coverRequests.get(key);if(pending)return pending;
  const request=(async()=>{try{const data=await result(db.storage.from('draftly-covers').createSignedUrl(path,600));const url=safeImage(data.signedUrl);if(generation===mediaCacheGeneration)coverCache.set(path,{url,expires:Date.now()+540000});return url}catch{return ''}finally{coverRequests.delete(key)}})();
  coverRequests.set(key,request);return request;
}
export function clearMediaCache(){mediaCacheGeneration++;coverCache.clear();coverRequests.clear()}
export function avatarUrl(path){return path&&db?safeImage(db.storage.from('draftly-avatars').getPublicUrl(path).data.publicUrl):''}
export async function upload(file,user,bucket){
  validateImage(file,bucket==='draftly-avatars'?2097152:5242880);
  await validateImageContent(file);
  const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif'}[file.type];
  const path=user+'/'+crypto.randomUUID()+'.'+ext;
  await result(db.storage.from(bucket).upload(path,file,{contentType:file.type,upsert:false,cacheControl:'600'}));return path;
}
export async function resolveCovers(rows){const requested=new Map();return Promise.all(rows.map(async a=>{let task=requested.get(a.cover_path);if(!task){task=coverUrl(a.cover_path);requested.set(a.cover_path,task)}return {...a,coverUrl:await task}}))}
