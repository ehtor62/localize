// Sorts places into a few categories using Wikidata ("instance of" and its parent classes). No account or key is needed.
// Step 1 asks for the types of each place ("stone bridge"), step 2 which category each type belongs to ("Sights & monuments").
// Both answers are remembered on the device, so known places and types are not asked for again.
const Kinds=(()=>{
// In order of precedence: a place that matches several categories gets the first one (a museum in a former church is a museum).
// roots: Wikidata classes; everything below them in Wikidata's class tree counts too.
const LIST=[
  {k:'museum',icon:'🏛️',label:'Museums & culture',roots:'Q33506 Q7075 Q1007870 Q1329623 Q166118 Q3325736 Q1497649'},
  {k:'theatre',icon:'🎭',label:'Theatres & cinemas',roots:'Q24354 Q153562 Q1060829 Q41253 Q742421'},
  {k:'faith',icon:'⛪',label:'Churches & religion',roots:'Q1370598 Q44613 Q39614 Q1128397 Q160742'},
  {k:'sight',icon:'🏰',label:'Sights & monuments',roots:'Q12280 Q12518 Q23413 Q16560 Q4989906 Q483453 Q82117 Q16748868 Q57821 Q109607 Q839954 Q543654 Q860861 Q5003624 Q44494 Q39715 Q570116'},
  {k:'nature',icon:'🌳',label:'Parks, nature & water',roots:'Q22698 Q1107656 Q15324 Q355304 Q8502 Q54050 Q473972 Q6017969 Q43501 Q23442 Q4421 Q39816'},
  {k:'street',icon:'🛣️',label:'Streets & squares',roots:'Q79007 Q174782 Q1251403 Q12511'},
  {k:'transport',icon:'🚉',label:'Stations & transport',roots:'Q12819564 Q55488 Q548662 Q953806 Q2175765 Q928830 Q1248784 Q44782'},
  {k:'public',icon:'🎓',label:'Schools & institutions',roots:'Q2385804 Q3914 Q3918 Q19844914 Q16917 Q327333 Q1137809 Q3917681'},
  {k:'stay',icon:'🏨',label:'Hotels, food & business',roots:'Q27686 Q11707 Q30022 Q187456 Q11315 Q131734 Q622425 Q655686 Q4830453'},
  {k:'area',icon:'🏘️',label:'Towns & districts',roots:'Q56061 Q486972 Q123705 Q2983893'},
  {k:'building',icon:'🏠',label:'Other buildings',roots:'Q41176 Q811979'},
  {k:'other',icon:'📍',label:'Everything else',roots:''}];
const BY=Object.fromEntries(LIST.map(x=>[x.k,x])),RANK=Object.fromEntries(LIST.map((x,i)=>[x.k,i]));
const ROOT=Object.fromEntries(LIST.flatMap(x=>x.roots.split(' ').filter(Boolean).map(q=>[q,x.k])));
const KEY='nearby.types',SIG=Object.keys(ROOT).join()+LIST.map(x=>x.k).join(); // a changed grouping discards the remembered types
const types=new Map(),places=new Map(); // Wikidata class -> category key; "language:title" -> category key
try{const s=JSON.parse(localStorage.getItem(KEY));if(s&&s.sig===SIG){for(const [c,k] of s.types)types.set(c,k);for(const [n,k] of s.places)places.set(n,k)}}catch(e){}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify({sig:SIG,types:[...types].slice(-3000),places:[...places].slice(-5000)}))}catch(e){}};

const better=(a,b)=>a==null||RANK[b]<RANK[a]?b:a;
const lit=s=>'"'+s.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
const qid=b=>b.value.split('/').pop();
async function sparql(query){const ac=new AbortController(),to=setTimeout(()=>ac.abort(),30000);
  try{const r=await fetch('https://query.wikidata.org/sparql',{method:'POST',signal:ac.signal,headers:{Accept:'application/sparql-results+json'},body:new URLSearchParams({query})});
    if(!r.ok){const e=new Error('HTTP '+r.status);if(r.status===429)e.wait=(+r.headers.get('retry-after')||120)*1000;throw e}
    return(await r.json()).results.bindings}
  catch(e){throw e.name==='AbortError'?new Error('timed out'):e}finally{clearTimeout(to)}}

// names: article titles of one Wikipedia edition -> Map title -> category key ('other' if Wikidata has nothing that fits)
// Throws when Wikidata can't be reached; error.wait is how many ms it asked us to stay away, if it did.
async function classify(lang,all){const of=new Map(),names=all.filter(n=>!places.has(lang+':'+n));
  for(let i=0;i<names.length;i+=250)
    for(const b of await sparql(`SELECT ?n ?c WHERE { VALUES ?n { ${names.slice(i,i+250).map(n=>lit(n)+'@'+lang).join(' ')} } ?a schema:name ?n; schema:isPartOf <https://${lang}.wikipedia.org/>; schema:about ?i. ?i wdt:P31 ?c. }`)){
      const n=b.n.value;if(!of.has(n))of.set(n,new Set());of.get(n).add(qid(b.c))}
  const ask=[...new Set([...of.values()].flatMap(s=>[...s]))].filter(c=>/^Q\d+$/.test(c)&&!types.has(c));
  for(let i=0;i<ask.length;i+=150){const part=ask.slice(i,i+150),got={};
    for(const b of await sparql(`SELECT ?c ?r WHERE { hint:Query hint:optimizer "None". VALUES ?c { ${part.map(c=>'wd:'+c).join(' ')} } ?c wdt:P279* ?r. hint:Prior hint:gearing "forward". FILTER(?r IN (${Object.keys(ROOT).map(q=>'wd:'+q).join(',')})) }`)){
      const c=qid(b.c);got[c]=better(got[c],ROOT[qid(b.r)])}
    for(const c of part)types.set(c,got[c]||'other');
    save()}
  for(const n of names){let k=null;for(const c of of.get(n)||[])k=better(k,types.get(c)||'other');places.set(lang+':'+n,k||'other')}
  if(names.length)save();
  return new Map(all.map(n=>[n,places.get(lang+':'+n)]))}
return{LIST,BY,classify}})();
