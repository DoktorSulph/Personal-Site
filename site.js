/* ===== Site pages: Blogs, Photos and the owner-only Admin console (GitHub Pages edition) =====
   Everyone can READ: posts and photo records are plain files in this repo
   (content/posts.json, content/photos.json, photos/*.jpg) served by GitHub Pages.
   Only someone holding a GitHub token with write access to THIS repo can CHANGE them:
   the admin console commits to the repo through GitHub's API, and GitHub itself refuses
   anyone else. The token lives in memory; if you choose a password it is also kept on THIS
   device only, encrypted with that password (PBKDF2 + AES-GCM). It is never in the code, and the
   page's Content-Security-Policy only lets it talk to api.github.com. Everything written by people is drawn as text, never as HTML. */
(()=>{
'use strict';
const CONFIG={owner:'',repo:''};            /* leave empty on *.github.io; fill in for a custom domain */
const MAX_TITLE=120,MAX_BODY=60000,MAX_FILE=25*1024*1024,TYPES=/^image\/(png|jpe?g|webp)$/,PHOTO_RE=/^photos\/[A-Za-z0-9_-]{1,60}\.jpg$/;
const $=(s,r=document)=>r.querySelector(s);
function el(tag,props,...kids){const n=document.createElement(tag);
 for(const k in props||{}){const v=props[k];if(v==null||v===false)continue;
  if(k==='class')n.className=v;else if(k==='text')n.textContent=v;else if(k.startsWith('on'))n[k]=v;else n.setAttribute(k,v===true?'':v)}
 for(const c of kids.flat())if(c!=null&&c!==false)n.append(c);
 return n}
const fmt=t=>{const d=new Date(+t);return t&&isFinite(d)?d.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}):''};
const clip=(s,n)=>String(s==null?'':s).slice(0,n);
const plain=s=>s.replace(/```[\s\S]*?```/g,' ').replace(/^#{1,3}\s+/gm,'').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/[*`>]/g,'').replace(/\s+/g,' ').trim();
const note=t=>el('p',{class:'empty',text:t});
const rid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const count=(n,w)=>n+' '+w+(n===1?'':'s');

/* ---------- tiny, safe markdown: builds DOM nodes, never HTML strings ---------- */
function inline(text,parent){
 const re=/\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`|\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)/g;
 let last=0,m;
 while((m=re.exec(text))){
  if(m.index>last)parent.append(text.slice(last,m.index));
  if(m[1]!=null)parent.append(el('strong',null,m[1]));
  else if(m[2]!=null)parent.append(el('em',null,m[2]));
  else if(m[3]!=null)parent.append(el('code',null,m[3]));
  else{let ok=false;try{ok=new URL(m[5]).protocol==='https:'}catch{}
   parent.append(ok?el('a',{href:m[5],target:'_blank',rel:'noopener noreferrer nofollow'},m[4]):m[0])}
  last=re.lastIndex}
 if(last<text.length)parent.append(text.slice(last))}
function md(src){
 const out=document.createDocumentFragment(),lines=String(src).replace(/\r\n?/g,'\n').split('\n'),para=[];
 const flush=()=>{if(para.length){const p=el('p');inline(para.join(' '),p);out.append(p);para.length=0}};
 const LI=/^(-|\d+\.)\s+/;
 let i=0;
 while(i<lines.length){
  const ln=lines[i];let m;
  if(/^```/.test(ln)){flush();const code=[];i++;while(i<lines.length&&!/^```/.test(lines[i]))code.push(lines[i++]);i++;out.append(el('pre',null,el('code',null,code.join('\n'))));continue}
  if(!ln.trim()){flush();i++;continue}
  if((m=/^(#{1,3})\s+(.*)$/.exec(ln))){flush();const h=el('h'+(m[1].length+1));inline(m[2],h);out.append(h);i++;continue}
  if(/^---+\s*$/.test(ln)){flush();out.append(el('hr'));i++;continue}
  if(/^>\s?/.test(ln)){flush();const q=[];while(i<lines.length&&/^>\s?/.test(lines[i]))q.push(lines[i++].replace(/^>\s?/,''));const b=el('blockquote');inline(q.join(' '),b);out.append(b);continue}
  if(LI.test(ln)){flush();const l=el(/^\d/.test(ln)?'ol':'ul');while(i<lines.length&&LI.test(lines[i])){const li=el('li');inline(lines[i].replace(LI,''),li);l.append(li);i++}out.append(l);continue}
  para.push(ln.trim());i++}
 flush();return out}

/* ---------- state ---------- */
const mapPost=d=>({id:clip(d.id,40),title:clip(d.title,MAX_TITLE)||'Untitled',body:clip(d.body,MAX_BODY),createdAt:+d.createdAt||0,updatedAt:+d.updatedAt||0});
const mapPhoto=d=>({id:clip(d.id,40),file:PHOTO_RE.test(d.file)?d.file:'',title:clip(d.title,120),caption:clip(d.caption,300),w:+d.w||0,h:+d.h||0,createdAt:+d.createdAt||0});
const newest=(a,b)=>b.createdAt-a.createdAt;
const S={mode:'init',owner:false,posts:[],photos:[],loaded:{posts:false,photos:false},local:{}};
const imgSrc=p=>S.local[p.file]||p.file;      /* a fresh upload shows from memory until Pages has deployed it */
let cur={page:'',arg:''},lastKey='';

/* ---------- GitHub access (only used by the admin console) ---------- */
const GH={token:'',owner:'',repo:'',branch:'',login:''};
const b64=s=>{const u=new TextEncoder().encode(s);let o='';for(let i=0;i<u.length;i+=0x8000)o+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(o)};
const unb64=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));
async function api(method,path,body){
 let r;
 try{r=await fetch('https://api.github.com/repos/'+GH.owner+'/'+GH.repo+path,{method,cache:'no-store',
  headers:{Accept:'application/vnd.github+json','Authorization':'Bearer '+GH.token,'X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},
  body:body?JSON.stringify(body):undefined})}
 catch{const e=new Error('Could not reach GitHub.');e.status=0;throw e}
 if(!r.ok){let m='';try{m=(await r.json()).message||''}catch{}const e=new Error(m||('GitHub answered '+r.status));e.status=r.status;throw e}
 return r.status===204?null:r.json()}
const enc=p=>p.split('/').map(encodeURIComponent).join('/');
async function getFile(path){try{return await api('GET','/contents/'+enc(path)+'?ref='+encodeURIComponent(GH.branch))}catch(e){if(e.status===404)return null;throw e}}
const putFile=(path,content,message,sha)=>api('PUT','/contents/'+enc(path),{message,content,branch:GH.branch,...(sha?{sha}:{})});
const delFile=(path,sha,message)=>api('DELETE','/contents/'+enc(path),{message,sha,branch:GH.branch});
/* read the latest copy straight from the repo, change it, write it back (retries if someone else committed in between) */
async function mutate(path,key,fn,message){
 for(let n=0;n<3;n++){
  const f=await getFile(path);
  let data={[key]:[]};
  if(f){if(!f.content&&f.size)throw new Error(path+' is too large to edit here.');data=JSON.parse(unb64(f.content)||'{}')}
  if(!Array.isArray(data[key]))data[key]=[];
  fn(data[key]);
  try{await putFile(path,b64(JSON.stringify(data,null,1)+'\n'),message,f&&f.sha);return data[key]}
  catch(e){if(e.status===409||e.status===422)continue;throw e}}
 throw new Error('Could not save after 3 tries. Reload and try again.')}
function repoGuess(){
 if(CONFIG.owner&&CONFIG.repo)return CONFIG.owner+'/'+CONFIG.repo;
 try{const s=sessionStorage.getItem('ds-repo')||localStorage.getItem('ds-repo');if(s)return s}catch{}
 const h=location.hostname;
 if(h.endsWith('.github.io')){const p=location.pathname.split('/').filter(Boolean)[0];return h.split('.')[0]+'/'+(p&&!/\.html?$/.test(p)?p:h)}
 return ''}
async function unlock(repoStr,token){
 const m=/^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})$/.exec(repoStr.trim());
 if(!m)throw new Error('Enter the repository as owner/name.');
 if(!token.trim())throw new Error('Paste your GitHub token.');
 Object.assign(GH,{owner:m[1],repo:m[2],token:token.trim()});
 try{
  const r=await api('GET','');
  if(!r.permissions||!r.permissions.push)throw Object.assign(new Error('This token can read the repo but not write to it.'),{status:403});
  GH.branch=r.default_branch||'main';
  try{localStorage.setItem('ds-repo',m[1]+'/'+m[2])}catch{}
  S.owner=true;GH.size=r.size||0}
 catch(e){GH.token='';S.owner=false;throw e}}
function lockUp(){GH.token='';S.owner=false;clearTimeout(idleT);adminLink.hidden=true}
/* auto-lock after 15 minutes without a click or keypress */
let idleT=0;const IDLE_MS=15*60*1000;
function armIdle(){clearTimeout(idleT);if(!S.owner)return;idleT=setTimeout(()=>{lockUp();if(!view.hidden&&cur.page==='admin')paint()},IDLE_MS)}
for(const ev of['pointerdown','keydown'])addEventListener(ev,()=>{if(S.owner)armIdle()},true);

/* ---------- device vault: the token, encrypted with your password, kept on this device only ---------- */
const bytes=u=>btoa(String.fromCharCode.apply(null,u)),unbytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function vaultKey(pw,salt,use){
 const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,use)}
async function sealVault(pw,obj){
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await vaultKey(pw,salt,['encrypt']),new TextEncoder().encode(JSON.stringify(obj))));
 return{v:1,salt:bytes(salt),iv:bytes(iv),ct:bytes(ct)}}
async function openVault(pw,v){
 const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:unbytes(v.iv)},await vaultKey(pw,unbytes(v.salt),['decrypt']),unbytes(v.ct));
 return JSON.parse(new TextDecoder().decode(pt))}
const getVault=()=>{try{const v=JSON.parse(localStorage.getItem('ds-vault')||'null');return v&&v.v===1&&v.salt&&v.iv&&v.ct?v:null}catch{return null}};

/* ---------- the overlay shell, built once ---------- */
const view=el('div',{id:'view',role:'dialog','aria-modal':'true','aria-label':'Site pages',hidden:true});
const bar=el('div',{class:'bar'},el('span',{id:'vpath',text:'~/'}),el('i',{'aria-hidden':'true'}),el('i',{'aria-hidden':'true'}),el('i',{'aria-hidden':'true'}),
 el('button',{class:'vclose',type:'button',text:'close ✕','aria-label':'Close and go back to the home page',onclick:()=>{location.hash='#home'}}));
const nav=el('nav',{class:'vnav','aria-label':'Site'},[['home','Home','#home'],['blogs','Blogs','#blogs'],['photos','Photos','#photos'],['admin','Admin','#admin']].map(([k,t,h])=>el('a',{href:h,'data-k':k,text:t})));
const adminLink=$('[data-k=admin]',nav);adminLink.hidden=true;   /* not advertised: you reach it at /#admin */
const body=el('div',{class:'vbody',tabindex:'-1'});
view.append(el('div',{class:'vwin'},bar,nav,body));
document.body.append(view);
const covered=['#home','#more'].map(s=>$(s)).filter(Boolean);
function setOpen(on){
 if(view.hidden!==on)return;
 view.hidden=!on;document.body.classList.toggle('view-open',on);
 for(const n of covered)n.inert=on;
 if(!on){closeLB();lastKey=''}}

/* ---------- lightbox ---------- */
const lb=el('div',{id:'lb',role:'dialog','aria-modal':'true','aria-label':'Photo viewer',hidden:true});
const lbImg=el('img',{alt:''}),lbCap=el('figcaption');
const lbPrev=el('button',{class:'lbb',type:'button','aria-label':'Previous photo',text:'←',onclick:()=>step(-1)});
const lbNext=el('button',{class:'lbb',type:'button','aria-label':'Next photo',text:'→',onclick:()=>step(1)});
const lbX=el('button',{class:'lbb lb-x',type:'button',text:'close ✕',onclick:()=>{location.hash='#photos'}});
lb.append(lbX,lbPrev,el('figure',null,lbImg,lbCap),lbNext);document.body.append(lb);
function openLB(id){
 const i=S.photos.findIndex(p=>p.id===id);if(i<0){closeLB();return}
 const p=S.photos[i],was=lb.hidden;
 lb.hidden=false;lb.dataset.i=i;lbImg.src=imgSrc(p);lbImg.alt=p.title||p.caption||'Photo';
 lbCap.textContent=[p.title,p.caption].filter(Boolean).join(' — ');
 lbPrev.style.visibility=lbNext.style.visibility=S.photos.length>1?'visible':'hidden';
 if(was)lbX.focus()}
function closeLB(){if(!lb.hidden){lb.hidden=true;lbImg.removeAttribute('src')}}
function step(d){const n=S.photos.length;if(!n)return;location.replace('#photos/'+encodeURIComponent(S.photos[((+lb.dataset.i||0)+d+n)%n].id))}
addEventListener('keydown',e=>{
 if(view.hidden)return;
 if(!lb.hidden){if(e.key==='Escape'){e.preventDefault();location.hash='#photos'}else if(e.key==='ArrowLeft')step(-1);else if(e.key==='ArrowRight')step(1);return}
 const t=e.target;if(e.key==='Escape'&&!(t&&/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))location.hash='#home'});

/* ---------- pages ---------- */
const head=(kick,title,sub)=>el('header',{class:'vhead'},el('p',{class:'kick',text:kick}),el('h1',{text:title}),sub?el('p',{class:'sub',text:sub}):null);
function stateNote(key){
 if(S.mode==='error')return note('Could not load this section. Check your connection and reload.');
 if(S.mode==='init'||!S.loaded[key])return note('Loading…');
 return null}
function paintBlogs(arg){
 const n=stateNote('posts');
 const back=el('a',{class:'back',href:'#blogs',text:'← all posts'});
 if(arg){
  const p=S.posts.find(x=>x.id===arg);
  if(!p){body.replaceChildren(back,n||note('That post does not exist (anymore).'));return}
  body.replaceChildren(back,head('post',p.title,fmt(p.createdAt)+(p.updatedAt>p.createdAt+60000?' · edited '+fmt(p.updatedAt):'')),el('div',{class:'prose'},md(p.body)));return}
 const kids=[head('blogs','Blogs',n?'':count(S.posts.length,'post'))];
 if(n)kids.push(n);
 else if(!S.posts.length)kids.push(note('Nothing here yet.'));
 else kids.push(el('div',{class:'plist'},S.posts.map(p=>el('a',{class:'pcard',href:'#blogs/'+encodeURIComponent(p.id)},
  el('time',{text:fmt(p.createdAt)}),el('h2',{text:p.title}),el('p',{text:plain(p.body).slice(0,200)})))));
 body.replaceChildren(...kids)}
function paintPhotos(arg){
 const n=stateNote('photos');
 const kids=[head('photography','Photos',n?'':count(S.photos.length,'photo'))];
 if(n)kids.push(n);
 else if(!S.photos.length)kids.push(note('Nothing here yet.'));
 else kids.push(el('div',{class:'pgrid'},S.photos.map(p=>el('button',{class:'ph',type:'button','aria-label':'Open '+(p.title||'photo'),onclick:()=>{location.hash='#photos/'+encodeURIComponent(p.id)}},
  el('img',{src:imgSrc(p)||null,alt:p.title||p.caption||'Photo',loading:'lazy',width:p.w||null,height:p.h||null}),
  p.title||p.caption?el('span',{text:p.title||p.caption}):null))));
 body.replaceChildren(...kids);
 if(arg&&!n)openLB(arg);else closeLB()}

/* ---------- admin console ---------- */
const A={};
let editing=null;
function why(e){
 const s=e&&e.status;
 if(s===0)return 'Could not reach GitHub. Check your connection.';
 if(s===401)return 'GitHub rejected the token (wrong, expired or revoked).';
 if(s===403)return 'GitHub refused this: the token needs "Contents: Read and write" on this repository, or you hit a rate limit.';
 if(s===404)return 'Repository not found, or the token cannot see it.';
 return(e&&e.message)||'Something went wrong.'}
const mb=b=>(b/1048576).toFixed(b<10485760?1:0)+' MB';
async function toJpeg(file){
 const bmp=await createImageBitmap(file);                       /* re-encoding also strips EXIF (GPS, camera) */
 const sc=Math.min(1,2400/Math.max(bmp.width,bmp.height)),w=Math.max(1,Math.round(bmp.width*sc)),h=Math.max(1,Math.round(bmp.height*sc));
 const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(bmp,0,0,w,h);
 const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.9));
 if(!blob)throw new Error('Could not process that image.');
 return{blob,w,h}}
async function toB64(blob){const u=new Uint8Array(await blob.arrayBuffer());let o='';for(let i=0;i<u.length;i+=0x8000)o+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(o)}
const nice=n=>n.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').trim().slice(0,80);

function buildLogin(){
 const vault=getVault();
 const status=el('p',{class:'astat',role:'status','aria-live':'polite'});
 const say=(m,k)=>{status.textContent=m;status.className='astat'+(k?' '+k:'')};
 const done=()=>{adminLink.hidden=false;if(A.root&&A.repo!==GH.owner+'/'+GH.repo)A.root=null;armIdle();paint()};
 const go=el('button',{class:'abtn go',type:'button',text:'unlock'});
 if(vault){
  let fails=0;
  const pw=el('input',{type:'password',autocomplete:'current-password',placeholder:'Admin password','aria-label':'Admin password'});
  const run=async()=>{
   if(!pw.value)return;go.disabled=true;say('Unlocking\u2026');
   let d;try{d=await openVault(pw.value,vault)}
   catch{fails++;const wait=Math.min(30,2**fails);say('Wrong password. Wait '+wait+'s before trying again.','err');setTimeout(()=>{go.disabled=false},wait*1000);return}
   try{await unlock(d.repo,d.token);fails=0;pw.value='';done()}catch(e){say(why(e),'err');go.disabled=false}};
  go.onclick=run;pw.onkeydown=e=>{if(e.key==='Enter')run()};
  const forget=el('button',{class:'abtn danger',type:'button',text:'forget this device',onclick:()=>{try{localStorage.removeItem('ds-vault')}catch{}A.login=null;paint()}});
  return el('div',{class:'adm'},el('section',{class:'apanel'},el('h2',{text:'> unlock admin'}),
   el('p',{class:'dim',text:'Enter your admin password. It unlocks the GitHub token stored (encrypted) on this device. Wrong guesses are slowed down, and the session locks itself after 15 idle minutes.'}),
   pw,el('div',{class:'arow2'},go,forget),status))}
 const repo=el('input',{type:'text',autocomplete:'off',spellcheck:'false',placeholder:'owner/repository','aria-label':'Repository'});repo.value=repoGuess();
 const tok=el('input',{type:'password',autocomplete:'off',spellcheck:'false',placeholder:'GitHub token','aria-label':'GitHub token'});
 const npw=el('input',{type:'password',autocomplete:'new-password',placeholder:'Choose an admin password (optional, 10+ characters)','aria-label':'New admin password'});
 const run=async()=>{
  const p=npw.value;
  if(p&&p.length<10){say('Use at least 10 characters for the password, or leave it empty.','err');return}
  go.disabled=true;say('Checking with GitHub\u2026');
  try{await unlock(repo.value,tok.value);
   if(p){try{localStorage.setItem('ds-vault',JSON.stringify(await sealVault(p,{token:GH.token,repo:GH.owner+'/'+GH.repo})))}catch{}}
   tok.value='';npw.value='';A.login=null;done()}
  catch(e){say(why(e),'err')}finally{go.disabled=false}};
 go.onclick=run;tok.onkeydown=npw.onkeydown=e=>{if(e.key==='Enter')run()};
 return el('div',{class:'adm'},el('section',{class:'apanel'},el('h2',{text:'> unlock admin'}),
  el('p',{class:'dim',text:'Nothing here can be changed without a GitHub token that has write access to this repository. Create a fine-grained token limited to this one repo with "Contents: Read and write" and paste it below. Add a password and the token is kept encrypted on this device, so next time you only type the password.'}),
  repo,tok,npw,el('div',{class:'arow2'},go),status))}

function buildAdmin(){
 const status=el('p',{class:'astat',role:'status','aria-live':'polite'});
 const say=(msg,kind)=>{status.textContent=msg;status.className='astat'+(kind?' '+kind:'')};
 function confirmBtn(label,fn){
  const b=el('button',{class:'abtn danger',type:'button',text:label});let t=0;
  b.onclick=async()=>{
   if(!b.dataset.arm){b.dataset.arm='1';b.textContent='sure?';t=setTimeout(()=>{delete b.dataset.arm;b.textContent=label},3500);return}
   clearTimeout(t);b.disabled=true;
   try{await fn()}catch(e){say(why(e),'err');b.disabled=false;delete b.dataset.arm;b.textContent=label}};
  return b}
 const setPosts=a=>{S.posts=a.map(mapPost).sort(newest);S.loaded.posts=true;A.sync();changed()};
 const setPhotos=a=>{S.photos=a.map(mapPhoto).filter(p=>p.file).sort(newest);S.loaded.photos=true;A.sync();changed()};

 /* post editor */
 const eHead=el('h2',{text:'> new post'});
 const eTitle=el('input',{type:'text',maxlength:MAX_TITLE,placeholder:'Post title',autocomplete:'off','aria-label':'Post title'});
 const eBody=el('textarea',{maxlength:MAX_BODY,'aria-label':'Post body',placeholder:'Write here.\n# heading   **bold**   *italic*   `code`   [text](https://link)\n- list   > quote   ``` code block ```'});
 const ePrev=el('div',{class:'prose apreview',hidden:true});
 const eCount=el('span',{class:'dim'});
 const bSave=el('button',{class:'abtn go',type:'button',text:'publish'});
 const bPrev=el('button',{class:'abtn',type:'button',text:'preview'});
 const bClear=el('button',{class:'abtn',type:'button',text:'clear'});
 const upd=()=>{eCount.textContent=eBody.value.length+' / '+MAX_BODY};
 const lock=on=>{bSave.disabled=bClear.disabled=on};
 function reset(){editing=null;eTitle.value='';eBody.value='';upd();eHead.textContent='> new post';bSave.textContent='publish';bClear.textContent='clear';ePrev.hidden=true;eBody.hidden=false;bPrev.textContent='preview'}
 eBody.oninput=upd;upd();
 bClear.onclick=()=>{reset();say('')};
 bPrev.onclick=()=>{const on=ePrev.hidden;ePrev.hidden=!on;eBody.hidden=on;bPrev.textContent=on?'edit':'preview';if(on)ePrev.replaceChildren(md(eBody.value.trim()?eBody.value:'*nothing to preview yet*'))};
 bSave.onclick=async()=>{
  const title=eTitle.value.trim(),text=eBody.value.replace(/\s+$/,'');
  if(!title){say('Give the post a title.','err');return}
  if(!text.trim()){say('The post is empty.','err');return}
  lock(true);say('Saving to GitHub…');
  try{const now=Date.now(),was=editing;
   const list=await mutate('content/posts.json','posts',a=>{
    if(was){const p=a.find(x=>x.id===was);if(!p)throw new Error('That post no longer exists.');Object.assign(p,{title,body:text,updatedAt:now})}
    else a.push({id:rid(),title,body:text,createdAt:now,updatedAt:now})},(was?'Edit post: ':'New post: ')+title.slice(0,60));
   setPosts(list);reset();say((was?'Saved.':'Published.')+' It goes live on the site in about a minute.','ok')}
  catch(e){say(why(e),'err')}finally{lock(false)}};
 A.edit=p=>{editing=p.id;eTitle.value=p.title;eBody.value=p.body;upd();eHead.textContent='> editing post';bSave.textContent='save changes';bClear.textContent='cancel';
  ePrev.hidden=true;eBody.hidden=false;bPrev.textContent='preview';eTitle.scrollIntoView({block:'center'});eTitle.focus()};

 /* photo uploader */
 const fileIn=el('input',{type:'file',accept:'image/png,image/jpeg,image/webp',multiple:true,class:'sr','aria-label':'Choose photos to upload'});
 const drop=el('label',{class:'drop'},el('strong',{text:'+ add photos'}),el('br'),el('span',{class:'dim',text:'drop files here or click · png, jpg, webp · resized to 2400 px and stripped of location data'}),fileIn);
 const meter=el('p',{class:'dim'});
 const usage=()=>{meter.textContent=GH.size?'repository size: '+mb(GH.size*1024)+' (GitHub Pages sites should stay under 1 GB)':''};
 let busy=false;
 async function upload(files){
  if(busy||!files.length)return;
  busy=true;let ok=0;const bad=[];
  for(let i=0;i<files.length;i++){
   const f=files[i],tag='['+(i+1)+'/'+files.length+'] '+f.name;let path='';
   if(!TYPES.test(f.type)){bad.push(tag+': not a supported image type.');continue}
   if(f.size>MAX_FILE){bad.push(tag+': larger than 25 MB.');continue}
   try{say('Uploading '+tag+' …');
    const j=await toJpeg(f),id=rid();path='photos/'+id+'.jpg';
    await putFile(path,await toB64(j.blob),'Add photo: '+nice(f.name));
    try{const list=await mutate('content/photos.json','photos',a=>{a.push({id,file:path,title:nice(f.name),caption:'',w:j.w,h:j.h,createdAt:Date.now()})},'Index photo: '+nice(f.name));
     S.local[path]=URL.createObjectURL(j.blob);setPhotos(list);ok++}
    catch(e){try{const g=await getFile(path);if(g)await delFile(path,g.sha,'Undo failed upload')}catch{}throw e}}
   catch(e){say(tag+': '+why(e),'err');busy=false;return}}
  busy=false;say((ok?count(ok,'photo')+' uploaded. Live in about a minute.':'')+(bad.length?(ok?' ':'')+bad.join(' '):''),ok&&!bad.length?'ok':'err');usage()}
 fileIn.onchange=()=>{const fs=[...fileIn.files];fileIn.value='';upload(fs)};
 drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')};
 drop.ondragleave=()=>drop.classList.remove('over');
 drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');upload([...e.dataTransfer.files])};

 /* lists */
 const postsH=el('h2'),photosH=el('h2'),postList=el('div'),photoEmpty=el('p',{class:'dim'}),photoList=el('div',{class:'agrid'});
 function postRow(p){
  return el('div',{class:'arow'},el('span',{class:'t',text:p.title}),el('time',{class:'dim',text:fmt(p.createdAt)}),
   el('a',{class:'abtn',href:'#blogs/'+encodeURIComponent(p.id),text:'view'}),
   el('button',{class:'abtn',type:'button',text:'edit',onclick:()=>A.edit(p)}),
   confirmBtn('delete',async()=>{say('Deleting…');setPosts(await mutate('content/posts.json','posts',a=>{const i=a.findIndex(x=>x.id===p.id);if(i>=0)a.splice(i,1)},'Delete post: '+p.title.slice(0,60)));if(editing===p.id)reset();say('Deleted “'+p.title+'”.','ok')}))}
 function photoCard(p0){
  let p=p0;
  const t=el('input',{type:'text',maxlength:80,placeholder:'title','aria-label':'Photo title'}),c=el('input',{type:'text',maxlength:300,placeholder:'caption','aria-label':'Photo caption'});
  t.value=p.title;c.value=p.caption;
  const save=async()=>{const title=t.value.trim(),caption=c.value.trim();if(title===p.title&&caption===p.caption)return;
   try{say('Saving…');setPhotos(await mutate('content/photos.json','photos',a=>{const x=a.find(y=>y.id===p.id);if(x)Object.assign(x,{title,caption})},'Edit photo: '+(title||p.id)));say('Saved.','ok')}catch(e){say(why(e),'err')}};
  t.onchange=save;c.onchange=save;
  const del=confirmBtn('delete',async()=>{say('Deleting…');
   setPhotos(await mutate('content/photos.json','photos',a=>{const i=a.findIndex(y=>y.id===p.id);if(i>=0)a.splice(i,1)},'Remove photo: '+(p.title||p.id)));
   try{const g=await getFile(p.file);if(g)await delFile(p.file,g.sha,'Delete photo file')}catch{}
   say('Photo deleted.','ok')});
  const card=el('div',{class:'acard'},el('img',{src:imgSrc(p)||null,alt:'',loading:'lazy'}),t,c,del);
  card._set=n=>{p=n;if(document.activeElement!==t)t.value=n.title;if(document.activeElement!==c)c.value=n.caption};
  return card}
 const cards=new Map();
 A.sync=()=>{
  postsH.textContent='> posts ('+S.posts.length+')';
  postList.replaceChildren(...(S.posts.length?S.posts.map(postRow):[el('p',{class:'dim',text:S.loaded.posts?'no posts yet':'loading…'})]));
  photosH.textContent='> photos ('+S.photos.length+')';
  photoEmpty.textContent=S.photos.length?'':(S.loaded.photos?'no photos yet':'loading…');photoEmpty.hidden=!!S.photos.length;
  const seen=new Set();let prev=null;
  for(const p of S.photos){seen.add(p.id);let c=cards.get(p.id);
   if(c)c._set(p);else{c=photoCard(p);cards.set(p.id,c)}
   const want=prev?prev.nextSibling:photoList.firstChild;if(c!==want)photoList.insertBefore(c,want);prev=c}
  for(const[id,c]of cards)if(!seen.has(id)){c.remove();cards.delete(id)}};
 usage();

 A.repo=GH.owner+'/'+GH.repo;
 A.root=el('div',{class:'adm'},
  el('div',{class:'abar'},el('span',{class:'lock',text:'[unlocked] writing to '+GH.owner+'/'+GH.repo+' ('+GH.branch+')'}),status,
   el('button',{class:'abtn',type:'button',text:'lock',onclick:()=>{lockUp();A.root=null;A.login=null;location.hash='#blogs'}})),
  el('div',{class:'two'},
   el('section',{class:'apanel'},eHead,eTitle,eBody,ePrev,el('div',{class:'arow2'},bSave,bPrev,bClear,eCount)),
   el('section',{class:'apanel'},el('h2',{text:'> upload photos'}),drop,meter,el('p',{class:'dim',text:'Titles and captions can be edited below once uploaded. Every change is a commit in your repo, so you can always undo it in GitHub.'}))),
  el('section',{class:'apanel'},postsH,postList),
  el('section',{class:'apanel'},photosH,photoEmpty,photoList))}
function paintAdmin(){
 if(!S.owner){if(!A.login)A.login=buildLogin();if(body.lastChild!==A.login)body.replaceChildren(head('admin','Admin','Restricted. A GitHub token with write access to this repo is required.'),A.login);return}
 if(!A.root)buildAdmin();
 if(body.lastChild!==A.root)body.replaceChildren(head('admin','Admin','Only you can use this page.'),A.root);
 A.sync()}

/* ---------- routing ---------- */
function paint(){
 if(cur.page==='blogs')paintBlogs(cur.arg);else if(cur.page==='photos')paintPhotos(cur.arg);else paintAdmin();
 const key=cur.page+'/'+cur.arg;
 if(key!==lastKey&&!view.hidden){const samePage=lastKey.split('/')[0]===cur.page&&cur.page==='photos';lastKey=key;if(!samePage){view.scrollTop=0;body.focus({preventScroll:true})}}}
function route(){
 let h='';try{h=decodeURIComponent(location.hash.slice(1))}catch{}
 const [page,arg='']=h.split('/');
 if(page!=='blogs'&&page!=='photos'&&page!=='admin'){setOpen(false);return}
 cur={page,arg};setOpen(true);
 for(const a of nav.querySelectorAll('a')){if(a.dataset.k===page)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')}
 $('#vpath').textContent='~/'+page+(arg?'/'+arg.slice(0,10):'');
 paint()}
const changed=()=>{if(!view.hidden)paint()};
addEventListener('hashchange',route);

/* ---------- reading (public, plain static files) ---------- */
async function load(name,key,map){
 const r=await fetch('content/'+name+'.json',{cache:'no-cache'});
 if(r.status===404){S[name]=[];S.loaded[name]=true;return}
 if(!r.ok)throw new Error('HTTP '+r.status);
 const d=await r.json(),a=d&&Array.isArray(d[key])?d[key]:[];
 S[name]=a.filter(x=>x&&typeof x==='object').map(map).filter(x=>x.id&&(name==='posts'||x.file)).sort(newest);S.loaded[name]=true}
async function connect(){
 try{await Promise.all([load('posts','posts',mapPost),load('photos','photos',mapPhoto)]);S.mode='ok'}
 catch{S.mode='error'}
 changed()}
route();
connect();
})();
