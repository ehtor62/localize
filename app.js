const $=s=>document.querySelector(s);
// Per travel mode: R = radius (can be changed in Settings), D = shortest distance between list downloads, all in metres
const PR={walk:{R:200,D:250},bike:{R:500,D:600},car:{R:1500,D:2000}},RMIN=50,RMAX=5000;
// Radii changed in Settings are remembered per mode; a mode left at its default isn't stored
const RDEF=Object.fromEntries(Object.entries(PR).map(([k,c])=>[k,c.R])),clampR=v=>Math.min(RMAX,Math.max(RMIN,Math.round(v)));
try{const s=JSON.parse(localStorage.getItem('nearby.radius'))||{};for(const k in PR)if(s[k]>0)PR[k].R=clampR(s[k])}catch(e){}
const saveR=()=>{try{localStorage.setItem('nearby.radius',JSON.stringify(Object.fromEntries(Object.entries(PR).filter(([k,c])=>c.R!==RDEF[k]).map(([k,c])=>[k,c.R]))))}catch(e){}};
const S={mode:'idle',src:null,pos:null,hist:[],head:null,v:null,now:null,cmp:null,cmpT:0,H:{h:0,src:'none'},hsrc:'none',prof:'walk',lock:false,fx:null,shown:new Set(),nF:0,det:new Map(),dbusy:new Set(),dfail:new Map(),busy:false,err:null,gerr:null,gen:0,cand:null,wid:null,open:null,sel:null,pop:null,popKey:'',dots:[],hu:true,lblA:null,
  view:(()=>{try{return localStorage.getItem('nearby.view')==='lane'?'lane':'radar'}catch(e){return'radar'}})(),inLane:new Set(),passed:new Map(),laneEls:new Map(),
  // Categories: kind = place id -> category key; off = categories the user has hidden (remembered); cnt/nHid = per category and hidden within the radius
  kind:new Map(),kbusy:false,kfail:0,nK:0,cnt:{},nHid:0,off:(()=>{try{const h=new Set(JSON.parse(localStorage.getItem('nearby.hidden'))||[]);
    // Theatres used to be part of museums: whoever had hidden museums keeps theatres hidden (done once)
    if(!localStorage.getItem('nearby.theatre')){if(h.has('museum')){h.add('theatre');localStorage.setItem('nearby.hidden',JSON.stringify([...h]))}localStorage.setItem('nearby.theatre','1')}
    return h}catch(e){return new Set()}})()};
// Travel view: how long a place stays in "Just passed", and the lane's card height and gap in CSS px
const PASSED_MS=30000,CH=64,GAP=6;
// Wikipedia edition follows the browser language (e.g. de-CH -> de.wikipedia.org), falling back to English.
// Wikipedia edition. Automatic: the phone's language (de-CH -> de), English if that isn't a plain language code.
// Settings can fix it to one of WIKIS (stored as 'nearby.lang'). Names are the languages' own names.
const WIKIS={ar:'العربية',ca:'Català',cs:'Čeština',da:'Dansk',de:'Deutsch',el:'Ελληνικά',en:'English',es:'Español',fi:'Suomi',fr:'Français',he:'עברית',hu:'Magyar',it:'Italiano',ja:'日本語',ko:'한국어',nl:'Nederlands',no:'Norsk (bokmål)',pl:'Polski',pt:'Português',ro:'Română',ru:'Русский',sv:'Svenska',tr:'Türkçe',uk:'Українська',zh:'中文'};
const AUTO_LANG=(l=>/^[a-z]{2,3}$/.test(l)?l:'en')((navigator.language||'en').split('-')[0].toLowerCase());
let LANG_PICK=(()=>{try{const l=localStorage.getItem('nearby.lang');return WIKIS[l]?l:'auto'}catch(e){return'auto'}})();
let LANG=LANG_PICK==='auto'?AUTO_LANG:LANG_PICK;
const MAXR=10000,MAXN=500; // geosearch limits: radius in metres, results per request
const CMP=['N','NE','E','SE','S','SW','W','NW'];
const LBLA=[180,160,200,140,220,120,240,100,260,80,280],LBLGAP=56; // radius label: candidate screen angles (bottom first) and clearance in canvas px
const rad=x=>x*Math.PI/180;
const cfg=()=>PR[S.prof];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtD=d=>d<1000?Math.round(d)+' m':(d/1000).toFixed(1)+' km';
function dist(a,b){const R=6371000,dl=rad(b.lat-a.lat),dn=rad(b.lon-a.lon),x=Math.sin(dl/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(x))}
function bear(a,b){const y=Math.sin(rad(b.lon-a.lon))*Math.cos(rad(b.lat)),x=Math.cos(rad(a.lat))*Math.sin(rad(b.lat))-Math.sin(rad(a.lat))*Math.cos(rad(b.lat))*Math.cos(rad(b.lon-a.lon));return(Math.atan2(y,x)*180/Math.PI+360)%360}
async function wiki(q){const ac=new AbortController(),to=setTimeout(()=>ac.abort(),15000);
try{const r=await fetch('https://'+LANG+'.wikipedia.org/w/api.php?'+new URLSearchParams({format:'json',formatversion:'2',origin:'*',...q}),{signal:ac.signal});
if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json();if(j.error)throw new Error(j.error.info||j.error.code);return j}
catch(e){throw e.name==='AbortError'?new Error('timed out'):e}finally{clearTimeout(to)}}
// Both follow from the radius. margin: how far beyond it a place stays listed, so places don't flicker at the edge (at least 15 m for GPS jitter).
// refetch: distance moved before the next list download; never below D, so a small radius doesn't cause more downloads, and never so far
// that the download area (radius + margin + refetch) exceeds Wikipedia's limit.
function margin(c){return Math.max(15,Math.round(c.R/8))}
function refetch(c){return Math.min(Math.max(c.D,Math.round(c.R*1.2)),MAXR-c.R-margin(c))}
function covered(){const c=cfg();return S.fx&&dist(S.pos,S.fx.c)+c.R+margin(c)<=S.fx.r}
async function doFetch(){const c=cfg(),want=c.R+margin(c)+refetch(c),r=Math.min(want,MAXR),g=S.gen,at={lat:S.pos.lat,lon:S.pos.lon};S.busy=true;S.err=null;render();
try{const j=await wiki({action:'query',list:'geosearch',gslimit:MAXN,gsradius:Math.round(r),gscoord:at.lat.toFixed(6)+'|'+at.lon.toFixed(6)});
if(g!==S.gen)return;const gs=(j.query&&j.query.geosearch)||[],capped=gs.length>=MAXN;
// When capped, only the area up to the farthest returned place is complete. "full" means the area is as large as requested.
S.fx={c:at,r:capped?Math.max(...gs.map(p=>p.dist)):r,full:!capped&&r>=want,capped,t:new Date(),items:gs.map(p=>({id:p.pageid,name:p.title,lat:p.lat,lon:p.lon}))};
S.nF++;if(S.mode==='idle')S.mode='closed'}
catch(e){if(g!==S.gen)return;S.err='Couldn’t download places ('+e.message+'). Tap “Try again”.';if(S.mode==='online')S.mode=S.fx?'closed':'idle'}
finally{if(g===S.gen)S.busy=false}
update()}
// Look up the categories of newly downloaded places. Part of the list download, so only while live; a failure is retried after 30 s,
// or later if Wikidata asks for it. kfail is the time of the next attempt (0 = no failure).
// Until a place's category is known it is always shown.
async function sortPlaces(){if(S.kbusy||S.mode!=='online'||!S.fx||Date.now()<S.kfail)return;
const todo=S.fx.items.filter(x=>!S.kind.has(x.id));if(!todo.length)return;const g=S.gen;S.kbusy=true;
try{const m=await Kinds.classify(LANG,todo.map(x=>x.name));if(g!==S.gen)return;for(const x of todo)S.kind.set(x.id,m.get(x.name));S.nK++;S.kfail=0}
catch(e){if(g!==S.gen)return;const w=Math.max(30000,e.wait||0);S.kfail=Date.now()+w;setTimeout(()=>{if(g===S.gen)update()},w+500)}
finally{if(g===S.gen)S.kbusy=false}
update()}
async function loadDetail(id){const g=S.gen;S.dbusy.add(id);S.dfail.delete(id);render();let txt=null,err=null;
try{const j=await wiki({action:'query',prop:'extracts',exintro:'1',explaintext:'1',pageids:id}),p=j.query&&j.query.pages&&j.query.pages[0];txt=(p&&p.extract||'').trim()||'No summary available.'}
catch(e){err=e.message}
if(g!==S.gen)return;S.dbusy.delete(id);if(txt!=null)S.det.set(id,txt);else S.dfail.set(id,err);render()}
// Speeds in km/h: S.v is the average over the last 45 s, S.now the current speed (from the phone's GPS, or else over the last 8 s or so).
// Auto mode switches up as soon as two readings in a row are above the current mode's top speed (one alone may be a GPS glitch),
// and down only when the average has been lower for 3 minutes.
// Direction the app treats as "ahead": your direction of travel while moving (3 km/h or more), the phone's compass while standing,
// the last direction of travel if there is no compass, and north if there is nothing at all (src 'none').
function heading(){const moving=S.now!=null&&S.now>=3,cmp=S.cmp!=null&&Date.now()-S.cmpT<3000;
if(moving&&S.head!=null)return{h:S.head,src:'move'};if(cmp)return{h:S.cmp,src:'compass'};if(S.head!=null)return{h:S.head,src:'move'};return{h:0,src:'none'}}
// Compass: smoothed, corrected for screen rotation; redraws at most 5 times a second, and only for turns of 3° or more.
// iPhones only send it after permission, asked for when you tap "Use my location".
const Compass=(()=>{let started=false,drawn=null,last=0;
function on(e){let h=null;if(typeof e.webkitCompassHeading==='number'&&e.webkitCompassHeading>=0)h=e.webkitCompassHeading;else if(e.absolute&&e.alpha!=null)h=360-e.alpha;if(h==null)return;
  const ang=screen.orientation?screen.orientation.angle:(window.orientation||0);h=((h+ang)%360+360)%360;
  if(S.cmp==null||Date.now()-S.cmpT>3000)S.cmp=h;else{const d=((h-S.cmp+540)%360)-180;S.cmp=(S.cmp+d*.3+360)%360}S.cmpT=Date.now();
  const t=Date.now();if((drawn==null||Math.abs(((S.cmp-drawn+540)%360)-180)>=3)&&t-last>=200&&S.pos){drawn=S.cmp;last=t;if(!S.rq)S.rq=requestAnimationFrame(()=>{S.rq=0;render()})}}
// Listens to both event types: Android sends the absolute one, iPhones the plain one with webkitCompassHeading. Readings without a real compass direction are ignored.
// Where the browser has a permission request (iPhones, some others) it is asked too; without permission simply no readings arrive.
function listen(){if(started)return;started=true;window.addEventListener('deviceorientationabsolute',on);window.addEventListener('deviceorientation',on)}
return{start(){const D=window.DeviceOrientationEvent;if(!D)return;listen();if(typeof D.requestPermission==='function')D.requestPermission().catch(()=>{})}}})();
const RANK={walk:0,bike:1,car:2},modeFor=v=>v<7?'walk':v<30?'bike':'car';
function track(p){S.hist.push(p);const cut=p.t-45000;while(S.hist.length>1&&S.hist[0].t<cut)S.hist.shift();
const a=S.hist[0],dt=(p.t-a.t)/1000;if(dt>=8){const d=dist(a,p);S.v=d/dt*3.6;if(d>8)S.head=bear(a,p)}
const prev=S.now,b=S.hist.findLast(h=>p.t-h.t>=8000);S.now=p.s!=null&&p.s>=0?p.s*3.6:b?dist(b,p)/(p.t-b.t)*3600:null;
if(S.lock)return;
const up=S.now!=null&&prev!=null?modeFor(Math.min(prev,S.now)):S.prof;
if(RANK[up]>RANK[S.prof]){S.prof=up;S.cand=null;sync();return}
if(S.v==null)return;const t=modeFor(S.v);
if(RANK[t]>=RANK[S.prof])S.cand=null;else{if(!S.cand||S.cand.t!==t)S.cand={t,s:p.t};if(p.t-S.cand.s>=180000){S.prof=t;S.cand=null;sync()}}}
function update(){if(!S.pos)return;
if(S.mode==='online'&&!S.busy&&(!S.fx||dist(S.pos,S.fx.c)>=refetch(cfg())||(S.fx.full&&!covered())))doFetch();sortPlaces();render()}
function rows(){const c=cfg(),m=margin(c),out=[];S.cnt={};S.nHid=0;if(!S.fx)return out;
for(const it of S.fx.items){const d=dist(S.pos,it);if(S.shown.has(it.id)?d<=c.R+m:d<=c.R){S.shown.add(it.id);const k=S.kind.get(it.id);if(k)S.cnt[k]=(S.cnt[k]||0)+1;if(k&&S.off.has(k))S.nHid++;else out.push({...it,k,d,b:bear(S.pos,it)})}else S.shown.delete(it.id)}
return out.sort((a,b)=>a.d-b.d).slice(0,40)}
function detail(id){const t=S.det.get(id);let h;
if(t!=null)h=esc(t);else if(S.dbusy.has(id))h='Loading…';else if(S.dfail.has(id))h='Couldn’t load the description ('+esc(S.dfail.get(id))+'). Tap the place twice to retry.';else h='No description downloaded yet. Tap “Update places” to go live, then open this place again.';
return h+'<br><a href="https://'+LANG+'.wikipedia.org/?curid='+id+'" target="_blank" rel="noopener">Read on Wikipedia →</a>'}
const nmHtml=r=>esc(r.name)+(r.k&&r.k!=='other'?`<br><span class="tag">${Kinds.BY[r.k].icon} ${esc(Kinds.BY[r.k].label)}</span>`:'');
const hidTxt=()=>S.nHid+(S.nHid===1?' place is':' places are')+' hidden by your categories. Change them in Settings (gear icon at the top).';

function render(){
const c=cfg(),m=margin(c),rs=S.pos?rows():[],travel=S.view==='lane';
// Arrows: in the travel view always relative to your heading; in the overview as the radar is turned
S.H=heading();if(S.H.src!=='none'&&S.hsrc==='none'){S.inLane.clear();S.passed.clear()}S.hsrc=S.H.src; // a first real direction replaces the north guess
const rot=travel?S.H.h:(S.hu&&S.H.src!=='none'?S.H.h:0);
document.querySelectorAll('#views button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===S.view));
$('#radarv').hidden=travel;$('#lanev').hidden=!travel;
// Header status
const st=$('#st');st.dataset.mode=S.mode;
$('#stt').textContent=S.mode==='online'?(S.busy?'Live · updating':'Live'):S.mode==='closed'?'Paused · from '+S.fx.t.toTimeString().slice(0,5):'Not loaded';
// Start screen until there is a position
$('#start').hidden=!!S.pos;$('#live').hidden=!S.pos;
const sm=$('#startmsg');sm.textContent=S.gerr||(S.src==='gps'?'Finding your position…':'');sm.classList.toggle('err',!!S.gerr);
// Main action
const a=$('#act'),h=$('#acth');
if(S.mode==='online'){a.textContent='Pause updates';a.className='btn quiet wide';h.textContent='Keeps the current list without downloading more.'}
else if(S.mode==='closed'){const out=!covered();a.textContent=S.err?'Try again':'Update places';a.className='btn primary wide';h.textContent=out?'You’ve left the downloaded area.':'Paused: no downloads until you update.'}
else{a.textContent=S.err?'Try again':S.busy?'Loading…':'Show places nearby';a.className='btn primary wide';h.textContent=S.busy?'':'Downloads Wikipedia places within '+fmtD(c.R)+'.'}
let n='';if(S.err)n=S.err;else if(S.gerr&&S.pos)n=S.gerr;else if(S.fx&&!covered()&&S.mode!=='online')n='Outside the downloaded area. Update to see places here.';
$('#note').textContent=n;$('#note').hidden=!n;
// Radar badges
$('#spd').textContent=$('#spd2').textContent=(S.now==null?'–':S.now.toFixed(1))+' km/h';
const hu=$('#hu');hu.setAttribute('aria-pressed',S.hu);hu.textContent=S.hu?'Heading up':'North up';hu.title=S.hu&&S.H.src==='none'?'No direction yet: north is up until you move or the compass responds':'';
// Travel mode
document.querySelectorAll('#profs button').forEach(b=>{const p=b.dataset.p;b.setAttribute('aria-pressed',p==='auto'?!S.lock:S.lock&&p===S.prof);b.classList.toggle('cur',!S.lock&&p===S.prof)});
$('#profnote').textContent=(S.lock?'Locked to '+S.prof+'. Tap Auto to follow your speed again. ':'Auto picks walk, bike or car from your speed'+(S.cand?' (switching to '+S.cand.t+'…). ':'; now '+S.prof+'. '))+'Shows places within '+fmtD(c.R)+'.';
// List
$('#lh').textContent=S.fx?rs.length+' place'+(rs.length===1?'':'s')+' nearby':'Places';
$('#lsub').textContent=S.fx?'within '+fmtD(c.R)+(S.nHid?' · '+S.nHid+' hidden':'')+(S.kbusy?' · sorting…':''):'';
$('#list').innerHTML=rs.map(r=>`<li data-id="${r.id}" class="${S.sel===r.id?'hl':''}"><button class="it" data-id="${r.id}" aria-expanded="${S.open===r.id}"><span class="ar" style="transform:rotate(${Math.round(r.b-rot)}deg)">↑</span><span class="nm">${nmHtml(r)}</span><span class="ds">${fmtD(r.d)}</span></button>${S.open===r.id?`<div class="dt">${detail(r.id)}</div>`:''}</li>`).join('')
||`<li class="empty">${!S.pos?'Tap “Use my location” above to get started.':S.fx&&S.nHid?hidTxt():S.fx?'Nothing within '+fmtD(c.R)+' right now. Keep moving, or raise the radius in Settings (gear icon at the top).':S.busy?'Loading places…':'Places appear here once you load them.'}</li>`;
// Settings window: which travel mode the fields belong to, and the statistics (kept current while the window is open)
$('#setmode').textContent=S.prof;$('#lang').value=LANG_PICK;$('#rdef').textContent=fmtD(RDEF[S.prof]);
document.querySelectorAll('#kinds button').forEach(b=>{const k=b.dataset.k;b.setAttribute('aria-pressed',!S.off.has(k));b.querySelector('i').textContent=S.fx?S.cnt[k]||0:''});
$('#kindmsg').textContent=S.kbusy?'Sorting the downloaded places into categories…':S.kfail?'The categories couldn’t be loaded, so unsorted places are all shown. Retrying while live.':'Numbers: places within '+fmtD(c.R)+' of you. Your choice is remembered on this device.';
$('#info').innerHTML=`<dt>Travel mode</dt><dd>${S.prof} (${S.lock?'locked':'auto'})</dd><dt>Speed</dt><dd>${S.now==null?'–':S.now.toFixed(1)+' km/h'}</dd><dt>Average speed (45 s)</dt><dd>${S.v==null?'–':S.v.toFixed(1)+' km/h'}</dd><dt>Heading</dt><dd>${S.H.src==='none'?'unknown':Math.round(S.H.h)+'° '+CMP[Math.round(S.H.h/45)%8]+(S.H.src==='compass'?' (compass)':' (movement)')}</dd><dt>List downloads</dt><dd>${S.nF}</dd><dt>Description downloads</dt><dd>${S.det.size}</dd><dt>Category downloads</dt><dd>${S.nK}</dd><dt>Source</dt><dd>${LANG}.wikipedia.org</dd>${S.fx&&S.fx.capped?`<dt>Note</dt><dd>list capped at ${MAXN} places</dd>`:''}<dt>Map downloads</dt><dd>${(ms=>ms.count+' ('+(ms.bytes/1e6).toFixed(1)+' MB)'+(ms.err?' · last failed: '+esc(ms.err):''))(TileMap.stats())}</dd>`;
const L=S.pos?ahead(rs):null;
if(S.pos){if(travel)lane(L,c);else radar(rs,c,m,rot)}popup(rs,rot)}

// Travel view data. A place is "ahead" within ±90° of your heading; once in the lane it stays until it is more than 100° off,
// so it doesn't flicker at the side. When it leaves that way, it moves to "Just passed" for PASSED_MS or until it leaves the radius.
const relOf=r=>((r.b-S.H.h+540)%360)-180;
function ahead(rs){const now=Date.now(),ids=new Set(rs.map(r=>r.id)),out=[];
const moving=S.now!=null&&S.now>=3;
for(const r of rs){const rel=relOf(r),a=Math.abs(rel),was=S.inLane.has(r.id);
  if(a<=90||was&&a<=100){S.inLane.add(r.id);S.passed.delete(r.id);out.push({...r,rel,along:Math.max(0,r.d*Math.cos(rad(rel)))})}
  else if(was){S.inLane.delete(r.id);if(moving)S.passed.set(r.id,now)}} // turning on the spot doesn't count as passing
for(const id of S.inLane)if(!ids.has(id))S.inLane.delete(id);
for(const [id,t] of S.passed)if(!ids.has(id)||now-t>PASSED_MS)S.passed.delete(id);
const passed=rs.filter(r=>S.passed.has(r.id)).sort((p,q)=>S.passed.get(q.id)-S.passed.get(p.id)).slice(0,4).map(r=>({...r,rel:relOf(r)}));
return{ahead:out,passed}}
const sideTxt=rel=>{const a=Math.abs(rel),s=rel<0?'left':'right';return a<=20?'ahead':a<=60?'ahead '+s:s};
const sideShort=rel=>Math.abs(rel)<=20?'ahead':rel<0?'left':'right'; // on the cards; the full hint is read out by screen readers
// Lane cards have no arrow: a thicker section of the outer colour stripe sits where the arrow would point.
// Straight ahead -> top of the edge, straight to the side (90°) -> middle, slightly behind (up to 100°) -> bottom.
const DIRH=22,dirTop=rel=>{const a=Math.min(100,Math.abs(rel)),f=a<=90?a/180:.5+(a-90)/20;return Math.round(f*(CH-2-DIRH))};

// Travel view drawing. Cards sit left or right of the centre line by side, and as high above the "now" line as they are far ahead
// (top = your radius). Cards that would overlap are pushed up in order; those that no longer fit are counted as "+N more ahead".
// Cards are kept as elements between updates, so they glide down as you approach.
function lane(L,c){const box=$('#lanebox'),H=box.clientHeight,NOW=46,U=Math.max(0,H-NOW-40-CH);
const ls=(el,f)=>{el.textContent=fmtD(c.R*f);el.style.bottom=(NOW+CH/2+U*f)+'px'};ls($('#ls1'),1);ls($('#ls2'),.5);
box.classList.toggle('moving',S.now!=null&&S.now>=3);
$('#lanehint').hidden=S.H.src!=='none';
$('#lanemsg').textContent=!S.fx?(S.busy?'Loading places…':'Load places to see what’s ahead.'):L.ahead.length?'':'Nothing ahead within '+fmtD(c.R)+'.'+(S.nHid?' '+hidTxt():'');
const placed=new Map();
for(const side of ['l','r']){let prev=-1e9,more=0;
  for(const r of L.ahead.filter(r=>(r.rel<0)===(side==='l')).sort((p,q)=>p.along-q.along)){
    const b=Math.max(r.along/c.R*U,prev+CH+GAP);if(b>U+4){more++;continue}prev=b;placed.set(r.id,{r,b,side})}
  const mo=box.querySelector('.lmore.'+side);mo.textContent='+'+more+' more ahead';mo.hidden=!more}
for(const [id,{r,b,side}] of placed){let el=S.laneEls.get(id);
  if(!el){el=document.createElement('button');el.className='lcard';el.dataset.id=id;el.innerHTML='<i class="dir"></i><span class="t"><b></b><span></span></span>';
    el.querySelector('b').textContent=r.name;el.style.transform=`translateY(${-b}px)`;box.appendChild(el);S.laneEls.set(id,el)}
  el.classList.toggle('l',side==='l');el.classList.toggle('r',side==='r');el.classList.toggle('sel',S.sel===id);el.style.setProperty('--kc',r.k?'var(--k-'+r.k+')':'var(--line)');
  el.style.transform=`translateY(${-b}px)`;el.querySelector('.dir').style.top=dirTop(r.rel)+'px';
  const K=r.k&&Kinds.BY[r.k];el.querySelector('.t>span').textContent=(K?K.icon+' ':'')+fmtD(r.d)+' · '+sideShort(r.rel);el.setAttribute('aria-label',r.name+', '+(K?K.label+', ':'')+fmtD(r.d)+' · '+sideTxt(r.rel))}
for(const [id,el] of S.laneEls)if(!placed.has(id)){el.remove();S.laneEls.delete(id)}
$('#passed').hidden=!L.passed.length;
$('#pchips').innerHTML=L.passed.map(r=>`<button class="pchip${S.sel===r.id?' sel':''}" data-id="${r.id}" style="--kc:${r.k?'var(--k-'+r.k+')':'var(--line)'}" aria-label="${esc(r.name)}, ${r.k?esc(Kinds.BY[r.k].label)+', ':''}${fmtD(r.d)} behind"><span class="ar" style="transform:rotate(${Math.round(r.rel)}deg)">↑</span>${esc(r.name)} · ${fmtD(r.d)}</button>`).join('')}

// Popup (below the radar, so it never covers a dot) for a place tapped on the radar. It closes by itself when the place leaves the list.
// The text part is only rebuilt when the place or its detail state changes, so scrolling inside it survives the 1 s updates.
function popup(rs,rot){const el=$('#pop'),r=S.pop==null?null:rs.find(x=>x.id===S.pop);
if(!r){if(S.pop!=null)closePop();el.hidden=true;S.popKey='';return}
el.hidden=false;el.style.setProperty('--kc',r.k?'var(--k-'+r.k+')':'var(--hi)'); // category stripe on the left, like the place's card
$('#pa').style.transform=`rotate(${Math.round(r.b-rot)}deg)`;$('#pd').textContent=fmtD(r.d);
const key=r.id+'|'+(r.k||'')+'|'+(S.det.has(r.id)?'d':S.dbusy.has(r.id)?'b':S.dfail.has(r.id)?'f':'n');
if(key!==S.popKey){S.popKey=key;$('#pn').innerHTML=nmHtml(r);$('#pb').innerHTML=detail(r.id)}}
function closePop(){S.pop=null;S.sel=S.open}

function radar(rs,c,m,rot){const cv=$('#cv'),x=cv.getContext('2d'),W=cv.width,C=W/2,cs=getComputedStyle(document.documentElement),v=n=>cs.getPropertyValue(n).trim();
x.clearRect(0,0,W,W);const O=C-44,sc=O/(c.R+m),P=-Math.PI/2;
// Disc
const g=x.createRadialGradient(C,C,0,C,C,C-2);g.addColorStop(0,v('--disc1'));g.addColorStop(1,v('--disc2'));x.fillStyle=g;x.beginPath();x.arc(C,C,C-2,0,7);x.fill();
// Street map inside the compass band. New map tiles are only requested while live; paused shows what's already loaded.
const mv=TileMap.view(S.pos.lat,S.pos.lon,sc,C-36);if(S.mode==='online')TileMap.ensure(mv);
x.save();x.translate(C,C);TileMap.draw(x,mv,rot,v);x.restore();
// Direction of travel as a soft cone
if(S.H.src!=='none'){const ha=rad(S.H.h-rot)+P;x.fillStyle=v('--cone');x.beginPath();x.moveTo(C,C);x.arc(C,C,O,ha-.4,ha+.4);x.closePath();x.fill()}
// Rings: thirds of the radius, dashed ring at radius + margin
x.lineWidth=2;x.strokeStyle=v('--ring');[1/3,2/3,1].forEach(f=>{x.beginPath();x.arc(C,C,c.R*f*sc,0,7);x.stroke()});
x.setLineDash([5,10]);x.beginPath();x.arc(C,C,O,0,7);x.stroke();x.setLineDash([]);
// Compass letters around the edge
x.textAlign='center';x.textBaseline='middle';
['N','E','S','W'].forEach((t,i)=>{const a=rad(i*90-rot);x.font=(i?'600 ':'800 ')+'24px system-ui';x.fillStyle=i?v('--mut'):v('--acc');x.fillText(t,C+Math.sin(a)*(C-22),C-Math.cos(a)*(C-22))});
// Dot positions first, so the radius label can avoid them
S.dots=[...rs].sort((p,q)=>(p.id===S.sel)-(q.id===S.sel)).map(r=>{const a=rad(r.b-rot);return{id:r.id,x:C+Math.sin(a)*r.d*sc,y:C-Math.cos(a)*r.d*sc}});
// Radius label on the outer solid ring. It starts at the bottom and only moves along the ring when a dot comes within LBLGAP,
// to the clear spot closest to the bottom (or the least crowded one if none is clear), so it doesn't jump around every second.
const rr=c.R*sc,lpos=a=>({x:C+Math.sin(rad(a))*rr,y:C-Math.cos(rad(a))*rr}),clr=a=>{const l=lpos(a);return S.dots.reduce((mn,d)=>Math.min(mn,Math.hypot(d.x-l.x,d.y-l.y)),1e9)};
if(S.lblA==null||clr(S.lblA)<LBLGAP)S.lblA=LBLA.find(a=>clr(a)>=LBLGAP)??LBLA.reduce((b,a)=>clr(a)>clr(b)?a:b);
{const l=lpos(S.lblA),t=fmtD(c.R);x.font='600 20px system-ui';const w=x.measureText(t).width+16;
x.fillStyle=v('--disc2');x.beginPath();x.roundRect?x.roundRect(l.x-w/2,l.y-14,w,28,14):x.rect(l.x-w/2,l.y-14,w,28);x.fill();
x.fillStyle=v('--mut');x.fillText(t,l.x,l.y+1)}
// Places; the selected one is drawn last so it sits on top
S.dots.forEach(({id,x:px,y:py})=>{const s=S.sel===id;
if(s){x.beginPath();x.arc(px,py,28,0,7);x.fillStyle=v('--hi-halo');x.fill()}
x.beginPath();x.arc(px,py,s?15:10,0,7);x.fillStyle=v(s?'--hi':'--acc');x.fill();x.lineWidth=s?5:3;x.strokeStyle=v('--card');x.stroke()});
// You: an arrow in the direction of travel, or a dot while the heading is unknown
x.save();x.translate(C,C);x.lineWidth=4;x.strokeStyle=v('--card');x.fillStyle=v('--warn');
if(S.H.src==='none'){x.beginPath();x.arc(0,0,12,0,7);x.fill();x.stroke()}
else{x.rotate(rad(S.H.h-rot));x.beginPath();x.moveTo(0,-22);x.lineTo(16,16);x.lineTo(0,7);x.lineTo(-16,16);x.closePath();x.fill();x.stroke()}
x.restore()}

// Switching the Wikipedia language: places, descriptions and categories belong to one edition, so they are dropped and downloaded again
// (at once if live; if paused, the app goes back to "Show places nearby"). Pending downloads of the old language are ignored.
function setLang(pick){LANG_PICK=WIKIS[pick]?pick:'auto';try{localStorage.setItem('nearby.lang',LANG_PICK)}catch(e){}
const l=LANG_PICK==='auto'?AUTO_LANG:LANG_PICK;if(l===LANG){render();return}LANG=l;
S.gen++;S.busy=false;S.kbusy=false;S.kfail=0;S.fx=null;S.err=null;S.shown.clear();S.det.clear();S.dbusy.clear();S.dfail.clear();S.kind.clear();
S.inLane.clear();S.passed.clear();S.laneEls.forEach(el=>el.remove());S.laneEls.clear();S.pop=null;S.open=null;S.sel=null;if(S.mode==='closed')S.mode='idle';
update();render()}
function sync(){$('#iR').value=cfg().R}
function reset(){S.gen++;S.pos=null;S.hist=[];S.fx=null;S.shown.clear();S.head=null;S.v=null;S.now=null;S.mode='idle';S.nF=0;S.det.clear();S.dbusy.clear();S.dfail.clear();S.busy=false;S.err=null;S.gerr=null;S.pop=null;S.open=null;S.sel=null;S.kind.clear();S.kbusy=false;S.kfail=0;S.nK=0;TileMap.clear();S.inLane.clear();S.passed.clear();S.laneEls.forEach(el=>el.remove());S.laneEls.clear()}
function startGPS(){Compass.start();if(S.wid!=null){navigator.geolocation.clearWatch(S.wid);S.wid=null}reset();S.src='gps';
if(!navigator.geolocation){S.gerr='Location isn’t available in this browser.';render();return}
S.wid=navigator.geolocation.watchPosition(g=>{const p={lat:g.coords.latitude,lon:g.coords.longitude,s:g.coords.speed,t:Date.now()};S.gerr=null;S.pos=p;track(p);update()},
e=>{S.gerr=(e.code===1?'Location access was denied. Allow it in your browser settings, then tap “Use my location” again.':'Couldn’t get your location ('+e.message+').');render()},{enableHighAccuracy:true,maximumAge:2000});render()}
document.querySelectorAll('.use-gps').forEach(b=>b.onclick=startGPS);
// One main button: go live (Show) or pause (Close), depending on the mode
$('#act').onclick=()=>{if(!S.pos)return;if(S.mode==='online'){S.mode=S.fx?'closed':'idle';render()}else{S.err=null;S.mode='online';update()}};
$('#profs').onclick=e=>{const b=e.target.closest('button'),p=b&&b.dataset.p;if(!p)return;if(p==='auto'){S.lock=false}else{S.prof=p;S.lock=true;S.cand=null}sync();update();render()};
$('#iR').onchange=e=>{const v=+e.target.value;if(v>0){cfg().R=clampR(v);saveR()}sync();update();render()};
$('#hu').onclick=()=>{S.hu=!S.hu;render()};
// Keep screen on (Screen Wake Lock). The browser drops the lock whenever the page is hidden, so it is requested again on return;
// if a request is refused, the next tap anywhere tries again.
// Wikipedia language picker
$('#lang').innerHTML=`<option value="auto">Automatic (${esc(WIKIS[AUTO_LANG]||AUTO_LANG)})</option>`+Object.entries(WIKIS).sort((a,b)=>a[1].localeCompare(b[1])).map(([k,n])=>`<option value="${k}">${esc(n)}</option>`).join('');
$('#lang').onchange=e=>setLang(e.target.value);
// Appearance: Automatic follows the phone; Light/Dark set data-theme on <html> (the stylesheet already supports it) and are remembered.
// The browser bar colour (theme-color) follows the choice too.
const Theme=(()=>{const metas=[...document.querySelectorAll('meta[name="theme-color"]')],orig=metas.map(m=>m.content),bar={light:'#f4f1ea',dark:'#0f1413'};
let cur='auto';try{const t=localStorage.getItem('nearby.theme');if(t==='light'||t==='dark')cur=t}catch(e){}
function apply(){const h=document.documentElement;if(cur==='auto')delete h.dataset.theme;else h.dataset.theme=cur;
  metas.forEach((m,i)=>m.content=cur==='auto'?orig[i]:bar[cur]);
  document.querySelectorAll('#theme button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.t===cur));render()} // the radar and map read their colours when drawn
$('#theme').onclick=e=>{const b=e.target.closest('button');if(!b)return;cur=b.dataset.t;try{localStorage.setItem('nearby.theme',cur)}catch(err){}apply()};
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(cur==='auto')render()});
apply();return{get:()=>cur}})();
const Awake=(()=>{const ok='wakeLock' in navigator;let want=false,lock=null,busy=false,failed=false;
try{want=ok&&localStorage.getItem('nearby.awake')==='1'}catch(e){}
const show=()=>{const b=$('#awake');b.disabled=!ok;b.setAttribute('aria-checked',want);
$('#awakemsg').textContent=!ok?'This browser can\u2019t keep the screen on.':want&&failed?'The phone refused to keep the screen on, perhaps because of battery saving. It tries again at your next tap.':'While this app is open in front. Uses more battery.'};
async function sync(){if(!want){if(lock){const l=lock;lock=null;l.release().catch(()=>{})}failed=false;show();return}
if(!lock&&!busy&&document.visibilityState==='visible'){busy=true;
try{const l=await navigator.wakeLock.request('screen');failed=false;lock=l;l.addEventListener('release',()=>{if(lock===l)lock=null})}catch(e){failed=true}
busy=false;if(!want)return sync()}show()}
$('#awake').onclick=()=>{want=!want;try{localStorage.setItem('nearby.awake',want?'1':'0')}catch(e){}sync()};
document.addEventListener('visibilitychange',sync);
document.addEventListener('click',e=>{if(want&&!lock&&!e.target.closest('#awake'))sync()});
sync();return{on:()=>!!lock}})();
// Categories: tap one to show or hide it; All/None set every category
$('#kinds').innerHTML=Kinds.LIST.map(x=>`<button data-k="${x.k}" aria-pressed="true" style="--kc:var(--k-${x.k})"><b>${x.icon}</b><span>${esc(x.label)}</span><i></i></button>`).join('');
const setOff=ks=>{S.off=new Set(ks);try{localStorage.setItem('nearby.hidden',JSON.stringify([...S.off]))}catch(e){}render()};
$('#kinds').onclick=e=>{const b=e.target.closest('button');if(!b)return;const n=new Set(S.off),k=b.dataset.k;if(!n.delete(k))n.add(k);setOff(n)};
$('#kall').onclick=()=>setOff([]);$('#knone').onclick=()=>setOff(Kinds.LIST.map(x=>x.k));
// Settings window: gear opens it; ✕, Esc (built into <dialog>) or a tap outside closes it
{const d=$('#settings');
$('#gear').onclick=()=>{sync();render();if(d.showModal)d.showModal();else d.setAttribute('open','')};
$('#setx').onclick=()=>d.close?d.close():d.removeAttribute('open');
d.addEventListener('click',e=>{if(e.target===d)d.close()})}
// Tap on the radar: the nearest dot within 24 CSS px opens its popup; tapping it again or empty space closes it.
$('#cv').onclick=e=>{const cv=e.currentTarget,b=cv.getBoundingClientRect(),k=cv.width/b.width,x=(e.clientX-b.left)*k,y=(e.clientY-b.top)*k;
let id=null,best=24*k;for(const d of S.dots){const q=Math.hypot(d.x-x,d.y-y);if(q<=best){best=q;id=d.id}}
openPop(id)};
// Open the popup for a place (radar dot, lane card or "Just passed" chip); the same place again, or none, closes it
function openPop(id){if(id==null||id===S.pop){closePop();render();return}
S.pop=id;S.sel=id;if(S.mode==='online'&&!S.det.has(id)&&!S.dbusy.has(id))loadDetail(id);render();$('#pop').scrollIntoView({block:'nearest',behavior:'smooth'})}
$('#lanebox').onclick=e=>{const b=e.target.closest('.lcard');if(b)openPop(+b.dataset.id)};
$('#pchips').onclick=e=>{const b=e.target.closest('.pchip');if(b)openPop(+b.dataset.id)};
$('#views').onclick=e=>{const b=e.target.closest('button');if(!b)return;S.view=b.dataset.view;try{localStorage.setItem('nearby.view',S.view)}catch(err){}render()};
$('#px').onclick=()=>{closePop();render()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.pop!=null&&!$('#settings').open){closePop();render()}});
$('#list').onclick=e=>{const b=e.target.closest('.it');if(!b)return;const id=+b.dataset.id;S.pop=null;S.open=S.open===id?null:id;S.sel=S.open;
if(S.open!=null&&S.mode==='online'&&!S.det.has(id)&&!S.dbusy.has(id))loadDetail(id);render()};
// Redraw once a map tile has arrived (several arrivals in one frame cause one redraw)
TileMap.onLoad(()=>{if(!S.rq)S.rq=requestAnimationFrame(()=>{S.rq=0;render()})});
sync();render();
