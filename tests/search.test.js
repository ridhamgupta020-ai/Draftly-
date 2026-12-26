import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSearchQuery,preserveRankedHits} from '../public/search.js';

test('search query normalization rejects empty input and bounds special text',()=>{
  assert.equal(normalizeSearchQuery('   \n\t '),'');
  assert.equal(normalizeSearchQuery('  design   systems  '),'design systems');
  assert.equal(normalizeSearchQuery('%_ & (design) ').slice(0,120),'%_ & (design)');
  assert.equal(normalizeSearchQuery('x'.repeat(200)).length,120);
});

test('search hydration preserves ranked RPC order and removes duplicates',()=>{
  const rows=[{id:'tag'},{id:'exact'},{id:'fulltext'},{id:'tag',title:'duplicate'}];
  const hits=[{id:'exact'},{id:'missing'},{id:'tag'},{id:'exact'},{id:'fulltext'}];
  assert.deepEqual(preserveRankedHits(hits,rows),[{id:'exact'},{id:'tag'},{id:'fulltext'}]);
});
