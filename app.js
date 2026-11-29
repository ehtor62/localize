const $=s=>document.querySelector(s);
const PR={walk:{R:200,D:250,p:10},bike:{R:500,D:600,p:10},car:{R:1500,D:2000,p:10}};
const S={mode:'idle',src:null,pos:null,hist:[],head:null,v:null,prof:'walk',lock:false,fx:null,shown:new Set(),nF:0,det:new Map(),dbusy:new Set(),dfail:new Map(),busy:false,err:null,gerr:null,gen:0,cand:null,wid:null,open:null,sel:null,pop:null,popKey:'',dots:[],hu:true,lblA:null};
// Wikipedia edition follows the browser language (e.g. de-CH -> de.wikipedia.org), falling back to English.
const LANG=(l=>/^[a-z]{2,3}$/.test(l)?l:'en')((navigator.language||'en').split('-')[0].toLowerCase());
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
function margin(c){return c.D*c.p/100}
function covered(){const c=cfg();return S.fx&&dist(S.pos,S.fx.c)+c.R+margin(c)<=S.fx.r}
async function doFetch(){const c=cfg(),want=c.R+margin(c)+c.D,r=Math.min(want,MAXR),g=S.gen,at={lat:S.pos.lat,lon:S.pos.lon};S.busy=true;S.err=null;render();
try{const j=await wiki({action:'query',list:'geosearch',gsprop:'type',gslimit:MAXN,gsradius:Math.round(r),gscoord:at.lat.toFixed(6)+'|'+at.lon.toFixed(6)});
if(g!==S.gen)return;const gs=(j.query&&j.query.geosearch)||[],capped=gs.length>=MAXN;
// When capped, only the area up to the farthest returned place is complete. "full" means the area is as large as requested.
S.fx={c:at,r:capped?Math.max(...gs.map(p=>p.dist)):r,full:!capped&&r>=want,capped,t:new Date(),items:gs.map(p=>({id:p.pageid,name:p.title,cat:p.type||'',lat:p.lat,lon:p.lon}))};
S.nF++;if(S.mode==='idle')S.mode='closed'}
catch(e){if(g!==S.gen)return;S.err='Couldn’t download places ('+e.message+'). Tap “Try again”.';if(S.mode==='online')S.mode=S.fx?'closed':'idle'}
finally{if(g===S.gen)S.busy=false}
update()}
async function loadDetail(id){const g=S.gen;S.dbusy.add(id);S.dfail.delete(id);render();let txt=null,err=null;
try{const j=await wiki({action:'query',prop:'extracts',exintro:'1',explaintext:'1',pageids:id}),p=j.query&&j.query.pages&&j.query.pages[0];txt=(p&&p.extract||'').trim()||'No summary available.'}
catch(e){err=e.message}
if(g!==S.gen)return;S.dbusy.delete(id);if(txt!=null)S.det.set(id,txt);else S.dfail.set(id,err);render()}
function track(p){S.hist.push(p);const cut=p.t-45000;while(S.hist.length>1&&S.hist[0].t<cut)S.hist.shift();
const a=S.hist[0],dt=(p.t-a.t)/1000;if(dt>=8){const d=dist(a,p);S.v=d/dt*3.6;if(d>8)S.head=bear(a,p)}
if(S.v!=null&&!S.lock){const t=S.v<7?'walk':S.v<30?'bike':'car',k={walk:0,bike:1,car:2};
if(t===S.prof)S.cand=null;else{if(!S.cand||S.cand.t!==t)S.cand={t,s:p.t};if(p.t-S.cand.s>=(k[t]>k[S.prof]?30000:180000)){S.prof=t;S.cand=null;sync()}}}}
function update(){if(!S.pos)return;
if(S.mode==='online'&&!S.busy&&(!S.fx||dist(S.pos,S.fx.c)>=cfg().D||(S.fx.full&&!covered())))doFetch();render()}
function rows(){const c=cfg(),m=margin(c),out=[];if(!S.fx)return out;
for(const it of S.fx.items){const d=dist(S.pos,it);if(S.shown.has(it.id)?d<=c.R+m:d<=c.R){S.shown.add(it.id);out.push({...it,d,b:bear(S.pos,it)})}else S.shown.delete(it.id)}
return out.sort((a,b)=>a.d-b.d).slice(0,40)}
function detail(id){const t=S.det.get(id);let h;
if(t!=null)h=esc(t);else if(S.dbusy.has(id))h='Loading…';else if(S.dfail.has(id))h='Couldn’t load the description ('+esc(S.dfail.get(id))+'). Tap the place twice to retry.';else h='No description downloaded yet. Tap “Update places” to go live, then open this place again.';
return h+'<br><a href="https://'+LANG+'.wikipedia.org/?curid='+id+'" target="_blank" rel="noopener">Read on Wikipedia →</a>'}
const nmHtml=r=>esc(r.name)+(r.cat?`<br><span class="tag">${esc(r.cat)}</span>`:'');

function render(){
const c=cfg(),m=margin(c),rs=S.pos?rows():[],rot=S.hu&&S.head!=null?S.head:0;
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
$('#spd').textContent=(S.v==null?'–':S.v.toFixed(1))+' km/h';
const hu=$('#hu');hu.setAttribute('aria-pressed',S.hu);hu.textContent=S.hu?'Heading up':'North up';hu.title=S.hu&&S.head==null?'Waiting for a heading; north is up until you move':'';
// Travel mode
document.querySelectorAll('#profs button').forEach(b=>{const p=b.dataset.p;b.setAttribute('aria-pressed',p==='auto'?!S.lock:S.lock&&p===S.prof);b.classList.toggle('cur',!S.lock&&p===S.prof)});
$('#profnote').textContent=(S.lock?'Locked to '+S.prof+'. Tap Auto to follow your speed again. ':'Auto picks walk, bike or car from your speed'+(S.cand?' (switching to '+S.cand.t+'…). ':'; now '+S.prof+'. '))+'Shows places within '+fmtD(c.R)+'.';
// List
$('#lh').textContent=S.fx?rs.length+' place'+(rs.length===1?'':'s')+' nearby':'Places';
$('#lsub').textContent=S.fx?'within '+fmtD(c.R):'';
$('#list').innerHTML=rs.map(r=>`<li data-id="${r.id}" class="${S.sel===r.id?'hl':''}"><button class="it" data-id="${r.id}" aria-expanded="${S.open===r.id}"><span class="ar" style="transform:rotate(${Math.round(r.b-rot)}deg)">↑</span><span class="nm">${nmHtml(r)}</span><span class="ds">${fmtD(r.d)}</span></button>${S.open===r.id?`<div class="dt">${detail(r.id)}</div>`:''}</li>`).join('')
||`<li class="empty">${!S.pos?'Tap “Use my location” above to get started.':S.fx?'Nothing within '+fmtD(c.R)+' right now. Keep moving, or raise the radius under Advanced.':S.busy?'Loading places…':'Places appear here once you load them.'}</li>`;
// Statistics
$('#info').innerHTML=`<dt>Travel mode</dt><dd>${S.prof} (${S.lock?'locked':'auto'})</dd><dt>Speed</dt><dd>${S.v==null?'–':S.v.toFixed(1)+' km/h'}</dd><dt>Heading</dt><dd>${S.head==null?'unknown':Math.round(S.head)+'° '+CMP[Math.round(S.head/45)%8]}</dd><dt>List downloads</dt><dd>${S.nF}</dd><dt>Description downloads</dt><dd>${S.det.size}</dd><dt>Source</dt><dd>${LANG}.wikipedia.org</dd>${S.fx&&S.fx.capped?`<dt>Note</dt><dd>list capped at ${MAXN} places</dd>`:''}<dt>Map downloads</dt><dd>${(ms=>ms.count+' ('+(ms.bytes/1e6).toFixed(1)+' MB)'+(ms.err?' · last failed: '+esc(ms.err):''))(TileMap.stats())}</dd>`;
if(S.pos)radar(rs,c,m,rot);popup(rs,rot)}

// Popup (below the radar, so it never covers a dot) for a place tapped on the radar. It closes by itself when the place leaves the list.
// The text part is only rebuilt when the place or its detail state changes, so scrolling inside it survives the 1 s updates.
function popup(rs,rot){const el=$('#pop'),r=S.pop==null?null:rs.find(x=>x.id===S.pop);
if(!r){if(S.pop!=null)closePop();el.hidden=true;S.popKey='';return}
el.hidden=false;$('#pa').style.transform=`rotate(${Math.round(r.b-rot)}deg)`;$('#pd').textContent=fmtD(r.d);
const key=r.id+'|'+(S.det.has(r.id)?'d':S.dbusy.has(r.id)?'b':S.dfail.has(r.id)?'f':'n');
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
if(S.head!=null){const ha=rad(S.head-rot)+P;x.fillStyle=v('--cone');x.beginPath();x.moveTo(C,C);x.arc(C,C,O,ha-.4,ha+.4);x.closePath();x.fill()}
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
if(S.head==null){x.beginPath();x.arc(0,0,12,0,7);x.fill();x.stroke()}
else{x.rotate(rad(S.head-rot));x.beginPath();x.moveTo(0,-22);x.lineTo(16,16);x.lineTo(0,7);x.lineTo(-16,16);x.closePath();x.fill();x.stroke()}
x.restore()}

function sync(){const c=cfg();$('#iR').value=c.R;$('#iD').value=c.D;$('#iP').value=c.p}
function reset(){S.gen++;S.pos=null;S.hist=[];S.fx=null;S.shown.clear();S.head=null;S.v=null;S.mode='idle';S.nF=0;S.det.clear();S.dbusy.clear();S.dfail.clear();S.busy=false;S.err=null;S.gerr=null;S.pop=null;S.open=null;S.sel=null;TileMap.clear()}
function startGPS(){if(S.wid!=null){navigator.geolocation.clearWatch(S.wid);S.wid=null}reset();S.src='gps';
if(!navigator.geolocation){S.gerr='Location isn’t available in this browser.';render();return}
S.wid=navigator.geolocation.watchPosition(g=>{const p={lat:g.coords.latitude,lon:g.coords.longitude,t:Date.now()};S.gerr=null;S.pos=p;track(p);update()},
e=>{S.gerr=(e.code===1?'Location access was denied. Allow it in your browser settings, then tap “Use my location” again.':'Couldn’t get your location ('+e.message+').');render()},{enableHighAccuracy:true,maximumAge:2000});render()}
document.querySelectorAll('.use-gps').forEach(b=>b.onclick=startGPS);
// One main button: go live (Show) or pause (Close), depending on the mode
$('#act').onclick=()=>{if(!S.pos)return;if(S.mode==='online'){S.mode=S.fx?'closed':'idle';render()}else{S.err=null;S.mode='online';update()}};
$('#profs').onclick=e=>{const b=e.target.closest('button'),p=b&&b.dataset.p;if(!p)return;if(p==='auto'){S.lock=false}else{S.prof=p;S.lock=true;S.cand=null}sync();update();render()};
['iR','iD','iP'].forEach((id,i)=>$('#'+id).onchange=e=>{const k=['R','D','p'][i],v=+e.target.value;if(v>=0){cfg()[k]=v;update();render()}});
$('#hu').onclick=()=>{S.hu=!S.hu;render()};
// Tap on the radar: the nearest dot within 24 CSS px opens its popup; tapping it again or empty space closes it.
$('#cv').onclick=e=>{const cv=e.currentTarget,b=cv.getBoundingClientRect(),k=cv.width/b.width,x=(e.clientX-b.left)*k,y=(e.clientY-b.top)*k;
let id=null,best=24*k;for(const d of S.dots){const q=Math.hypot(d.x-x,d.y-y);if(q<=best){best=q;id=d.id}}
if(id==null||id===S.pop){closePop();render();return}
S.pop=id;S.sel=id;if(S.mode==='online'&&!S.det.has(id)&&!S.dbusy.has(id))loadDetail(id);render();$('#pop').scrollIntoView({block:'nearest',behavior:'smooth'})};
$('#px').onclick=()=>{closePop();render()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.pop!=null){closePop();render()}});
$('#list').onclick=e=>{const b=e.target.closest('.it');if(!b)return;const id=+b.dataset.id;S.pop=null;S.open=S.open===id?null:id;S.sel=S.open;
if(S.open!=null&&S.mode==='online'&&!S.det.has(id)&&!S.dbusy.has(id))loadDetail(id);render()};
// Redraw once a map tile has arrived (several arrivals in one frame cause one redraw)
TileMap.onLoad(()=>{if(!S.rq)S.rq=requestAnimationFrame(()=>{S.rq=0;render()})});
sync();render();
