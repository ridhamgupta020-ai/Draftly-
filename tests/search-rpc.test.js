import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('search ranking migration ranks titles and topics before full text and date',async()=>{
  const sql=await readFile(new URL('../supabase/migrations/20261226_search_ranking.sql',import.meta.url),'utf8');
  const exact=sql.indexOf('when lower(a.title)=lower(i.q) then 600');
  const partial=sql.indexOf('when strpos(lower(a.title),lower(i.q))>0 then 500');
  const tag=sql.indexOf('then 400');
  const fullText=sql.indexOf('then 200');
  const subtitle=sql.indexOf('then 100');
  assert.ok(exact>=0&&exact<partial&&partial<tag&&tag<fullText&&fullText<subtitle);
  assert.match(sql,/a\.status='published'/);assert.match(sql,/security invoker/);assert.match(sql,/i\.q<>''/);
});
