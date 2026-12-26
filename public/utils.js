export const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const words = value => String(value ?? '').trim().split(/\s+/).filter(Boolean).length;
export const readingTime = body => {const count=words(body);return count?Math.ceil(count/220):0};
export const initials = name => String(name || 'Writer').trim().split(/\s+/).slice(0,2).map(s=>s[0]||'').join('').toUpperCase();
export const date = value => value ? new Intl.DateTimeFormat('en',{month:'short',day:'numeric',year:'numeric'}).format(new Date(value)) : '';
export const cleanTags = value => [...new Set(String(value||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean))].slice(0,5).map(t=>t.slice(0,30));
export const route = (page='',params={}) => '#/'+page+(Object.keys(params).length?'?'+new URLSearchParams(params):'');
export function getRoute(hash) {
 const [page='',qs=''] = hash.replace(/^#\/?/,'').split('?');
 return {page,params:new URLSearchParams(qs)};
}
// Deliberately small Markdown subset. Escape raw HTML before introducing allowed markup.
function inline(value){return esc(value).replace(/`([^`\n]+)`/g,'<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/\*([^*\n]+)\*/g,'<em>$1</em>')}
export function markdown(value){
  const out=[];let list=[],para=[];
  function flush(){if(para.length){out.push('<p>'+para.map(inline).join('<br>')+'</p>');para=[]}if(list.length){out.push('<ul>'+list.map(s=>'<li>'+inline(s)+'</li>').join('')+'</ul>');list=[]}}
  for(const line of String(value||'').replace(/\r/g,'').split('\n')){
    if(!line.trim()){flush();continue}
    if(/^[-*] /.test(line)){if(para.length)flush();list.push(line.slice(2));continue}
    if(list.length)flush();
    if(/^#{1,3} /.test(line)){flush();const level=Math.min(3,line.match(/^#+/)[0].length+1);out.push('<h'+level+'>'+inline(line.replace(/^#+ /,''))+'</h'+level+'>')}
    else if(line.startsWith('> ')){flush();out.push('<blockquote>'+inline(line.slice(2))+'</blockquote>')}
    else para.push(line)
  }flush();return out.join('')
}
export function validateImage(file,maxBytes){
 if(!file)return;
 if(!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type))throw Error('Choose a JPEG, PNG, WebP or AVIF image.');
 if(file.size>maxBytes)throw Error('Image is too large. Maximum '+Math.round(maxBytes/1048576)+' MB.');
}
export async function validateImageContent(file){
 if(!file)return;
 const bytes=new Uint8Array(await file.slice(0,16).arrayBuffer());
 const starts=(values)=>values.every((value,index)=>bytes[index]===value);
 const ascii=(offset,length)=>String.fromCharCode(...bytes.slice(offset,offset+length));
 const valid=file.type==='image/jpeg'?starts([0xff,0xd8,0xff]):file.type==='image/png'?starts([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]):file.type==='image/webp'?ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP':file.type==='image/avif'?ascii(4,4)==='ftyp'&&['avif','avis'].includes(ascii(8,4)):false;
 if(!valid)throw Error('The selected file content does not match its image type. Choose a valid JPEG, PNG, WebP or AVIF image.');
}
export function safeImage(url){
 try{const u=new URL(url);return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}
}
