const plainText=value=>String(value||'').replace(/[`*_>#\[\]()-]/g,' ').replace(/\s+/g,' ').trim();
export function articleMetadata(article,url){
  const title=String(article?.title||'Draftly').trim()||'Draftly';
  const description=(String(article?.subtitle||'').trim()||plainText(article?.body).slice(0,200)||'Read stories and ideas on Draftly.').slice(0,200);
  const author=String(article?.profiles?.display_name||article?.author_name||'').trim();
  const image=String(article?.coverUrl||'').trim();
  const timestamp=article?.published_at?Date.parse(article.published_at):NaN;
  const published=article?.status==='published';
  return {title:title+' · Draftly',description,url:String(url),image,author,publishedAt:published&&!Number.isNaN(timestamp)?new Date(timestamp).toISOString():'',robots:published?'index,follow':'noindex,nofollow'};
}
function meta(doc,attribute,value,content){
  let node=doc.head.querySelector(`meta[${attribute}="${attribute==='name'?value:value}"]`);
  if(!node){node=doc.createElement('meta');node.setAttribute(attribute,value);doc.head.append(node)}
  node.setAttribute('content',content);
}
export function applyMetadata(values,doc=globalThis.document){
  if(!doc)return;
  doc.title=values.title;
  if(!doc.head)return;
  meta(doc,'name','description',values.description);
  meta(doc,'name','robots',values.robots||'index,follow');
  meta(doc,'property','og:type','article');meta(doc,'property','og:title',values.title);meta(doc,'property','og:description',values.description);meta(doc,'property','og:url',values.url);
  meta(doc,'name','twitter:card',values.image?'summary_large_image':'summary');meta(doc,'name','twitter:title',values.title);meta(doc,'name','twitter:description',values.description);
  if(values.image){meta(doc,'property','og:image',values.image);meta(doc,'name','twitter:image',values.image)}else for(const selector of ['meta[property="og:image"]','meta[name="twitter:image"]'])doc.head.querySelector(selector)?.remove();
  if(values.author)meta(doc,'property','article:author',values.author);else doc.head.querySelector('meta[property="article:author"]')?.remove();
  if(values.publishedAt)meta(doc,'property','article:published_time',values.publishedAt);else doc.head.querySelector('meta[property="article:published_time"]')?.remove();
  let canonical=doc.head.querySelector('link[rel="canonical"]');if(!canonical){canonical=doc.createElement('link');canonical.setAttribute('rel','canonical');doc.head.append(canonical)}canonical.setAttribute('href',values.url);
}
export function clearArticleMetadata(doc=globalThis.document,{title='Draftly — Where ideas become stories.',description='Draftly — a space for curious minds and remarkable stories.',url=globalThis.location?.href||''}={}){
  if(!doc)return;doc.title=title;if(!doc.head)return;
  for(const selector of ['meta[name="robots"]','meta[property="article:author"]','meta[property="article:published_time"]','meta[property="og:image"]','meta[name="twitter:image"]'])doc.head.querySelector(selector)?.remove();
  meta(doc,'name','description',description);meta(doc,'property','og:type','website');meta(doc,'property','og:title',title);meta(doc,'property','og:description',description);meta(doc,'property','og:url',url);meta(doc,'name','twitter:card','summary');meta(doc,'name','twitter:title',title);meta(doc,'name','twitter:description',description);
  let canonical=doc.head.querySelector('link[rel="canonical"]');if(!canonical){canonical=doc.createElement('link');canonical.setAttribute('rel','canonical');doc.head.append(canonical)}canonical.setAttribute('href',url);
}
