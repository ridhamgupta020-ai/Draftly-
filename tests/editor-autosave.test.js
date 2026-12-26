import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DebouncedSaveQueue,canAutosave} from '../public/editor-autosave.js';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

test('only private drafts are eligible for automatic database saves',()=>{
  assert.equal(canAutosave('draft'),true);assert.equal(canAutosave('published'),false);
});

test('autosave debounces edits and saves only the latest value',async()=>{
  const saved=[],states=[];const queue=new DebouncedSaveQueue(async value=>{saved.push(value);return value},{delay:15,onState:s=>states.push(s.status)});
  queue.schedule('first');queue.schedule('latest');await delay(35);
  assert.deepEqual(saved,['latest']);assert.equal(states.at(-1),'saved');
});

test('overlapping edits serialize saves and stale completion does not report Saved',async()=>{
  let releaseFirst,active=0,maxActive=0;const saved=[],states=[];
  const queue=new DebouncedSaveQueue(async value=>{active++;maxActive=Math.max(maxActive,active);saved.push(value);if(value==='old')await new Promise(resolve=>{releaseFirst=resolve});active--;return value},{delay:1000,onState:s=>states.push(s.status)});
  queue.schedule('old');const running=queue.flush();await delay(0);queue.schedule('new');releaseFirst();await running;
  assert.deepEqual(saved,['old','new']);assert.equal(maxActive,1);assert.deepEqual(states.filter(x=>x==='saved'),['saved']);
});

test('failed saves retain the latest value for an explicit retry',async()=>{
  let attempts=0;const states=[];const queue=new DebouncedSaveQueue(async value=>{if(++attempts===1)throw Error('offline');return value},{delay:1000,onState:s=>states.push(s.status)});
  queue.schedule('draft');await assert.rejects(queue.flush(),/offline/);assert.equal(states.at(-1),'failed');
  assert.equal(await queue.flush(),'draft');assert.deepEqual(states.slice(-2),['saving','saved']);
});

test('two immediate saves are serialized and do not create concurrent writes',async()=>{
  const saved=[];const queue=new DebouncedSaveQueue(async value=>{await delay(5);saved.push(value);return value},{delay:1000});
  await Promise.all([queue.saveNow('first'),queue.saveNow('second')]);
  assert.deepEqual(saved,['first','second']);
});
