import * as api from './db.js';
import {esc,words,readingTime,initials,date,cleanTags,route,getRoute,markdown,validateImage,validateImageContent} from './utils.js';
import {previewStories,previewAuthors} from './preview.js';
import {DebouncedSaveQueue,canAutosave} from './editor-autosave.js';
import {articleMetadata,applyMetadata,clearArticleMetadata} from './seo.js';
import {normalizeSearchQuery} from './search.js';
const main=document.querySelector('#main'), header=document.querySelector('#header');
const state={user:null,profile:null,ready:false,connected:false,connectionError:'',generation:0,dirty:false,editor:null,allowLeave:false,theme:localStorage.getItem('draftly-theme')||'light'};
document.documentElement.dataset.theme=state.theme;
document.getElementById('year').textContent=new Date().getFullYear();
const topics=['All','Technology','Design','Creativity','Culture','Personal growth','Science','Business','Writing'];
const e=esc;
const link=(page,params)=>e(route(page,params));
const current=()=>getRoute(location.hash);
const wait=()=>'<div class="loading"><span></span> Loading…</div>';
const btn=(label,href,cls='btn-primary')=>'<a class="btn '+cls+'" href="'+e(href)+'">'+e(label)+'</a>';
function toast(message){const el=document.getElementById('toast');el.textContent=message;el.classList.add('visible');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('visible'),3500)}
function fail(message){return '<section class="error-panel"><h2>Something needs attention</h2><p>'+e(message)+'</p><button class="btn btn-outline" data-action="reload">Try again</button></section>'}
function empty(title,copy,action=''){return '<div class="empty"><h3>'+e(title)+'</h3><p>'+e(copy)+'</p>'+action+'</div>'}
const recoveryPrefix='draftly:editor:';
function editorRecoveryKey(editor,id=editor.id){return recoveryPrefix+editor.ownerId+':'+(id||'new')}
function clearEditorRecovery(editor){if(!editor)return;try{if(editor.recoveryKey)sessionStorage.removeItem(editor.recoveryKey);sessionStorage.removeItem(editorRecoveryKey(editor,null));if(editor.id)sessionStorage.removeItem(editorRecoveryKey(editor,editor.id))}catch{}}
function clearAllEditorRecovery(){try{for(let i=sessionStorage.length-1;i>=0;i--){const key=sessionStorage.key(i);if(key?.startsWith(recoveryPrefix))sessionStorage.removeItem(key)}}catch{}}
function storeEditorRecovery(editor,snapshot){try{editor.recoveryKey=editorRecoveryKey(editor);sessionStorage.setItem(editor.recoveryKey,JSON.stringify({ownerId:editor.ownerId,id:editor.id,title:snapshot.title,subtitle:snapshot.subtitle,body:snapshot.body,tags:snapshot.tags,coverPath:snapshot.coverPath,revision:snapshot.revision,savedAt:Date.now()}))}catch{}}
function loadEditorRecovery(editor,article){try{const key=editorRecoveryKey(editor),raw=sessionStorage.getItem(key);if(!raw)return null;const saved=JSON.parse(raw),savedAt=Number(saved.savedAt),age=Date.now()-savedAt,serverTime=Date.parse(article?.updated_at||'');if(saved.ownerId!==editor.ownerId||!Number.isFinite(savedAt)||age>7*24*60*60*1000||(Number.isFinite(serverTime)&&savedAt<=serverTime)){sessionStorage.removeItem(key);return null}editor.recoveryKey=key;return saved}catch{return null}}
function moveEditorRecovery(editor,oldId,newId){try{const from=editorRecoveryKey(editor,oldId),to=editorRecoveryKey(editor,newId),value=sessionStorage.getItem(from);if(value)sessionStorage.setItem(to,value);sessionStorage.removeItem(from);editor.recoveryKey=to}catch{}}
function avatar(p,size=''){return '<span class="avatar '+size+'">'+(api.avatarUrl(p?.avatar_path)?'<img alt="" src="'+e(api.avatarUrl(p.avatar_path))+'" loading="lazy">':e(initials(p?.display_name)))+'</span>'}
function authorLink(p){return p?'<a href="'+link('profile',{id:p.id})+'">'+e(p.display_name)+'</a>':'Writer'}
function count(a,key){return Number(a?.[key]?.[0]?.count||0)}
function quantity(value,singular){return value+' '+singular+(value===1?'':'s')}
function requireUser(){if(!state.connected){toast('Connect Supabase in config.js to use this feature.');navigate('setup');return false}if(!state.user){navigate('signin');return false}return true}
function navigate(page='',params={}){const next=route(page,params);if(next===location.hash){render();return}location.hash=next}
function renderHeader(){
 const {page}=current();const n=(pageName,label)=>'<a href="'+link(pageName)+'" '+(page===pageName?'aria-current="page"':'')+'>'+label+'</a>';
 header.innerHTML='<div class="nav"><a class="brand" href="#/" aria-label="Draftly home">draftly<span>.</span></a><nav class="navlinks" aria-label="Main navigation">'+n('','Discover')+n('following','Following')+n('bookmarks','Reading list')+(state.user?n('dashboard','My stories'):'')+'</nav><div class="nav-actions"><form id="header-search" class="header-search" role="search"><span aria-hidden="true">⌕</span><input type="search" name="query" aria-label="Search stories" placeholder="Search stories" maxlength="120"></form><a class="icon-btn mobile-only" href="#/search" aria-label="Search">⌕</a><button class="icon-btn" data-action="theme" title="Toggle appearance" aria-label="Toggle appearance">'+(state.theme==='dark'?'☀':'☾')+'</button>'+(state.user?'<a class="icon-btn" href="#/notifications" aria-label="Notifications" title="Notifications">♧</a><a href="'+link('profile',{id:state.user.id})+'" title="My profile" aria-label="My profile">'+avatar(state.profile||{display_name:'You'})+'</a>':'<a class="btn btn-quiet" href="#/signin">Sign in</a>')+ '<a class="btn btn-primary nav-write" href="#/editor">✎ &nbsp;Write</a></div></div>';
}
function cover(a,large=false){const cls=large?'story-cover':'cover';return '<div class="'+cls+'">'+(a.coverUrl?'<img src="'+e(a.coverUrl)+'" alt="" loading="lazy">':'<div class="cover-art art-'+(a.art??Math.abs(String(a.id).split('').reduce((s,c)=>s+c.charCodeAt(0),0))%4)+'"><strong>'+e(a.artText||a.tags?.[0]||'Draftly')+'</strong></div>')+'</div>'}
function storyCard(a){const url=link('article',{id:a.id});return '<article class="story-card"><a href="'+url+'" aria-label="'+e(a.title)+'">'+cover(a)+'</a><div class="story-content"><div class="story-meta">'+avatar(a.profiles)+'<span>'+authorLink(a.profiles)+' · '+e(date(a.published_at))+'</span></div><a class="story-title" href="'+url+'">'+e(a.title)+'</a><p class="story-excerpt">'+e(a.subtitle||a.body?.slice(0,180)||'')+'</p><div class="story-bottom"><span class="tag">'+e(a.tags?.[0]||'Story')+'</span><span>'+quantity(readingTime(a.body),'min read')+' · '+quantity(count(a,'likes'),'like')+'</span></div></div></article>'}
const cards=rows=>'<div class="story-grid">'+(rows.length?rows.map(storyCard).join(''):empty('No stories here yet','Check back soon or start writing your own.',btn('Write a story',route('editor'))))+'</div>';
const notice=()=>!state.connected?'<div class="notice"><span><strong>Preview mode.</strong> These are sample stories. Connect your Supabase project for live publishing and accounts.</span><a class="text-link" href="#/setup">Setup guide</a></div>':'';
const hero=()=>'<section class="hero"><div class="hero-copy"><div class="hero-kicker">A space for curious minds</div><h1>Ideas deserve<br>to be <em>heard.</em></h1><p>Discover stories that move you, share what matters, and find your people on Draftly.</p><div class="hero-buttons">'+btn('Start writing →',route('editor'))+'<a class="btn btn-outline" href="#/discover">Explore stories</a></div></div><div class="hero-art" aria-hidden="true"><div class="art-orbit"></div><div class="art-dot"></div><div class="book-back"></div><div class="book"><b>DRAFTLY / JOURNAL</b><strong>Make<br>room for<br>ideas.</strong><div class="scribble"></div></div></div></section>';
const intro=(title,sub,action='')=>'<div class="section-head page-intro"><div><h1 class="section-title">'+e(title)+'</h1><p class="muted">'+e(sub)+'</p></div>'+action+'</div>';
const topicbar=(tag='',page='discover')=>'<div class="topicbar" aria-label="Topics">'+topics.map(t=>'<a class="chip '+((tag===t.toLowerCase()||(!tag&&t==='All'))?'active':'')+'" href="'+link(page,t==='All'?{}:{tag:t.toLowerCase()})+'">'+e(t)+'</a>').join('')+'</div>';
let feed={tag:'',rows:[],following:null,offset:0,more:false,generation:0};
let metadataArticle=null;
function side(rows){const people=[...new Map(rows.filter(a=>a.profiles&&a.profiles.id!==state.user?.id).map(a=>[a.profiles.id,a.profiles])).values()].slice(0,3);return '<aside class="sidebar"><div class="side-block"><h3>Writers to discover</h3>'+(people.length?people.map(p=>'<a class="writer" href="'+link('profile',{id:p.id})+'">'+avatar(p)+'<span><span class="writer-name">'+e(p.display_name)+'</span><small>@'+e(p.username)+'</small></span><span style="margin-left:auto">↗</span></a>').join(''):'<p class="muted">Writers will appear as stories are published.</p>')+'</div><div class="side-cta"><h3>Your next great story starts here.</h3><p>Write, draft and publish in your own voice.</p>'+btn('Open editor',route('editor'),'btn-dark')+'</div></aside>'}
async function feedPage(page,params,gen){
 const tag=params.get('tag')||'';let following=null;
 if(page==='following'){if(!state.connected||!state.user)return locked('Following','Sign in to read new stories from writers you follow.');following=(await api.follows(state.user.id)).map(x=>x.following_id)}
 let rows=state.connected?await api.resolveCovers(await api.stories({tag,following})):previewStories.filter(a=>!tag||a.tags.includes(tag));
 if(gen!==state.generation)return '';
 feed={tag,rows,following,offset:rows.length,more:state.connected&&rows.length===12,generation:gen};
 return '<div class="page">'+(!page?hero()+notice():intro(page==='following'?'Your following feed':'Explore stories',page==='following'?'A little more of what you love.':'Find your next favorite read.')+notice())+'<div class="section-head"><div><h2>'+(page==='following'?'Latest from your writers':'Discover stories')+'</h2><p class="muted">'+(tag?'Showing '+e(tag):'A fresh perspective, one story at a time.')+'</p></div></div><div class="layout"><div>'+topicbar(tag,page==='following'?'following':'discover')+'<div id="feed-cards">'+cards(rows)+'</div><div id="load-more" class="center" style="margin-top:19px">'+(feed.more?'<button class="btn btn-outline" data-action="more">Load more stories</button>':'')+'</div></div>'+side(rows)+'</div></div>';
}
function locked(title,copy){return '<div class="page">'+intro(title,copy)+empty('Make Draftly yours',!state.connected?'Connect your Supabase project first to enable live accounts.':'Sign in to continue.',btn(!state.connected?'Connect Supabase':'Sign in',route(!state.connected?'setup':'signin')) )+'</div>'}
function setupPage(){return '<div class="page">'+intro('Connect your workspace','Bring Draftly to life with your own Supabase project.')+'<div class="panel stack" style="max-width:760px"><h3>1. Create the database</h3><p>Open your Supabase dashboard and run <code>supabase/schema.sql</code> once in a fresh project’s SQL Editor. This installs the tables, triggers, policies and media buckets.</p><h3>2. Configure your frontend</h3><p>Open <code>public/config.js</code> and paste the project URL and public publishable (or anon) key. Never use a secret key in frontend code.</p><h3>3. Enable Google sign-in (optional)</h3><p>Configure Google in Supabase Authentication → Providers. Add this application’s exact origin to the redirect allowlist and set the Site URL.</p><h3>4. Reload and create an account</h3><p>Use email/password or Google sign-in, then publish your first story.</p><div class="row">'+btn('Open Supabase','https://supabase.com/dashboard')+btn('Back to stories',route(),'btn-outline')+'</div>'+(state.connectionError?'<p class="form-error">'+e(state.connectionError)+'</p>':'')+'</div></div>'}
function authPage(page){if(state.user&&page!=='reset')return '<div class="page">'+empty('You are already signed in','Start writing or view your dashboard.',btn('Dashboard',route('dashboard')))+'</div>';
 const isSignup=page==='signup',isForgot=page==='forgot',isReset=page==='reset';
 const title=isSignup?'Join Draftly':isForgot?'Reset your password':isReset?'Set a new password':'Welcome back.';
 const fields=(isSignup?'<div class="field"><label for="name">Display name</label><input id="name" name="name" autocomplete="name" maxlength="80" required placeholder="Your name"></div>':'')+(!isReset?'<div class="field"><label for="email">Email address</label><input id="email" type="email" name="email" autocomplete="email" required placeholder="you@example.com"></div>':'')+(!isForgot?'<div class="field"><label for="password">Password</label><input id="password" type="password" name="password" minlength="'+(isSignup||isReset?8:1)+'" autocomplete="'+(isSignup||isReset?'new-password':'current-password')+'" required placeholder="'+(isSignup||isReset?'At least 8 characters':'Your password')+'"></div>':'');
 return '<div class="page"><div class="auth-shell"><div class="auth-visual"><a class="brand" href="#/">draftly<span>.</span></a><h2>Where ideas<br>become <em>stories.</em></h2><p style="color:#c9cdc2">A home for what you have to say.</p></div><div class="auth-content stack"><h1>'+title+'</h1><p class="muted">'+(isSignup?'Find your people. Tell your story.':isForgot?'We’ll email you a password recovery link.':isReset?'Choose a password for your account.':'Continue your writing journey.')+'</p>'+(!state.connected?'<div class="notice"><strong>Supabase not connected</strong><a href="#/setup" class="text-link">Setup guide</a></div>':'')+(!isForgot&&!isReset?'<button class="btn btn-outline full" data-action="google" '+(!state.connected?'disabled':'')+'>Continue with Google</button><div class="separator">or use email</div>':'')+'<form id="auth-form" data-mode="'+page+'" class="stack">'+fields+'<div class="form-error" role="alert"></div><div class="form-success" role="status"></div><button class="btn btn-primary full" type="submit" '+(!state.connected?'disabled':'')+'>'+(isSignup?'Create account':isForgot?'Send recovery link':isReset?'Update password':'Sign in')+'</button></form>'+(!isSignup&&!isForgot&&!isReset?'<a class="text-link" href="#/forgot">Forgot password?</a>':'')+'<p class="center muted">'+(isSignup?'Already have an account? <a class="text-link" href="#/signin">Sign in</a>':isForgot||isReset?'<a class="text-link" href="#/signin">Back to sign in</a>':'New to Draftly? <a class="text-link" href="#/signup">Create an account</a>')+'</p></div></div></div>';
}
async function searchPage(params){const query=normalizeSearchQuery(params.get('q'));const rows=query?(state.connected?await api.resolveCovers(await api.search(query)):previewStories.filter(x=>(x.title+' '+x.subtitle+' '+x.tags.join(' ')+' '+x.body).toLowerCase().includes(query.toLowerCase()))):[];return '<div class="page">'+intro('Search Draftly','Find stories, topics and ideas.')+'<form id="main-search" class="row" style="margin-bottom:25px"><div class="field" style="flex:1"><label class="sr-only" for="search-input">Search stories</label><input id="search-input" name="query" maxlength="120" type="search" value="'+e(query)+'" placeholder="What are you curious about?" required></div><button class="btn btn-primary">Search</button></form>'+(query?'<p class="muted">'+rows.length+' result'+(rows.length===1?'':'s')+' for “'+e(query)+'”</p>'+cards(rows):empty('Find something worth reading','Search by story title, topic or keyword.'))+'</div>'}
async function articlePage(params,gen){const id=params.get('id');let a=state.connected?await api.story(id):previewStories.find(x=>x.id===id);if(!a)return '<div class="page">'+empty('Story not found','It may be private, unpublished or removed.',btn('Explore stories',route()))+'</div>';
 a={...a,coverUrl:await api.coverUrl(a.cover_path)};if(gen===state.generation)metadataArticle=a;const own=state.user?.id===a.author_id;let liked=false,bookmarked=false,following=false,replies=[];
 if(state.connected){replies=await api.comments(id);if(state.user&&a.status==='published'){[liked,bookmarked,following]=await Promise.all([api.liked(id,state.user.id),api.bookmarked(id,state.user.id),own?false:api.isFollowing(a.author_id,state.user.id)])}}
 const taglinks=(a.tags||[]).map(t=>'<a class="tag" href="'+link('discover',{tag:t})+'">'+e(t)+'</a>').join(' ');
 return '<div class="page"><article class="article"><a class="muted text-link" href="#/">← All stories</a><div class="row" style="margin-top:22px">'+taglinks+(a.status==='draft'?'<span class="pill">Private draft</span>':'')+'</div><h1>'+e(a.title)+'</h1><p class="dek">'+e(a.subtitle)+'</p><div class="article-author">'+avatar(a.profiles)+'<div><strong>'+authorLink(a.profiles)+'</strong><br><small>'+e(date(a.published_at||a.updated_at))+' · '+readingTime(a.body)+' min read</small></div>'+(own?btn('Edit story',route('editor',{id}),'btn-outline'):'<button class="btn btn-outline follow" data-action="follow" data-id="'+e(a.author_id)+'" data-active="'+following+'">'+(following?'Following':'Follow')+'</button>')+'</div>'+cover(a,true)+'<div class="prose">'+markdown(a.body)+'</div>'+(a.status==='published'?'<div class="article-actions"><button class="btn btn-outline '+(liked?'active':'')+'" data-action="like" data-id="'+e(id)+'" data-active="'+liked+'">♡ '+count(a,'likes')+' '+(liked?'Liked':'Like')+'</button><button class="btn btn-outline '+(bookmarked?'active':'')+'" data-action="bookmark" data-id="'+e(id)+'" data-active="'+bookmarked+'">'+(bookmarked?'✓ Saved':'＋ Save')+'</button><button class="btn btn-outline" data-action="share">Share ↗</button><span class="muted" style="margin-left:auto">'+replies.length+' responses</span></div><section class="stack"><h2>Responses</h2>'+(state.user?'<form id="comment-form" class="stack" data-id="'+e(id)+'"><div class="field"><label for="response">Join the conversation</label><textarea id="response" name="body" maxlength="2000" required placeholder="Share your thoughts…"></textarea></div><div class="form-error" role="alert"></div><button class="btn btn-primary" style="justify-self:start">Post response</button></form>':'<p class="muted"><a class="text-link" href="#/signin">Sign in</a> to join the conversation.</p>')+(replies.length?replies.map(c=>'<div class="comment">'+avatar(c.profiles)+'<div><strong>'+authorLink(c.profiles)+'</strong> <small>'+e(date(c.created_at))+'</small><p>'+e(c.body)+'</p>'+((state.user?.id===c.author_id||own)?'<button class="text-link muted" data-action="delete-comment" data-id="'+e(c.id)+'">Delete</button>':'')+'</div></div>').join(''):'<p class="muted">No responses yet.</p>')+'</section>':'')+'</article></div>';
}
async function dashboard(){if(!state.user)return locked('My stories','Manage your drafts and published stories.');const rows=await api.myStories(state.user.id);const published=rows.filter(a=>a.status==='published');let likes=published.reduce((n,a)=>n+count(a,'likes'),0);
 return '<div class="page">'+intro('Your stories','Draft, revisit and share your work.',btn('＋ New story',route('editor')))+'<div class="metrics"><div class="metric"><small>Published</small><strong>'+published.length+'</strong></div><div class="metric"><small>Drafts</small><strong>'+(rows.length-published.length)+'</strong></div><div class="metric"><small>Story likes</small><strong>'+likes+'</strong></div></div><div class="dash-list">'+(rows.length?rows.map(a=>'<div class="dash-item"><div><span class="pill '+e(a.status)+'">'+e(a.status)+'</span><h3><a href="'+link('article',{id:a.id})+'">'+e(a.title)+'</a></h3><small>Updated '+e(date(a.updated_at))+' · '+readingTime(a.body)+' min read</small></div><div class="dash-item-actions">'+btn('Edit',route('editor',{id:a.id}),'btn-outline btn-small')+(a.status==='published'?'<button class="btn btn-outline btn-small" data-action="unpublish" data-id="'+e(a.id)+'">Unpublish</button>':'')+'<button class="btn btn-danger btn-small" data-action="delete-story" data-id="'+e(a.id)+'">Delete</button></div></div>').join(''):empty('Your first draft awaits','Start writing now.',btn('Create story',route('editor'))))+'</div></div>'}
async function bookmarks(){if(!state.user)return locked('Reading list','Keep the stories you want to return to.');const rows=await api.resolveCovers((await api.saved(state.user.id)).map(x=>x.articles).filter(x=>x?.status==='published'));return '<div class="page">'+intro('Your reading list','Stories you’ve saved for another moment.')+cards(rows)+'</div>'}
async function profilePage(params){const id=params.get('id')||state.user?.id;if(!id)return locked('Your profile','Create a profile to join the Draftly community.');const p=state.connected?await api.profile(id):previewAuthors.find(x=>x.id===id);if(!p)return '<div class="page">'+empty('Profile not found','This writer is no longer available.')+'</div>';let rows=state.connected?await api.resolveCovers(await api.stories({author:id,limit:60})):previewStories.filter(a=>a.author_id===id);const own=state.user?.id===id;let followers=0,following=0,followed=false;if(state.connected){[followers,following,followed]=await Promise.all([api.count('follows',{following_id:id}),api.count('follows',{follower_id:id}),state.user&&!own?api.isFollowing(id,state.user.id):false])}
 return '<div class="page"><section class="panel profile-top">'+avatar(p,'avatar-lg')+'<div style="flex:1"><h1>'+e(p.display_name)+'</h1><p class="muted">@'+e(p.username)+'</p><p>'+e(p.bio||'Writing my own story.')+'</p><div class="row"><span><strong>'+followers+'</strong> <small>'+quantity(followers,'follower').split(' ').slice(1).join(' ')+'</small></span><span><strong>'+following+'</strong> <small>following</small></span></div></div><div class="row">'+(own?btn('Edit profile',route('settings'),'btn-outline')+btn('My stories',route('dashboard')):'<button class="btn btn-primary" data-action="follow" data-id="'+e(id)+'" data-active="'+followed+'">'+(followed?'Following':'Follow')+'</button>')+'</div></section><h2 style="margin-bottom:18px">Published stories</h2>'+cards(rows)+'</div>'}
async function settings(){if(!state.user)return locked('Profile settings','Manage your personal details.');const p=await api.profile(state.user.id);if(!p)throw Error('Profile missing. Verify that you ran the complete schema.');return '<div class="page">'+intro('Profile settings','Make your profile your own.')+'<div class="panel profile-form stack"><form id="profile-form" class="stack"><div class="row">'+avatar(p,'avatar-lg')+'<div class="field"><label for="avatar-file">Profile photo</label><input id="avatar-file" name="avatar" type="file" accept="image/jpeg,image/png,image/webp,image/avif"><small>Maximum 2 MB.</small></div></div><div class="field"><label for="display-name">Display name</label><input id="display-name" name="display_name" required maxlength="80" value="'+e(p.display_name)+'"></div><div class="field"><label for="username">Username</label><input id="username" name="username" required maxlength="40" pattern="[a-z0-9_]{3,40}" autocomplete="username" value="'+e(p.username)+'"><small id="username-status" aria-live="polite">3–40 lowercase letters, numbers or underscores. Availability is checked as you type.</small></div><div class="field"><label for="bio">Bio</label><textarea id="bio" name="bio" maxlength="500">'+e(p.bio)+'</textarea></div><div class="form-error" role="alert"></div><button class="btn btn-primary" style="justify-self:start">Save profile</button></form><div class="settings-row"><strong>Account</strong><p class="muted">'+e(state.user.email||'Google account')+'</p><button class="btn btn-outline" data-action="signout">Sign out</button></div></div></div>'}
async function notificationPage(){if(!state.user)return locked('Notifications','Stay up to date with activity on your stories.');const rows=await api.notifications(state.user.id);return '<div class="page">'+intro('Notifications','Activity from your community.',rows.some(n=>!n.read_at)?'<button class="btn btn-outline" data-action="mark-read">Mark all as read</button>':'')+'<div class="dash-list">'+(rows.length?rows.map(n=>'<a class="notification '+(!n.read_at?'unread':'')+'" href="'+link(n.article_id?'article':'profile',{id:n.article_id||n.actor_id})+'" data-notification="'+e(n.id)+'">'+avatar(n.actor)+'<div><strong>'+e(n.actor?.display_name||'Someone')+'</strong> '+(n.kind==='follow'?'followed you':n.kind==='like'?'liked your story':'responded to your story')+'<br><small>'+e(date(n.created_at))+'</small></div>'+(!n.read_at?'<span class="n-dot" aria-label="Unread"></span>':'')+'</a>').join(''):empty('You are all caught up','New likes, comments and followers will appear here.'))+'</div></div>'}
async function editorPage(params){
 if(!state.user)return locked('Start writing','A quiet space for your next big idea.');
 const id=params.get('id');let a=id?await api.story(id):null;
 if(id&&(!a||a.author_id!==state.user.id))return '<div class="page">'+empty('You cannot edit this story','Only the owner can edit a story.')+'</div>';
 const editor={id:a?.id||null,ownerId:state.user.id,coverPath:a?.cover_path||null,coverUrl:await api.coverUrl(a?.cover_path),status:a?.status||'draft',revision:0};
 const recovered=loadEditorRecovery(editor,a);if(recovered){editor.coverPath=recovered.coverPath;editor.coverUrl=recovered.coverPath?await api.coverUrl(recovered.coverPath):'';editor.revision=Number(recovered.revision)||0}
 editor.autosaver=new DebouncedSaveQueue(snapshot=>persistEditorSnapshot(editor,snapshot),{delay:1500,onState:saveState=>updateEditorSaveState(editor,saveState)});
 state.editor=editor;state.dirty=Boolean(recovered);
 const title=recovered?.title??a?.title??'',subtitle=recovered?.subtitle??a?.subtitle??'',body=recovered?.body??a?.body??'',tags=recovered?.tags??a?.tags??[];
 const initial=recovered?'Recovered unsaved changes':id?'Saved':'Not saved';
 const html='<div class="page"><div class="editor"><div class="editor-bar"><div><a class="text-link muted" href="#/dashboard">← My stories</a><h2 style="font-size:27px;margin-top:8px">'+(id?'Edit your story':'A blank page')+'</h2></div><div class="row"><span id="save-status" class="muted">'+initial+'</span><button class="btn btn-outline" data-action="save-draft">'+(a?.status==='published'?'Save as draft':'Save draft')+'</button><button class="btn btn-primary" data-action="publish">'+(a?.status==='published'?'Update story':'Publish story')+'</button></div></div><form id="editor-form" class="editor-main"><div class="editor-canvas stack"><label class="sr-only" for="story-title">Story title</label><input id="story-title" class="title-input" name="title" maxlength="180" placeholder="Your story title…" value="'+e(title)+'"><div class="field"><label for="subtitle">Subtitle</label><input id="subtitle" name="subtitle" maxlength="300" value="'+e(subtitle)+'" placeholder="A short introduction (optional)"></div><div class="editor-toolbar" aria-label="Formatting toolbar"><button type="button" data-format="heading" title="Heading">H2</button><button type="button" data-format="bold" title="Bold">B</button><button type="button" data-format="italic" title="Italic"><i>I</i></button><button type="button" data-format="quote" title="Quote">❝</button><button type="button" data-format="list" title="Bullet list">• List</button><button type="button" data-format="code" title="Inline code">Code</button><button type="button" data-action="preview">Preview</button></div><div class="field"><label for="story-body">Story</label><textarea id="story-body" name="body" maxlength="200000" placeholder="Every great story begins with an idea…">'+e(body)+'</textarea><div id="body-preview" class="prose" hidden></div><small id="word-count">'+words(body)+' words · '+readingTime(body)+' min read</small></div><div class="form-error" role="alert"></div></div><aside class="panel stack" style="align-self:start"><h3>Story settings</h3><div class="field"><label for="tags">Topics</label><input id="tags" name="tags" maxlength="160" value="'+e(tags.join(', '))+'" placeholder="design, writing"><small>Up to five, separated by commas.</small></div><div class="field"><label for="cover">Cover image</label><div class="cover-input"><div id="cover-preview">'+(editor.coverUrl?'<img src="'+e(editor.coverUrl)+'" alt="Current cover">':'<small>Optional story cover</small>')+'</div><input id="cover" name="cover" type="file" accept="image/jpeg,image/png,image/webp,image/avif"><button class="btn btn-outline btn-small" type="button" data-action="remove-cover">Remove cover</button><small>JPEG, PNG, WebP or AVIF, up to 5 MB.</small></div></div><div class="notice" style="margin:0">Drafts auto-save privately. Published stories require an explicit update.</div></aside></form></div></div>';
 if(recovered&&canAutosave(editor.status))editor.autosaver.schedule(captureEditorSnapshot(editor,'draft',true));
 return html;
}
let lastHash=location.hash||'#/';
async function render(){
  const gen=++state.generation;renderHeader();const {page,params}=current();metadataArticle=null;
  main.innerHTML=wait();let html='';
  try{
    if(state.connectionError&&page!=='setup')html='<div class="page">'+fail(state.connectionError)+btn('Setup guide',route('setup'),'btn-outline')+'</div>';
    else switch(page){
      case '': case 'discover': case 'following': html=await feedPage(page,params,gen);break;
      case 'setup':html=setupPage();break;
      case 'signin':case 'signup':case 'forgot':case 'reset':html=authPage(page);break;
      case 'search':html=await searchPage(params);break;
      case 'article':html=await articlePage(params,gen);break;
      case 'dashboard':html=await dashboard();break;
      case 'bookmarks':html=await bookmarks();break;
      case 'profile':html=await profilePage(params);break;
      case 'settings':html=await settings();break;
      case 'notifications':html=await notificationPage();break;
      case 'editor':html=await editorPage(params);break;
      default:html='<div class="page">'+empty('Page not found','Return to your discovery feed.',btn('Home',route()))+'</div>';
    }
  }catch(err){html='<div class="page">'+fail(err.message||'Unable to load this page.')+'</div>'}
  if(gen!==state.generation)return;
  main.innerHTML=html;lastHash=location.hash||'#/';
  if(page==='article'&&metadataArticle)applyMetadata(articleMetadata(metadataArticle,location.href));
  else{const pageTitle=page?page.replace(/^./,s=>s.toUpperCase())+' · Draftly':'Draftly — Where ideas become stories.';clearArticleMetadata(document,{title:pageTitle,url:location.href})}
}
function authRedirect(recovery=false){const u=new URL(location.href);u.hash='';u.search='';if(recovery)u.searchParams.set('recovery','1');return u.href}
async function syncUser(session){
  const previous=state.user?.id;state.user=session?.user||null;
  if(previous!==state.user?.id){api.clearMediaCache();if(previous)clearAllEditorRecovery();state.editor?.autosaver?.cancel();state.profile=null;state.editor=null;state.dirty=false}
  if(state.user){try{state.profile=await api.profile(state.user.id)}catch{state.profile=null}}
}
async function init(){
 try{
  await api.connect();state.connected=Boolean(api.db);
  if(api.db){
    const {data,error}=await api.db.auth.getSession();if(error)throw Error(error.message);await syncUser(data.session);
    api.db.auth.onAuthStateChange((event,session)=>{setTimeout(async()=>{if(event==='TOKEN_REFRESHED'||event==='INITIAL_SESSION')return;const changed=state.user?.id!==session?.user?.id;if(changed){main.innerHTML=wait();++state.generation}await syncUser(session);if(event==='PASSWORD_RECOVERY')navigate('reset');else if(event==='SIGNED_OUT'){navigate('');}else if(event==='SIGNED_IN'&&['signin','signup','forgot'].includes(current().page))navigate('');else if(changed)render();else renderHeader()},0)});
    if(new URLSearchParams(location.search).has('recovery')&&state.user){history.replaceState(null,'',location.pathname+route('reset'))}
  }
 }catch(err){state.connectionError=err.message||'Unable to connect to Supabase.'}
 state.ready=true;await render()
}
window.addEventListener('hashchange',()=>{
 if(!state.ready)return;
 if(state.dirty&&!state.allowLeave&&current().page==='editor'&&location.hash===lastHash)return;
 if(state.dirty&&!state.allowLeave&&!confirm('Leave the editor? Unsaved changes will be lost.')){history.replaceState(null,'',lastHash);return}
 if(state.dirty&&state.editor){const snapshot=captureEditorSnapshot(state.editor,'draft',true);if(snapshot)storeEditorRecovery(state.editor,snapshot)}
 state.editor?.autosaver?.cancel();
 state.allowLeave=false;state.dirty=false;window.scrollTo({top:0,behavior:'instant'});render();
});
window.addEventListener('beforeunload',ev=>{if(state.dirty){const snapshot=captureEditorSnapshot(state.editor,'draft',true);if(snapshot)storeEditorRecovery(state.editor,snapshot);ev.preventDefault();ev.returnValue=''}});
window.addEventListener('online',()=>{const editor=state.editor;if(editor?.status==='draft'&&editor.autosaver?.latest)editor.autosaver.flush().catch(()=>{})});
function errorIn(form,message){form?.querySelector('.form-error')?.replaceChildren(document.createTextNode(message))}
async function busy(el,task){if(el?.disabled)return;if(el)el.disabled=true;try{await task()}catch(err){toast(err.message||'Something went wrong.')}finally{if(el)el.disabled=false}}
async function authSubmit(form){
  const mode=form.dataset.mode, data=new FormData(form), email=String(data.get('email')||'').trim(),password=String(data.get('password')||'');const button=form.querySelector('button[type=submit]');button.disabled=true;errorIn(form,'');
  try{
    if(!state.connected)throw Error('Connect Supabase first.');
    if(mode==='signup'){
      const name=String(data.get('name')||'').trim();if(!name)throw Error('Enter your display name.');
      const result=await api.result(api.db.auth.signUp({email,password,options:{data:{full_name:name},emailRedirectTo:authRedirect()}}));
      if(result.session){await syncUser(result.session);navigate('dashboard')}else form.querySelector('.form-success').textContent='Check your email to confirm your account. Return here to sign in.';
    }else if(mode==='signin'){
      const result=await api.result(api.db.auth.signInWithPassword({email,password}));await syncUser(result.session);navigate('dashboard');
    }else if(mode==='forgot'){
      await api.result(api.db.auth.resetPasswordForEmail(email,{redirectTo:authRedirect(true)}));form.querySelector('.form-success').textContent='If this email is registered, a recovery link will arrive shortly.';
    }else{
      await api.result(api.db.auth.updateUser({password}));toast('Password updated.');navigate('dashboard');
    }
  }catch(err){errorIn(form,err.message)}finally{button.disabled=false}
}
function captureEditorSnapshot(editor,status,automatic=false){
 const form=document.getElementById('editor-form');if(!form)return null;const fields=new FormData(form);
 return {title:String(fields.get('title')||'').trim(),subtitle:String(fields.get('subtitle')||'').trim(),body:String(fields.get('body')||''),tags:cleanTags(fields.get('tags')),file:fields.get('cover'),coverPath:editor.coverPath,status,automatic,revision:editor.revision};
}
function updateEditorSaveState(editor,saveState){
 if(state.editor!==editor)return;const statusEl=document.getElementById('save-status');if(!statusEl)return;
 if(saveState.status==='saving'){statusEl.textContent='Saving…';return}
 if(saveState.status==='failed'){statusEl.textContent=(globalThis.navigator?.onLine===false?'Offline':'Save failed')+' · kept on this device';return}
 if(saveState.status==='saved'){
  if(saveState.result?.revision===editor.revision){state.dirty=false;if(!saveState.result?.localOnly)clearEditorRecovery(editor);statusEl.textContent=saveState.result?.localOnly?'Saved on this device':'Saved'}
  else statusEl.textContent='Unsaved changes';
  return;
 }
 statusEl.textContent='Unsaved changes';
}
async function persistEditorSnapshot(editor,snapshot){
 if(!state.user||state.user.id!==editor.ownerId)throw Error('Your session changed. Sign in again before saving.');
 if(snapshot.automatic&&editor.status!=='draft')return {revision:snapshot.revision,localOnly:true};
 if(snapshot.automatic&&!snapshot.title&&!snapshot.body.trim()&&!snapshot.subtitle&&!snapshot.tags.length&&!snapshot.file?.size){storeEditorRecovery(editor,snapshot);return {revision:snapshot.revision,localOnly:true}}
 let uploaded=null;
 try{
  if(snapshot.file?.size){validateImage(snapshot.file,5242880);uploaded=await api.upload(snapshot.file,editor.ownerId,'draftly-covers')}
  const payload={title:snapshot.title||'Untitled story',subtitle:snapshot.subtitle,body:snapshot.body,tags:snapshot.tags,status:snapshot.status,cover_path:uploaded||snapshot.coverPath||null};
  const oldId=editor.id;let row;
  if(editor.id)row=await api.result(api.db.from('articles').update(payload).eq('id',editor.id).eq('author_id',editor.ownerId).select('id,status,cover_path').single());
  else row=await api.result(api.db.from('articles').insert({...payload,author_id:editor.ownerId}).select('id,status,cover_path').single());
  editor.id=row.id;editor.status=row.status;editor.coverPath=row.cover_path;
  if(!oldId&&row.id)moveEditorRecovery(editor,oldId,row.id);
  if(state.editor===editor&&current().page==='editor'&&!oldId){history.replaceState(null,'',route('editor',{id:row.id}));lastHash=location.hash}
  if(state.editor===editor&&snapshot.revision===editor.revision){
   const form=document.getElementById('editor-form');if(form){form.querySelector('[name=title]').value=payload.title;form.querySelector('[name=cover]').value=''}
   editor.coverUrl=await api.coverUrl(editor.coverPath);
   const preview=document.getElementById('cover-preview');if(preview)preview.innerHTML=editor.coverUrl?'<img src="'+e(editor.coverUrl)+'" alt="Current cover">':'<small>Optional story cover</small>';
   const saveButton=document.querySelector('[data-action=save-draft]'),publishButton=document.querySelector('[data-action=publish]');if(saveButton)saveButton.textContent=row.status==='published'?'Save as draft':'Save draft';if(publishButton)publishButton.textContent=row.status==='published'?'Update story':'Publish story';
  }
  return {revision:snapshot.revision,row,status:snapshot.status,automatic:snapshot.automatic};
 }catch(error){if(uploaded){try{await api.result(api.db.storage.from('draftly-covers').remove([uploaded]))}catch{}}throw error}
}
async function saveStory(status){
 if(!requireUser()||!state.editor)return;const form=document.getElementById('editor-form');if(!form)return;const editor=state.editor;
 errorIn(form,'');const fields=new FormData(form),title=String(fields.get('title')||'').trim(),body=String(fields.get('body')||'');
 if(status==='published'&&(!title||!body.trim())){errorIn(form,'Add a title and story body before publishing.');return}
 if(status==='draft'&&editor.status==='published'&&!confirm('Unpublish this story and save it as a private draft?'))return;
 if(editor.manualSave)return;
 const snapshot=captureEditorSnapshot(editor,status);editor.manualSave=true;
 const controls=[...document.querySelectorAll('[data-action="save-draft"],[data-action="publish"]')];controls.forEach(button=>button.disabled=true);
 try{
  const result=await editor.autosaver.saveNow(snapshot);
  if(state.editor!==editor)return;
  toast(status==='published'?'Story published.':'Draft saved.');
  if(status==='published'&&snapshot.revision===editor.revision&&result?.row){state.allowLeave=true;navigate('article',{id:result.row.id})}
 }catch(error){errorIn(form,error.message||'Could not save story.')}
 finally{editor.manualSave=false;controls.forEach(button=>button.disabled=false)}
}
function markEditorChanged(){
 const editor=state.editor;if(!editor)return;editor.revision++;state.dirty=true;
 const snapshot=captureEditorSnapshot(editor,'draft',true);if(!snapshot)return;storeEditorRecovery(editor,snapshot);
 const status=document.getElementById('save-status');if(canAutosave(editor.status))editor.autosaver.schedule(snapshot);else if(status)status.textContent='Unsaved changes · save or publish manually';
}
document.addEventListener('submit',async ev=>{
 const form=ev.target;if(!(form instanceof HTMLFormElement))return;ev.preventDefault();
 if(form.id==='header-search'||form.id==='main-search'){const q=normalizeSearchQuery(new FormData(form).get('query'));navigate('search',q?{q}:{});return}
 if(form.id==='auth-form'){await authSubmit(form);return}
 if(form.id==='editor-form'){await saveStory('draft');return}
 if(form.id==='comment-form'){
   if(!requireUser())return;const body=String(new FormData(form).get('body')||'').trim();if(!body){errorIn(form,'Write a response first.');return}
   const b=form.querySelector('button');await busy(b,async()=>{try{await api.result(api.db.from('comments').insert({article_id:form.dataset.id,author_id:state.user.id,body}));toast('Response posted.');await render()}catch(err){errorIn(form,err.message)}});return
 }
 if(form.id==='profile-form'){
   if(!requireUser())return;
   const b=form.querySelector('button');await busy(b,async()=>{let uploaded;try{const fields=new FormData(form),display_name=String(fields.get('display_name')||'').trim(),username=String(fields.get('username')||'').trim(),bio=String(fields.get('bio')||'');if(!display_name)throw Error('Enter your name.');if(!/^[a-z0-9_]{3,40}$/.test(username))throw Error('Use 3–40 lowercase letters, numbers or underscores.');if(['admin','api','auth','blog','dashboard','discover','login','logout','notifications','profile','settings','signin','signup','support','system','write'].includes(username))throw Error('That username is reserved.');const duplicate=await api.result(api.db.from('profiles').select('id').eq('username',username).neq('id',state.user.id).maybeSingle());if(duplicate)throw Error('That username is already taken.');const payload={display_name,username,bio};const file=fields.get('avatar');if(file?.size){uploaded=await api.upload(file,state.user.id,'draftly-avatars');payload.avatar_path=uploaded}
   state.profile=await api.result(api.db.from('profiles').update(payload).eq('id',state.user.id).select('*').single());toast('Profile updated.');navigate('profile',{id:state.user.id})}catch(err){if(uploaded)try{await api.result(api.db.storage.from('draftly-avatars').remove([uploaded]))}catch{}errorIn(form,err.message)}})
 }
});
document.addEventListener('input',ev=>{
 if(ev.target.closest('#editor-form')){markEditorChanged();const area=document.getElementById('story-body');document.getElementById('word-count').textContent=words(area.value)+' words · '+readingTime(area.value)+' min read'}
 if(ev.target.id==='username'){
  clearTimeout(usernameCheckTimer);const input=ev.target,status=document.getElementById('username-status'),value=input.value.trim(),token=++usernameCheckToken;
  if(!status)return;
  if(value===state.profile?.username){status.textContent='This is your current username.';return}
  if(!/^[a-z0-9_]{3,40}$/.test(value)){status.textContent='Use 3–40 lowercase letters, numbers or underscores.';return}
  if(reservedUsernames.has(value)){status.textContent='That username is reserved.';return}
  status.textContent='Checking availability…';usernameCheckTimer=setTimeout(async()=>{try{const row=await api.result(api.db.from('profiles').select('id').eq('username',value).neq('id',state.user.id).maybeSingle());if(token===usernameCheckToken)status.textContent=row?'That username is taken.':'Username is available.'}catch{if(token===usernameCheckToken)status.textContent='Could not check availability. Try again before saving.'}},300);
 }
});
const reservedUsernames=new Set(['admin','api','auth','blog','dashboard','discover','login','logout','notifications','profile','settings','signin','signup','support','system','write']);
let usernameCheckTimer,usernameCheckToken=0;
let objectUrl='';
let coverValidationToken=0;
document.addEventListener('change',async ev=>{
 if(ev.target.id==='cover'){const file=ev.target.files?.[0];if(!file)return;const token=++coverValidationToken;try{validateImage(file,5242880);await validateImageContent(file);if(token!==coverValidationToken)return;if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(file);const img=document.createElement('img');img.src=objectUrl;img.alt='Selected cover';document.getElementById('cover-preview').replaceChildren(img);markEditorChanged()}catch(err){if(token!==coverValidationToken)return;ev.target.value='';toast(err.message)}}
});
document.addEventListener('click',async ev=>{
 if(ev.target.closest('#skip-link')){ev.preventDefault();main.focus();main.scrollIntoView();return}
 const notification=ev.target.closest('[data-notification]');
 if(notification&&state.user){ev.preventDefault();const href=notification.getAttribute('href');try{await api.result(api.db.from('notifications').update({read_at:new Date().toISOString()}).eq('id',notification.dataset.notification).eq('recipient_id',state.user.id))}catch{}location.hash=href;return}
 const format=ev.target.closest('[data-format]');if(format){const area=document.getElementById('story-body');if(!area||area.hidden)return;const start=area.selectionStart,end=area.selectionEnd,text=area.value.slice(start,end)||'text';const patterns={heading:['\n## ','\n'],bold:['**','**'],italic:['*','*'],quote:['\n> ','\n'],list:['\n- ','\n'],code:['`','`']};const [before,after]=patterns[format.dataset.format];area.setRangeText(before+text+after,start,end,'end');area.focus();area.dispatchEvent(new Event('input',{bubbles:true}));return}
 const button=ev.target.closest('[data-action]');if(!button)return;const {action,id,active}=button.dataset;ev.preventDefault();
 if(action==='theme'){state.theme=state.theme==='dark'?'light':'dark';localStorage.setItem('draftly-theme',state.theme);document.documentElement.dataset.theme=state.theme;renderHeader();return}
 if(action==='reload'){render();return}
 if(action==='preview'){const area=document.getElementById('story-body'),prev=document.getElementById('body-preview');area.hidden=!area.hidden;prev.hidden=!area.hidden;prev.innerHTML=markdown(area.value);button.textContent=area.hidden?'Edit':'Preview';return}
 if(action==='remove-cover'){state.editor.coverPath=null;state.editor.coverUrl='';document.getElementById('cover').value='';document.getElementById('cover-preview').innerHTML='<small>Optional story cover</small>';markEditorChanged();return}
 if(action==='save-draft'||action==='publish'){await saveStory(action==='publish'?'published':'draft');return}
 if(action==='share'){try{await navigator.clipboard.writeText(location.href);toast('Story link copied.')}catch{prompt('Copy this story link:',location.href)}return}
 if(action==='more'){await busy(button,async()=>{const gen=feed.generation,extra=await api.resolveCovers(await api.stories({tag:feed.tag,following:feed.following,offset:feed.offset}));if(gen!==state.generation)return;feed.offset+=extra.length;const seen=new Set(feed.rows.map(x=>x.id));feed.rows.push(...extra.filter(x=>!seen.has(x.id)));feed.more=extra.length===12;document.getElementById('feed-cards').innerHTML=cards(feed.rows);if(!feed.more)document.getElementById('load-more').replaceChildren()});return}
 if(action==='google'){if(!state.connected)return;await busy(button,()=>api.result(api.db.auth.signInWithOAuth({provider:'google',options:{redirectTo:authRedirect()}})));return}
 if(!requireUser())return;
 await busy(button,async()=>{
   if(action==='like'||action==='bookmark'){await api.toggle(action==='like'?'likes':'bookmarks',{article_id:id,user_id:state.user.id},active==='true');toast(active==='true'?(action==='like'?'Like removed':'Removed from reading list'):(action==='like'?'Story liked':'Saved to reading list'));await render()}
   else if(action==='follow'){await api.toggle('follows',{following_id:id,follower_id:state.user.id},active==='true');toast(active==='true'?'Unfollowed':'Following writer');await render()}
   else if(action==='delete-comment'){if(confirm('Delete this response?')){await api.result(api.db.from('comments').delete().eq('id',id));await render()}}
   else if(action==='delete-story'){if(confirm('Permanently delete this story and its responses?')){await api.result(api.db.from('articles').delete().eq('id',id).eq('author_id',state.user.id));toast('Story deleted.');await render()}}
   else if(action==='unpublish'){if(confirm('Move this published story back to a private draft?')){await api.result(api.db.from('articles').update({status:'draft'}).eq('id',id).eq('author_id',state.user.id));toast('Story unpublished.');await render()}}
   else if(action==='mark-read'){await api.result(api.db.from('notifications').update({read_at:new Date().toISOString()}).eq('recipient_id',state.user.id).is('read_at',null));await render()}
   else if(action==='signout'){await api.result(api.db.auth.signOut());state.user=null;state.profile=null;state.editor=null;state.dirty=false;api.clearMediaCache();navigate('')}
 });
});
init();
