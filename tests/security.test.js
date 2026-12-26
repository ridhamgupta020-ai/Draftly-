import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('browser configuration contains a public key type and no elevated key markers',async()=>{
  const config=await readFile(new URL('../public/config.js',import.meta.url),'utf8');
  const key=config.match(/SUPABASE_PUBLISHABLE_KEY:\s*["']([^"']+)["']/)?.[1]||'';
  assert.equal(key.startsWith('sb_publishable_')||key.split('.').length===3,true,'frontend key must be a public publishable or anon JWT');
  assert.equal(/sb_secret_|service_role/i.test(key),false,'frontend config must not contain elevated credentials');
});

test('published search and private bookmark policies remain scoped in SQL',async()=>{
  const schema=await readFile(new URL('../supabase/schema.sql',import.meta.url),'utf8');
  assert.equal(/create policy articles_read[\s\S]*?using \(status='published' or author_id=\(select auth\.uid\(\)\)\)/.test(schema),true);
  assert.equal(/create policy bookmarks_read[\s\S]*?to authenticated using \(user_id=\(select auth\.uid\(\)\)\)/.test(schema),true);
  assert.equal(/security invoker/.test(schema),true);
});
