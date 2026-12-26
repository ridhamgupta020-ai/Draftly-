import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewStories} from '../public/preview.js';
// Lightweight route-render integration test (no browser dependency).
// It exercises generated HTML and protects against startup/runtime errors in preview mode.
class Element {
  constructor(){this.innerHTML='';this.textContent='';this.dataset={};this.classList={add(){},remove(){}}}
  querySelector(selector){if(selector!=='.article h1')return null;const match=this.innerHTML.match(/<article class="article">[\s\S]*?<h1>(.*?)<\/h1>/);return match?{textContent:match[1]}:null}
}
const els=new Map(['#main','#header','#year','#toast'].map(id=>[id,new Element()]));
const listeners={};
globalThis.window={DRAFTLY_CONFIG:{},addEventListener:(name,cb)=>{listeners[name]=cb},scrollTo(){}};
globalThis.document={querySelector:s=>els.get(s),getElementById:id=>els.get('#'+id),addEventListener(){},documentElement:new Element(),title:''};
globalThis.localStorage={getItem:()=>null,setItem(){}};
globalThis.location={hash:'#/'};
globalThis.scrollTo=()=>{};
const pause=()=>new Promise(r=>setTimeout(r,15));
const html=()=>els.get('#main').innerHTML;
previewStories[0].likes=[{count:1}];
async function go(hash){globalThis.location.hash=hash;listeners.hashchange();await pause()}
test('Draftly renders the preview home, topic filters, article, search and guarded routes',async()=>{
 await import('../public/app.js');await pause();
 assert.match(html(),/Ideas deserve/);assert.match(html(),/Preview mode/);
 assert.equal((html().match(/class="story-card"/g)||[]).length,4);
 assert.match(html(),/· 1 like</);assert.doesNotMatch(html(),/· 1 likes</);
 await go('#/discover?tag=technology');assert.equal((html().match(/class="story-card"/g)||[]).length,1);
 await go('#/article?id=demo-2');assert.match(html(),/What building things teaches us/);assert.match(html(),/<h3>Start small<\/h3>/);assert.equal(document.title,'What building things teaches us · Draftly');
 await go('#/search?q=design');assert.match(html(),/Search Draftly/);assert.match(html(),/invisible architecture/);
 await go('#/editor');assert.match(html(),/Connect Supabase/);
 await go('#/bookmarks');assert.match(html(),/Connect Supabase/);
 await go('#/signin');assert.match(html(),/Welcome back/);assert.match(html(),/type="submit" disabled/);
 await go('#/setup');assert.match(html(),/supabase\/schema.sql/);
 await go('#/profile?id=demo-maya');assert.match(html(),/Maya Chen/);
 await go('#/article?id=not-found');assert.match(html(),/Story not found/);
});
