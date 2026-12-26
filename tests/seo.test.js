import {test} from 'node:test';
import assert from 'node:assert/strict';
import {articleMetadata,applyMetadata,clearArticleMetadata} from '../public/seo.js';

class Element {
  constructor(tag){this.tagName=tag;this.attributes={};this.removed=false}
  setAttribute(name,value){this.attributes[name]=String(value)}
  getAttribute(name){return this.attributes[name]}
  remove(){this.removed=true}
}
function fakeDocument(){
  const nodes=[];const head={querySelector(selector){return nodes.find(node=>!node.removed&&matches(node,selector))||null},append(node){nodes.push(node)}};
  return {title:'',head,createElement:tag=>new Element(tag),nodes};
}
function matches(node,selector){
  const attr=selector.match(/^(meta|link)\[(name|property|rel)="([^"]+)"\]$/);return Boolean(attr&&node.tagName===attr[1]&&node.getAttribute(attr[2])===attr[3]);
}

test('article metadata is bounded, safe text and includes share and canonical fields',()=>{
  const meta=articleMetadata({title:'A story',subtitle:'A useful summary',coverUrl:'https://cdn.example/cover.webp',profiles:{display_name:'Writer'},published_at:'2026-12-26T00:00:00Z',status:'published'},'https://draftly.example/#/article?id=42');
  assert.equal(meta.title,'A story · Draftly');assert.equal(meta.description,'A useful summary');assert.equal(meta.author,'Writer');
  assert.equal(meta.image,'https://cdn.example/cover.webp');assert.equal(meta.publishedAt,'2026-12-26T00:00:00.000Z');assert.equal(meta.robots,'index,follow');
  assert.equal(articleMetadata({body:'**A useful** story body'},'/article').description,'A useful story body');
});

test('metadata updates on article navigation and clears article-only fields',()=>{
  const doc=fakeDocument();
  applyMetadata(articleMetadata({title:'First',subtitle:'First description',coverUrl:'https://cdn.example/1.jpg',profiles:{display_name:'One'},published_at:'2026-12-26',status:'published'},'https://draftly.example/#/article?id=1'),doc);
  assert.equal(doc.title,'First · Draftly');assert.equal(doc.head.querySelector('meta[property="og:image"]').getAttribute('content'),'https://cdn.example/1.jpg');
  applyMetadata(articleMetadata({title:'Second',body:'Second body'},'https://draftly.example/#/article?id=2'),doc);
  assert.equal(doc.head.querySelector('meta[property="og:title"]').getAttribute('content'),'Second · Draftly');
  assert.equal(doc.head.querySelector('meta[name="robots"]').getAttribute('content'),'noindex,nofollow');
  assert.equal(doc.head.querySelector('meta[property="og:image"]'),null);
  clearArticleMetadata(doc);assert.equal(doc.head.querySelector('meta[property="og:type"]').getAttribute('content'),'website');assert.equal(doc.head.querySelector('meta[name="robots"]'),null);
});
