// Street map for the radar, drawn from OpenFreeMap vector tiles (OpenStreetMap data, OpenMapTiles schema).
// No account or key is needed. Tiles are only requested when the app asks (while live), at most 4 at a time,
// and are kept in memory for drawing; nothing is downloaded ahead.
const TileMap=(()=>{
const TILEJSON='https://tiles.openfreemap.org/planet',MAXZ=14,PARALLEL=4,KEEP=40,RETRY=30000;
const WANT=new Set(['landcover','park','water','waterway','building','transportation']);
const MAJOR=new Set(['motorway','trunk','primary']),MID=new Set(['secondary','tertiary']),MINOR=new Set(['minor','service','busway','raceway']),PATH=new Set(['path','track','bridleway']),RAIL=new Set(['rail','transit']);
// Draw order and style: [path group, fill/stroke, colour token, line width in canvas px]
const STYLE=[['green','fill','--m-green'],['water','fill','--m-water'],['wwB','stroke','--m-water',7],['wwS','stroke','--m-water',3],['bldg','fill','--m-bldg'],
  ['rPath','stroke','--m-path',2.5],['rail','stroke','--m-rail',2.5],['rMin','stroke','--m-road',5],['rMid','stroke','--m-road2',8],['rMaj','stroke','--m-road3',11]];
let tmpl=null,tjBusy=false,tjFail=0,inflight=0,count=0,bytes=0,lastErr=null,gen=0,onload=()=>{};
const cache=new Map(); // "z/x/y" -> {st:'load'|'ok'|'err', P:{group:Path2D}, used, t}

// --- Minimal Mapbox Vector Tile (protobuf) decoder: only the layers and the "class"/"brunnel" tags we draw ---
function parse(buf){
  const b=new Uint8Array(buf),dv=new DataView(buf),td=new TextDecoder(),out={};let p=0;
  const vi=()=>{let r=0,s=1,c;do{c=b[p++];r+=(c&127)*s;s*=128}while(c&128);return r};
  const skip=w=>{if(w===0)vi();else if(w===1)p+=8;else if(w===2){const l=vi();p+=l}else if(w===5)p+=4;else throw new Error('bad tile')};
  const str=()=>{const l=vi(),s=td.decode(b.subarray(p,p+l));p+=l;return s};
  function value(s,e){p=s;let v=null;while(p<e){const k=vi(),f=k>>3;
    if(f===1)v=str();else if(f===2){v=dv.getFloat32(p,true);p+=4}else if(f===3){v=dv.getFloat64(p,true);p+=8}
    else if(f===4||f===5)v=vi();else if(f===6){const n=vi();v=n%2?-(n+1)/2:n/2}else if(f===7)v=!!vi();else skip(k&7)}return v}
  function feature(s,e,ci,bi,vals){p=s;let type=0,cls=null,br=null,geom=null;const tags=[];
    while(p<e){const k=vi(),f=k>>3;
      if(f===2){const l=vi(),end=p+l;while(p<end)tags.push(vi())}
      else if(f===3)type=vi();
      else if(f===4){const l=vi(),end=p+l;geom=[];while(p<end)geom.push(vi())}
      else skip(k&7)}
    for(let i=0;i<tags.length;i+=2){if(tags[i]===ci)cls=vals[tags[i+1]];else if(tags[i]===bi)br=vals[tags[i+1]]}
    return{type,cls,br,geom}}
  function layer(end){let name='',ext=4096;const keys=[],vr=[],fr=[];
    while(p<end){const k=vi(),f=k>>3;
      if(f===1)name=str();else if(f===2){const l=vi();fr.push([p,p+l]);p+=l}else if(f===3)keys.push(str());
      else if(f===4){const l=vi();vr.push([p,p+l]);p+=l}else if(f===5)ext=vi();else skip(k&7)}
    if(!WANT.has(name))return;
    const vals=vr.map(([s,e])=>value(s,e)),ci=keys.indexOf('class'),bi=keys.indexOf('brunnel');
    out[name]={ext,feats:fr.map(([s,e])=>feature(s,e,ci,bi,vals))}}
  while(p<b.length){const k=vi();if(k>>3===3&&(k&7)===2){const l=vi(),e=p+l;layer(e);p=e}else skip(k&7)}
  return out}

// Turn decoded layers into one Path2D per draw group, in 4096-unit tile coordinates.
function group(name,f){
  if(name==='water')return f.type===3&&'water';
  if(name==='park')return f.type===3&&'green';
  if(name==='landcover')return f.type===3&&(f.cls==='grass'||f.cls==='wood')&&'green';
  if(name==='building')return f.type===3&&'bldg';
  if(name==='waterway')return f.type===2&&(f.cls==='river'||f.cls==='canal'?'wwB':'wwS');
  if(name==='transportation'){if(f.type!==2||f.br==='tunnel')return null;const c=f.cls;
    return MAJOR.has(c)?'rMaj':MID.has(c)?'rMid':MINOR.has(c)?'rMin':PATH.has(c)?'rPath':RAIL.has(c)?'rail':null}
  return null}
function build(layers){const P={};
  for(const name in layers){const L=layers[name],s=4096/L.ext;
    for(const f of L.feats){const g=f.geom&&group(name,f);if(!g)continue;const path=P[g]||(P[g]=new Path2D());
      let x=0,y=0,i=0;const G=f.geom;
      while(i<G.length){const c=G[i++],cmd=c&7,n=c>>3;if(cmd===7){path.closePath();continue}
        for(let j=0;j<n;j++){const zx=G[i++],zy=G[i++];x+=(zx>>>1)^-(zx&1);y+=(zy>>>1)^-(zy&1);cmd===1?path.moveTo(x*s,y*s):path.lineTo(x*s,y*s)}}}}
  return P}

// --- Web Mercator geometry ---
const mpp=(z,lat)=>156543.03392*Math.cos(lat*Math.PI/180)/2**z; // metres per world pixel (256-px tiles)
function view(lat,lon,sc,radius){ // sc: canvas px per metre; radius: map circle in canvas px
  const z=Math.max(0,Math.min(MAXZ,Math.round(Math.log2(sc*156543.03392*Math.cos(lat*Math.PI/180)/2))-2));
  const n=256*2**z,k=sc*mpp(z,lat),r=lat*Math.PI/180;
  const wx=(lon+180)/360*n,wy=(1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*n,R=radius/k,tiles=[];
  for(let ty=Math.floor((wy-R)/256);ty<=Math.floor((wy+R)/256);ty++)for(let tx=Math.floor((wx-R)/256);tx<=Math.floor((wx+R)/256);tx++)
    if(ty>=0&&ty<2**z)tiles.push({key:z+'/'+tx+'/'+ty,z,x:tx,y:ty});
  // Lines get thinner in zoomed-out views (bike, car) so the street network doesn't turn into thick bands
  const lw=Math.min(1,Math.max(.45,Math.sqrt(sc/1.4)));
  return{z,k,wx,wy,radius,tiles,lw}}

// --- Loading (call only while live) ---
function ensure(v){
  if(!tmpl){if(!tjBusy&&Date.now()-tjFail>RETRY){tjBusy=true;const g=gen;
    fetch(TILEJSON).then(r=>r.ok?r.json():Promise.reject(new Error('HTTP '+r.status))).then(j=>{if(g===gen){tmpl=j.tiles[0];lastErr=null}})
    .catch(e=>{tjFail=Date.now();lastErr=e.message}).finally(()=>{tjBusy=false;onload()})}return}
  for(const t of v.tiles){const c=cache.get(t.key);
    if(c&&(c.st!=='err'||Date.now()-c.t<RETRY))continue;
    if(inflight>=PARALLEL)break;
    const g=gen;cache.set(t.key,{st:'load'});inflight++;
    fetch(tmpl.replace('{z}',t.z).replace('{x}',t.x).replace('{y}',t.y)).then(r=>r.ok?r.arrayBuffer():Promise.reject(new Error('HTTP '+r.status)))
    .then(buf=>{if(g!==gen)return;cache.set(t.key,{st:'ok',P:build(parse(buf)),used:Date.now()});count++;bytes+=buf.byteLength;lastErr=null;evict(v)})
    .catch(e=>{if(g===gen){cache.set(t.key,{st:'err',t:Date.now()});lastErr=e.message}})
    .finally(()=>{if(g===gen)inflight--;onload()})}}
function evict(v){if(cache.size<=KEEP)return;const keep=new Set(v.tiles.map(t=>t.key));
  [...cache].filter(([k,c])=>c.st==='ok'&&!keep.has(k)).sort((a,b)=>a[1].used-b[1].used).slice(0,cache.size-KEEP).forEach(([k])=>cache.delete(k))}

// --- Drawing: into a context already translated to the radar centre; rot = degrees the radar is turned ---
function draw(x,v,rot,color){const ready=v.tiles.map(t=>[t,cache.get(t.key)]).filter(([,c])=>c&&c.st==='ok');if(!ready.length)return false;
  x.save();x.beginPath();x.arc(0,0,v.radius,0,7);x.clip();x.fillStyle=color('--m-land');x.fill();
  x.rotate(-rot*Math.PI/180);x.lineCap='round';x.lineJoin='round';
  const s=v.k*256/4096;
  for(const [g,mode,tok,w] of STYLE){const col=color(tok);
    for(const [t,c] of ready){const P=c.P[g];if(!P)continue;c.used=Date.now();
      x.save();x.translate((t.x*256-v.wx)*v.k,(t.y*256-v.wy)*v.k);x.scale(s,s);
      if(mode==='fill'){x.fillStyle=col;x.fill(P)}else{x.strokeStyle=col;x.lineWidth=w*v.lw/s;x.stroke(P)}
      x.restore()}}
  x.restore();return true}

return{view,ensure,draw,parse,
  stats:()=>({count,bytes,err:lastErr}),
  clear(){gen++;cache.clear();inflight=0;count=0;bytes=0;lastErr=null},
  onLoad(f){onload=f}};
})();
