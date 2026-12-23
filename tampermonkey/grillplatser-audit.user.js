// ==UserScript==
// @name         Grillplatser.nu · Wikidata ↔ OSM Audit
// @namespace    https://github.com/salgo60/svenska-grillplatser
// @version      0.1.6
// @description  Granska Wikidata, Commons, OSM, vindskydd och SweTrails. Förhandsgranska QuickStatements.
// @match        https://grillplatser.nu/Grillplats/Visa/*
// @match        https://www.grillplatser.nu/Grillplats/Visa/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      swetrails.com
// @connect      query.wikidata.org
// @connect      www.wikidata.org
// @connect      commons.wikimedia.org
// @connect      overpass-api.de
// @connect      api.openstreetmap.org
// ==/UserScript==
(function () {
  'use strict';
  const VERSION = '0.1.6', EARTH = 6371008.8;
  const GP = 'https://grillplatser.nu/Grillplats/Visa/';
  const WD = 'https://www.wikidata.org/wiki/';
  const OSM = 'https://www.openstreetmap.org/';
  const C = { gp:'#c23818', sibling:'#b15f0d', wd:'#2757ba', exact:'#087b4b', candidate:'#b76800', conflict:'#a52c71', area:'#00838f', near:'#74904d', note:'#bd2222', closed:'#667085', road:'#787f89' };
  const rad = n => n * Math.PI / 180;
  const point = (lat, lon) => { if (lat == null || lon == null || String(lat).trim()==='' || String(lon).trim()==='') return null; const p={lat:Number(lat),lon:Number(lon)}; return Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180?p:null; };
  function slugFromURL(value) { if(typeof value!=='string'||!value.trim())return null; try { const u = new URL(value, GP), m = u.pathname.match(/^\/Grillplats\/Visa\/([^/]+)\/?$/i); return /^(www\.)?grillplatser\.nu$/i.test(u.hostname)&&m?decodeURIComponent(m[1]):null; } catch {return null;} }
  function normalizedID(value) { const s=String(value??'').trim(); return slugFromURL(s) || s; }
  function parseCoordinateText(s) { const m = String(s).match(/\b([NS])\s*(\d{1,2}[.,]\d+)\s*[,; ]*([EWÖV])\s*(\d{1,3}[.,]\d+)/i); if(!m)return null; return point(Number(m[2].replace(',','.'))*(m[1].toUpperCase()==='S'?-1:1),Number(m[4].replace(',','.'))*(/[WV]/i.test(m[3])?-1:1)); }
  function pagePoint(doc) {
    // Akalla: a[href="/Karta/Akalla-gard-grillplats-vaster"] text N 59.411757 E 17.913068.
    for (const a of doc.querySelectorAll('a[href]')) { const p = parseCoordinateText(a.textContent); if(p && /\/Karta\//i.test(a.getAttribute('href')||''))return {...p, source:'Grillplatser.nu (koordinatlänk)'}; }
    const lat=doc.querySelector('meta[property="place:location:latitude"]')?.content, lon=doc.querySelector('meta[property="place:location:longitude"]')?.content;
    const p=point(lat,lon); if(p)return {...p,source:'Grillplatser.nu (metadata)'};
    return null;
  }
  function nearbyRefs(doc,slug,r){
    const found=new Map();for(const a of doc.querySelectorAll('a[href]')){const ref=slugFromURL(a.href);if(!ref||ref===slug)continue;let n=a,metres=null;for(let i=0;i<5&&n;i++,n=n.parentElement){const other=[...n.querySelectorAll('a[href]')].map(x=>slugFromURL(x.href)).filter(Boolean);if(other.some(x=>x!==ref))break;const m=n.textContent.match(/(\d+(?:[.,]\d+)?)\s*(km|m)\s+bort/i);if(m){metres=Number(m[1].replace(',','.'))*(m[2].toLowerCase()==='km'?1000:1);break;}}if(metres!==null&&metres<=r+50&&!found.has(ref))found.set(ref,{ref,url:GP+encodeURIComponent(ref),title:a.textContent.trim()||ref,metres});}return [...found.values()].sort((a,b)=>a.metres-b.metres).slice(0,3);
  }
  async function fetchNearby(doc,slug,p,r){const refs=nearbyRefs(doc,slug,r);return Promise.all(refs.map(async x=>{try{const u=new URL(GP+encodeURIComponent(x.ref));u.hostname=location.hostname;const response=await fetch(u.href,{credentials:'omit',signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error('HTTP '+response.status);const d=new DOMParser().parseFromString(await response.text(),'text/html');const pos=pagePoint(d);return {...x,title:d.querySelector('h1')?.textContent?.trim()||x.title,pos,d:distance(p,pos),problem:pos?null:'Koordinater saknas'};}catch(e){return {...x,pos:null,d:Infinity,problem:String(e.message||e)};}}));}
  function distance(a,b) { if(!a||!b)return Infinity; const dlat=rad(b.lat-a.lat),dlon=rad(b.lon-a.lon); const h=Math.sin(dlat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dlon/2)**2;return 2*EARTH*Math.asin(Math.sqrt(Math.min(1,h))); }
  function bbox(p,r) {const dy=r/EARTH*180/Math.PI, dx=dy/Math.max(.001,Math.cos(rad(p.lat)));return [Math.max(-180,p.lon-dx),Math.max(-90,p.lat-dy),Math.min(180,p.lon+dx),Math.min(90,p.lat+dy)];}
  const osmKey = e => `${e.type}/${e.id}`;
  const osmURL = e => OSM+osmKey(e);
  function uniqueElements(elements) {const by=new Map();for(const e of elements||[])if(e&&e.id&&e.type)by.set(osmKey(e),e);return [...by.values()];}
  function elementPoint(e) {const p=point(e.lat,e.lon)||point(e.center?.lat,e.center?.lon); if(p)return p; const g=(e.geometry||e.members?.flatMap(m=>m.geometry||[])||[]).filter(Boolean); if(g.length){ const lats=g.map(x=>x.lat),lons=g.map(x=>x.lon);return point((Math.min(...lats)+Math.max(...lats))/2,(Math.min(...lons)+Math.max(...lons))/2); }return null;}
  const fmtDist = n => Number.isFinite(n)?(n>=1000?`${(n/1000).toFixed(2)} km`:`${Math.round(n)} m`):'avstånd okänt';
  const qids = s => String(s||'').split(';').map(x=>x.trim()).filter(x=>/^Q[1-9]\d*$/.test(x));
  function classify(e, slug, exactQ) {
    const tags=e.tags||{}, refs=String(tags['ref:grillplatser.nu']||'').split(';').map(normalizedID).filter(Boolean), qs=qids(tags.wikidata);
    const hasRef=refs.includes(slug), hasQ=qs.some(q=>exactQ.includes(q));
    const badRef=refs.some(s=>s!==slug), badQ=exactQ.length>0&&qs.some(q=>!exactQ.includes(q));
    if(badRef||badQ)return {kind:'conflict',label:hasRef||hasQ?'Motstridiga ID:n':'Annat ID – separat kandidat'};
    if(hasRef&&hasQ)return {kind:'exact',label:'Exakt ref + Wikidata'};
    if(hasRef)return {kind:'exact',label:'Exakt ref:grillplatser.nu'};
    if(hasQ)return {kind:'exact',label:'Exakt Wikidata-QID'};
    return {kind:'candidate',label:'Endast geografisk kandidat'};
  }
  function wkt(s) {const m=String(s||'').match(/Point\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);return m?point(m[2],m[1]):null;}
  const literal = s => JSON.stringify(String(s));
  function wdQuery(slug,p,r) {
    const url=GP+encodeURIComponent(slug), values=[slug,url,'https://www.grillplatser.nu/Grillplats/Visa/'+encodeURIComponent(slug)];
    return `SELECT DISTINCT ?item ?itemLabel ?ref ?coord ?match ?osmNode ?osmWay ?osmRelation ?noteProperty ?noteURL ?sweID (EXISTS { ?item a wdno:P11693 } AS ?noNode) (EXISTS { ?item a wdno:P10689 } AS ?noWay) (EXISTS { ?item a wdno:P402 } AS ?noRelation) WHERE { { VALUES ?ref { ${values.map(literal).join(' ')} } ?item wdt:P14728 ?ref . BIND("exact" AS ?match) OPTIONAL {?item wdt:P625 ?coord .} } ${p?`UNION { SERVICE wikibase:around { ?item wdt:P625 ?coord . bd:serviceParam wikibase:center "Point(${p.lon} ${p.lat})"^^geo:wktLiteral ; wikibase:radius "${r/1000}" . } ?item wdt:P14728 ?ref . FILTER(?ref NOT IN (${values.map(literal).join(', ')})) BIND("near" AS ?match) }`:''} OPTIONAL { ?item wdt:P12428 ?sweID . FILTER(isLiteral(?sweID)) } OPTIONAL { ?item wdt:P11693 ?osmNode . } OPTIONAL { ?item wdt:P10689 ?osmWay . } OPTIONAL { ?item wdt:P402 ?osmRelation . } OPTIONAL {
      VALUES (?claim ?noteProperty) { (p:P11693 "P11693") (p:P10689 "P10689") (p:P402 "P402") }
      ?item ?claim ?statement .
      ?statement a wikibase:BestRank ; prov:wasDerivedFrom/pr:P854 ?noteURL .
      FILTER(CONTAINS(STR(?noteURL), "openstreetmap.org/note/"))
    } SERVICE wikibase:label { bd:serviceParam wikibase:language "sv,en,mul" . } }`;
  }
  function addNoteReference(item,b){
    const property=b.noteProperty?.value;
    if(!['P11693','P10689','P402'].includes(property))return;
    const id=/^https?:\/\/(?:www\.)?openstreetmap\.org\/note\/([1-9]\d*)\/?(?:[?#].*)?$/i.exec(b.noteURL?.value||'')?.[1];
    if(id&&!item.noteRefs.some(n=>n.id===id&&n.property===property))item.noteRefs.push({property,id});
  }
  function isUnknown(binding){
    return binding?.type==='bnode'||/^https?:\/\/www\.wikidata\.org\/\.well-known\/genid\//.test(binding?.value||'');
  }
  function osmStatus(item){
    return Object.entries(item.osmStates||{}).flatMap(([property,states])=>{
      const hasID=item.osmRefs.some(x=>x.property===property);
      if(!states.length&&hasID)return [];
      return [property+' · '+(states.join(' / ')||'uppgift saknas')];
    });
  }
  function parseWD(data,slug) {
    if(!Array.isArray(data?.results?.bindings))throw Error('Oväntat Wikidata-svar');
    const result=new Map();for(const b of data.results.bindings){const q=b.item?.value?.split('/').pop();if(!/^Q[1-9]\d*$/.test(q||''))continue;const ref=isUnknown(b.ref)?'':normalizedID(b.ref?.value);const old=result.get(q)||{q,label:b.itemLabel?.value||q,refs:[],points:[],osmRefs:[],osmStates:{},noteRefs:[],sweIDs:[],exact:false};if(ref&&!old.refs.includes(ref))old.refs.push(ref);const p=wkt(b.coord?.value);if(p&&!old.points.some(x=>x.lat===p.lat&&x.lon===p.lon))old.points.push(p);old.exact||=ref===slug;
      addNoteReference(old,b);
      const sid=stID(b.sweID?.value);
      if(sid&&!old.sweIDs.includes(sid))old.sweIDs.push(sid);
      for(const [field,type,property] of [['osmNode','node','P11693'],['osmWay','way','P10689'],['osmRelation','relation','P402']]){
        const states=old.osmStates[property]??=[];
        const mark=state=>{if(!states.includes(state))states.push(state);};
        if(['true','1'].includes(String(b['no'+field.slice(3)]?.value)))mark('inget värde');
        if(isUnknown(b[field])){mark('okänt värde');continue;}
        const id=String(b[field]?.value||'');
        if(id&&!/^[1-9]\d*$/.test(id))mark('ogiltigt ID');
        if(/^[1-9]\d*$/.test(id)&&!old.osmRefs.some(x=>x.type===type&&x.id===id))old.osmRefs.push({type,id,property});}result.set(q,old);}
    return [...result.values()].map(x=>({...x,conflict:x.refs.some(r=>r!==slug)&&x.exact}));
  }
  function wdLinkDescriptors(item){if(!/^Q[1-9]\d*$/.test(item?.q||''))return [];const q=item.q;const refs=(item.osmRefs||[]).filter(x=>['node','way','relation'].includes(x.type)&&/^[1-9]\d*$/.test(x.id));return [{kind:'wd',url:WD+q,label:q},...refs.map(x=>({kind:'osm',url:OSM+x.type+'/'+x.id,label:`WD/OSM ${x.type}/${x.id} · ej verifierat`,property:x.property})),...(item.noteRefs||[]).map(n=>({kind:'note',url:OSM+'note/'+n.id,label:n.property+' · källa OSM Note #'+n.id})),{kind:'lookup',url:'https://osm.wikidata.link/tagged/api/item/'+q,label:'WD/OSM-sökning · ej verifierat'}];}
  // Keep the small, local search independent of the worldwide exact-ID search.
  const POI_FILTERS=['["amenity"~"^(bbq|firepit)$"]','["leisure"="firepit"]','["fireplace"="yes"]','["bbq"="yes"]','["tourism"="picnic_site"]','["ref:grillplatser.nu"]'];
  function localPOIQuery(exactQ,p,r){const a=`(around:${r},${p.lat},${p.lon})`;return `[out:json][timeout:15];(${[...POI_FILTERS,...exactQ.filter(q=>/^Q[1-9]\d*$/.test(q)).map(q=>`["wikidata"=${literal(q)}]`)].map(f=>`nwr${f}${a};`).join('\n')});out body center;`;}
  function globalIDQuery(slug,exactQ){const urls=[slug,GP+encodeURIComponent(slug),'https://www.grillplatser.nu/Grillplats/Visa/'+encodeURIComponent(slug)];const filters=urls.map(v=>`nwr["ref:grillplatser.nu"=${literal(v)}];`);for(const q of exactQ.filter(q=>/^Q[1-9]\d*$/.test(q)))filters.push(`nwr["wikidata"=${literal(q)}];`);return `[out:json][timeout:20];(${filters.join('\n')});out body center;`;}
  // Retained as alias for the original test/documentation API.
  function poiQuery(slug,exactQ,p,r){return p?localPOIQuery(exactQ,p,r):globalIDQuery(slug,exactQ);}
  function taggedPOI(e,exactQ){const t=e.tags||{};return !!(t['ref:grillplatser.nu']||qids(t.wikidata).some(q=>exactQ.includes(q))||['bbq','firepit'].includes(t.amenity)||t.leisure==='firepit'||t.fireplace==='yes'||t.bbq==='yes'||t.tourism==='picnic_site');}
  function directMapPOIs(data,slug,exactQ,p,r){
    if(!Array.isArray(data?.elements))throw Error('Oväntat svar från OSM Map API');
    const nodes=new Map(data.elements.filter(e=>e.type==='node').map(e=>[e.id,e])),ways=new Map(data.elements.filter(e=>e.type==='way').map(e=>[e.id,e]));
    const wayGeometry=w=>(w?.nodes||[]).map(id=>nodes.get(id)).filter(Boolean).map(n=>({lat:n.lat,lon:n.lon}));
    const idRelevant=e=>String(e.tags?.['ref:grillplatser.nu']||'').split(';').map(normalizedID).includes(slug)||qids(e.tags?.wikidata).some(q=>exactQ.includes(q));
    return uniqueElements(data.elements.filter(e=>taggedPOI(e,exactQ)).map(e=>{if(e.type==='way')return {...e,geometry:wayGeometry(e)};if(e.type==='relation')return {...e,members:(e.members||[]).map(m=>m.type==='way'?{...m,geometry:wayGeometry(ways.get(m.ref))}:m.type==='node'?{...m,geometry:nodes.has(m.ref)?[nodes.get(m.ref)]:[]}:m)};return e;})).filter(e=>idRelevant(e)||distance(p,elementPoint(e))<=r||(!elementPoint(e)&&e.type!=='node'));
  }
  async function lookupOSM(slug,exactQ,p,r,{op=overpassPOI,map=directMapFetch}={}){
    const found=new Map(),diag=[];let localOK=false,globalOK=false,globalAttempted=false,directOK=false,opFailed=false;let scopedRadius=null;
    function add(list,source){for(const e of list){const key=osmKey(e),old=found.get(key);found.set(key,{...old,...e,auditSources:[...new Set([...(old?.auditSources||[]),source])]});}}
    const hasExact=()=>[...found.values()].some(e=>classify(e,slug,exactQ).kind==='exact');
    if(p){try{const list=await op(localPOIQuery(exactQ,p,r));add(list,'Overpass lokal');localOK=true;scopedRadius=r;diag.push(`Overpass lokal (${r} m): ${list.length} objekt`);}catch(e){opFailed=true;diag.push(`Overpass lokal: ${e.message||e}`);}}
    // One small authoritative bbox read if the index times out or misses the exact ID.
    if(p&&!hasExact()){const m=Math.min(r,500);try{const list=await map(slug,exactQ,p,m);add(list,'OSM Map API');directOK=true;scopedRadius=Math.max(scopedRadius||0,m);diag.push(`OSM Map API (${m} m): ${list.length} relevanta objekt`);}catch(e){diag.push(`OSM Map API: ${e.message||e}`);}}
    // If the local result contains the exact identifier there is no need to run an expensive world query.
    if(!hasExact()&&(!p||!opFailed)){globalAttempted=true;try{const list=await op(globalIDQuery(slug,exactQ));add(list,'Overpass global ID');globalOK=true;diag.push(`Overpass global ID: ${list.length} objekt`);}catch(e){diag.push(`Overpass global ID: ${e.message||e}`);}}
    else if(hasExact())diag.push('Exakt lokal ID-träff; global dubblettsökning ej utförd.');else if(opFailed)diag.push('Global Overpass-sökning hoppades över efter lokalt API-fel.');
    const ok=localOK||directOK||globalOK,partial=!!p&&scopedRadius!==r||(!hasExact()&&!globalOK);
    return {elements:[...found.values()],ok,partial,diag,scope:{localOK,directOK,globalOK,globalAttempted,scopedRadius}};
  }
  const AREA_FILTERS=['["boundary"~"^(protected_area|national_park)$"]','["leisure"~"^(nature_reserve|park|recreation_ground|garden)$"]','["landuse"~"^(forest|recreation_ground|grass|meadow)$"]','["natural"~"^(wood|scrub|grassland|water|wetland)$"]','["historic"="protected_area"]','["ref:NVRID"]'];
  function areaQuery(p,r){const a=`(around:${r},${p.lat},${p.lon})`;const filters=[];for(const f of AREA_FILTERS)for(const t of ['way','rel']){filters.push(`${t}${f}${a};`,`${t}(pivot.containing)${f};`);}filters.push(`way["highway"]${a};`);return `[out:json][timeout:40];is_in(${p.lat},${p.lon})->.containing;(${filters.join('\n')});out geom;`;}
  function readOSM(data){if(data?.remark)throw Error(data.remark.slice(0,200));if(!Array.isArray(data?.elements))throw Error('Oväntat Overpass-svar');return uniqueElements(data.elements);}
  function parseNotes(data,p,r){if(!Array.isArray(data?.features))throw Error('Oväntat Notes-svar');const notes=data.features.map(f=>{const [lon,lat]=f.geometry?.coordinates||[];const pos=point(lat,lon),props=f.properties||{},id=String(props.id||f.id||'');if(!pos||!/^\d+$/.test(id))return null;return {id,pos,d:distance(p,pos),status:props.status||'okänd',date:props.date_created||'',comments:Array.isArray(props.comments)?props.comments:[]};}).filter(n=>n&&n.d<=r).sort((a,b)=>a.d-b.d);return {notes,truncated:data.features.length>=100};}
  const eq=(a,b)=>a&&b&&Math.abs(a.lat-b.lat)<1e-8&&Math.abs(a.lon-b.lon)<1e-8;
  const cleanGeo=g=>Array.isArray(g)?g.map(x=>point(x?.lat,x?.lon)):[];
  function ringsFromSegments(segments){const queue=segments.filter(g=>g.length>=2&&g.every(Boolean)).map(g=>g.slice()),rings=[],lines=[];while(queue.length){let ring=queue.shift(),again=true;while(!eq(ring[0],ring.at(-1))&&again){again=false;for(let i=0;i<queue.length;i++){const a=queue[i];if(eq(ring.at(-1),a[0]))ring=ring.concat(a.slice(1));else if(eq(ring.at(-1),a.at(-1)))ring=ring.concat(a.slice(0,-1).reverse());else if(eq(ring[0],a.at(-1)))ring=a.slice(0,-1).concat(ring);else if(eq(ring[0],a[0]))ring=a.slice(1).reverse().concat(ring);else continue;queue.splice(i,1);again=true;break;}}if(ring.length>=4&&eq(ring[0],ring.at(-1)))rings.push(ring);else lines.push(ring);}return {rings,lines};}
  function shape(e){if(e.type==='way'){const g=cleanGeo(e.geometry);if(g.some(x=>!x))return {outer:[],inner:[],lines:[],incomplete:true};const r=ringsFromSegments([g]);return {outer:r.rings,inner:[],lines:r.lines,incomplete:!r.rings.length};}const m=e.members||[],outer=[],inner=[];let incomplete=!m.length;for(const x of m){if(x.type!=='way'){if(x.type==='relation'&&['outer','inner',''].includes(x.role))incomplete=true;continue;}if(!['outer','inner',''].includes(x.role))continue;const g=cleanGeo(x.geometry);if(g.length<2||g.some(y=>!y)){incomplete=true;continue;}(x.role==='inner'?inner:outer).push(g);}const o=ringsFromSegments(outer),i=ringsFromSegments(inner);return {outer:o.rings,inner:i.rings,lines:[...o.lines,...i.lines],incomplete:incomplete||!o.rings.length||!!o.lines.length||!!i.lines.length};}
  function segmentDistance(p,a,b){const x=q=>rad(q.lon-p.lon)*EARTH*Math.cos(rad(p.lat)),y=q=>rad(q.lat-p.lat)*EARTH;const ax=x(a),ay=y(a),bx=x(b),by=y(b),dx=bx-ax,dy=by-ay;const t=Math.max(0,Math.min(1,(-ax*dx-ay*dy)/(dx*dx+dy*dy||1)));return Math.hypot(ax+t*dx,ay+t*dy);}
  function ringState(p,ring){let inside=false;for(let i=1;i<ring.length;i++){const a=ring[i-1],b=ring[i];if(segmentDistance(p,a,b)<.5)return 'boundary';if((a.lat>p.lat)!==(b.lat>p.lat)&&p.lon<(b.lon-a.lon)*(p.lat-a.lat)/(b.lat-a.lat)+a.lon)inside=!inside;}return inside?'inside':'outside';}
  function locationInShape(p,s){if(s.incomplete)return 'unknown';if([...s.outer,...s.inner].some(r=>ringState(p,r)==='boundary'))return 'boundary';return s.outer.some(o=>ringState(p,o)==='inside'&&!s.inner.some(i=>ringState(i[0],o)!=='outside'&&ringState(p,i)==='inside'))?'inside':'outside';}
  function boundaryDistance(p,s){let d=Infinity;for(const r of [...s.outer,...s.inner,...s.lines])for(let i=1;i<r.length;i++)d=Math.min(d,segmentDistance(p,r[i-1],r[i]));return d;}
  function parseAreas(elements,p,r){const areas=[],roads=[];for(const e of elements){if(e.tags?.highway){const g=cleanGeo(e.geometry);if(g.length>1&&g.every(Boolean))roads.push({e,g});continue;}const s=shape(e),state=locationInShape(p,s),d=boundaryDistance(p,s);if(state==='inside'||state==='boundary'||state==='unknown'||d<=r)areas.push({e,s,state,d});}const rank={inside:0,boundary:1,outside:2,unknown:3};areas.sort((a,b)=>rank[a.state]-rank[b.state]||a.d-b.d);return {areas,roads};}
  const requestLog=[];
  let showLog=()=>{};
  function logRequest(message){
    requestLog.unshift(new Date().toISOString().slice(11,19)+' UTC · '+message);
    if(requestLog.length>100)requestLog.pop();
    showLog();
  }
  async function requestJSON(url,{method='GET',data=null,timeout=45000,headers={},label=''}={}){
    const u=new URL(url);
    const target=[u.hostname,label||u.pathname.split('/').pop(),method].join(' · ');
    const limit=['overpass-api.de','api.openstreetmap.org'].includes(u.hostname)?2:1;
    for(let i=1;i<=limit;i++){
      const tag=target+' · försök '+i+'/'+limit;
      const start=Date.now();
      logRequest(tag);
      let status=0, retry=false;
      try{
        const response=await new Promise((resolve,reject)=>GM_xmlhttpRequest({
          url,method,data,anonymous:true,timeout,headers:{Accept:'application/json',...headers},
          onload:resolve,onerror:()=>reject(Error('Nätverksfel')),
          ontimeout:()=>reject(Error('Timeout')),onabort:()=>reject(Error('Avbruten'))
        }));
        status=response.status;
        retry=[408,502,503,504].includes(status)&&!/^retry-after:/im.test(response.responseHeaders||'');
        if(!(status>=200&&status<300))throw Error('HTTP '+status+(status===429?' – rate limit':''));
        let result;
        try{result=JSON.parse(response.responseText);}catch{throw Error('Ogiltig JSON');}
        logRequest(tag+' · HTTP '+status+' · '+(Date.now()-start)+' ms'+(result?.remark?' · Overpass-anmärkning':''));
        return result;
      }catch(e){
        const again=i<limit&&(retry||e.message==='Nätverksfel');
        logRequest(tag+' · '+(status>=200&&status<300?'HTTP '+status+' · ':'')+e.message+' · '+(Date.now()-start)+' ms · '+(again?'nytt försök om 2 s':'inga fler automatiska försök'));
        if(!again)throw e;
        await new Promise(done=>setTimeout(done,2000));
      }
    }
  }
  const overpass=q=>requestJSON('https://overpass-api.de/api/interpreter',{label:'ytor',method:'POST',data:'data='+encodeURIComponent(q),headers:{'Content-Type':'application/x-www-form-urlencoded'},timeout:50000}).then(readOSM);
  const overpassPOI=q=>requestJSON('https://overpass-api.de/api/interpreter?data='+encodeURIComponent(q),{timeout:27000,label:q.includes('(around:')?'lokal':'global ID'}).then(readOSM);
  const directMapFetch=(slug,qs,p,r)=>requestJSON('https://api.openstreetmap.org/api/0.6/map.json?bbox='+bbox(p,r).join(','),{timeout:22000}).then(d=>directMapPOIs(d,slug,qs,p,r));
  const wdSearch=(s,p,r)=>requestJSON('https://query.wikidata.org/sparql?format=json&query='+encodeURIComponent(wdQuery(s,p,r)),{headers:{Accept:'application/sparql-results+json'}}).then(d=>parseWD(d,s));
  const notesSearch=(p,r)=>requestJSON('https://api.openstreetmap.org/api/0.6/notes.json?bbox='+bbox(p,r).join(',')+'&limit=100&closed=-1').then(d=>parseNotes(d,p,r));
  function checkReturn(e,slug,item){
    const t=e.tags||{};
    const split=(key,fn)=>String(t[key]||'').split(';').map(v=>v.trim()).filter(Boolean).map(fn);
    const refs=split('ref:grillplatser.nu',normalizedID),qs=split('wikidata',s=>s),st=split('ref:swetrails',stID);
    const compare=(values,expected)=>!values.length?'saknas':values.every(x=>x===expected)?'OK':'konflikt';
    const gp=compare(refs,slug),wd=compare(qs,item.q);
    const swe=item.sweIDs.length&&st.length?(st.every(x=>item.sweIDs.includes(x))&&item.sweIDs.every(x=>st.includes(x))?'samma ID':'olika ID'):'';
    return {gp,wd,refs,qs,swe,st,complete:gp==='OK'&&wd==='OK'&&!item.conflict};
  }
  async function fetchReturn(ref,slug,item,get=requestJSON){
    const data=await get('https://api.openstreetmap.org/api/0.6/'+osmKey(ref)+'.json',{label:'rundtur '+osmKey(ref),timeout:18000});
    const e=readOSM(data).find(x=>osmKey(x)===osmKey(ref));
    if(!e)throw Error('Begärt OSM-objekt saknas i svaret');
    return checkReturn(e,slug,item);
  }
  const shelterTypes={
    Q1797440:'Vindskydd',Q96357537:'Vindskydd med brädgolv',Q96391237:'Vindskydd med bänk',
    Q96357520:'Slogbod',Q96310233:'Vindskydd med täckt framsida',
    Q96650551:'Lägerplats med skydd',Q96620652:'Lägerplats med skydd',Q96650754:'Lägerplats med skydd'
  };
  const shelterTags={lean_to:'Vindskydd',picnic_shelter:'Rasttak',weather_shelter:'Väderskydd'};
  function shelterQuery(p,r){
    return `SELECT DISTINCT ?item ?itemLabel ?coord ?type ?st WHERE {
      SERVICE wikibase:around { ?item wdt:P625 ?coord .
        bd:serviceParam wikibase:center "Point(${p.lon} ${p.lat})"^^geo:wktLiteral ; wikibase:radius "${r/1000}" . }
      ?item wdt:P31 ?type .
      VALUES ?type { ${Object.keys(shelterTypes).map(q=>'wd:'+q).join(' ')} }
      OPTIONAL { ?item wdt:P12428 ?st . FILTER(isLiteral(?st)) }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "sv,en" . }
    }`;
  }
  function stID(raw){
    let id=String(raw||'').trim().replace(/^(?:https?:\/\/(?:www\.)?swetrails\.com\/)?(?:sv\/)?(?:map\/)?poi\//i,'');
    try{id=decodeURIComponent(id);}catch{return '';}
    return !id||/[/?#\\;]/.test(id)||/^\.{1,2}$/.test(id)?'':id.normalize('NFC');
  }
  function shelterWD(data){
    const rows=data?.results?.bindings;
    if(!Array.isArray(rows))throw Error('Oväntat Wikidata-svar');
    const items=new Map();
    for(const b of rows){
      const id=b.item?.value?.split('/').pop(),type=b.type?.value?.split('/').pop(),pos=wkt(b.coord?.value);
      if(!/^Q[1-9]\d*$/.test(id)||!pos||!Object.hasOwn(shelterTypes,type))continue;
      if(!items.has(id))items.set(id,{id,pos,url:WD+id,title:b.itemLabel?.value||id,types:[],st:[]});
      const item=items.get(id),st=stID(b.st?.value);
      if(st&&!item.st.includes(st))item.st.push(st);
      if(!item.types.includes(shelterTypes[type]))item.types.push(shelterTypes[type]);
    }
    return [...items.values()];
  }
  function shelterOSM(data){
    return readOSM(data).flatMap(e=>{
      const t=e.tags||{},pos=elementPoint(e);
      if(t.amenity!=='shelter'||!Object.hasOwn(shelterTags,t.shelter_type)||!pos)return [];
      return [{id:osmKey(e),url:osmURL(e),pos,title:t.name||osmKey(e),types:[shelterTags[t.shelter_type],t.shelter_type],
        st:(t['ref:swetrails']||'').split(';').map(stID).filter(Boolean)}];
    });
  }
  function sweItem(x){
    if(!Array.isArray(x?.type)||x.type.includes('NotExisting'))return null;
    const types=[];
    if(x.type.includes('ShelterWind'))types.push('Vindskydd');
    if(x.type.includes('Firepit'))types.push('Eldstad/grillplats');
    const id=stID(x.urlId),pos=point(x.latitude,x.longitude);
    if(!types.length||!id||!pos)return null;
    return {id,pos,title:x.title||id,types,st:[id],url:'https://swetrails.com/sv/map/poi/'+encodeURIComponent(id)};
  }
  function inRadius(items,p,r){
    return items.map(x=>({...x,d:distance(p,x.pos)})).filter(x=>x.d<=r).sort((a,b)=>a.d-b.d);
  }
  async function sweIndex(active,progress,get=requestJSON,wait=()=>new Promise(done=>setTimeout(done,500))){
    const key='swe-poi-v1';
    let cache;
    try{cache=GM_getValue(key,null);}catch{}
    if(Array.isArray(cache?.items)&&Date.now()-cache.time<7*86400000){
      progress('Sparade data '+new Date(cache.time).toISOString().slice(0,10));
      return cache.items;
    }
    const items=new Map();
    let pages=1;
    for(let page=0;page<pages;page++){
      if(page)await wait();
      if(!active())return null;
      progress('Hämtar sida '+(page+1)+(page?' av '+pages:'')+' · avmarkera för att stoppa');
      const data=await get('https://swetrails.com/api/poi/all?language=sv&pageSize=100&page='+page,{label:'SweTrails '+(page+1)});
      if(!active())return null;
      if(!Array.isArray(data?.items)||data.page!==page||!Number.isInteger(data.totalPages)||data.totalPages<1||data.totalPages>250||!data.items.length)
        throw Error('Ofullständigt SweTrails-svar');
      pages=data.totalPages;
      for(const x of data.items){const item=sweItem(x);if(item)items.set(item.id,item);}
    }
    if(!items.size)throw Error('Inga igenkända SweTrails-typer');
    const result=[...items.values()];
    try{GM_setValue(key,{time:Date.now(),items:result});progress('Ny hämtning · sparad i sju dagar');}
    catch{progress('Endast sparad på sidan');}
    return result;
  }
  const extraSources={
    wdShelter:{name:'Vindskydd · Wikidata',color:'#006c75',load:(p,r)=>requestJSON('https://query.wikidata.org/sparql?format=json&query='+encodeURIComponent(shelterQuery(p,r)),{label:'vindskydd',headers:{Accept:'application/sparql-results+json'}}).then(shelterWD)},
    osmShelter:{name:'Vindskydd · OSM',color:'#387438',load:(p,r)=>{
      const q=`[out:json][timeout:20];nwr["amenity"="shelter"]["shelter_type"~"^(lean_to|weather_shelter|picnic_shelter)$"](around:${r},${p.lat},${p.lon});out body center;`;
      return requestJSON('https://overpass-api.de/api/interpreter?data='+encodeURIComponent(q),{label:'vindskydd'}).then(shelterOSM);
    }},
    swe:{name:'SweTrails · vindskydd och grillplatser',color:'#a23b76',load:(p,r,active,progress)=>sweIndex(active,progress)}
  };
  // Exposed only for offline Node regression tests. No page globals are created.
  // Read only. The search index discovers files, MediaInfo verifies each link.
  const commons='https://commons.wikimedia.org/';
  const activeClaims=(claims,key)=>(claims[key]||[]).filter(s=>s.rank!=='deprecated');
  const values=(claims,key)=>activeClaims(claims,key).map(s=>s.mainsnak?.datavalue?.value).filter(v=>v!=null);
  function mediaCheck(entity,q){
    const data=entity?.statements||entity?.claims;
    if(!data||Array.isArray(data)||typeof data!=='object')return {};
    const claims=activeClaims(data,'P180');
    const ids=values(data,'P180').map(v=>v.id).filter(Boolean);
    const match=ids.includes(q);
    const date=values(data,'P571')[0],cam=values(data,'P1259')[0];
    const raw=date?.time?.match(/^\+(\d{4}-\d\d-\d\d)T/)?.[1];
    return {match:match?true:claims.length===ids.length?false:undefined,
      blocked:(data.P180||[]).some(s=>s.rank==='deprecated'&&s.mainsnak?.datavalue?.value?.id===q),
      date:raw&&date.precision>=9?raw.slice(0,date.precision>=11?10:date.precision===10?7:4):null,
      camera:cam&&point(cam.latitude,cam.longitude)};
  }
  function qsLine(file,q,hasP18){
    if(!/^M[1-9]\d*$/.test(file.mid)||!/^Q[1-9]\d*$/.test(q))return '';
    if(file.match===false&&!file.blocked&&file.sources.has('P18'))return [file.mid,'P180',q].join('\t');
    if(file.match===true&&hasP18===false&&/^File:[^"\\|\x00-\x1f]+$/u.test(file.title)&&!file.title.includes('||'))
      return [q,'P18',JSON.stringify(file.title.slice(5))].join('\t');
    return '';
  }
  async function loadCommons(q,slug,get=requestJSON,current=()=>true){
    if(!/^Q[1-9]\d*$/.test(q))throw Error('Ogiltigt Q-ID');
    const warnings=[],files=new Map(),api=async(host,params,label)=>{
      if(!current())throw Error('Avbruten');
      const url=new URL('w/api.php',host);
      for(const [k,v] of Object.entries({format:'json',formatversion:2,...params}))url.searchParams.set(k,v);
      const result=await get(url.href,{timeout:18000,label:q+' '+label});
      if(!result||result.error||result.errors)throw Error(result?.error?.info||'API-fel');
      if(result.warnings)warnings.push(label+' · API-varning, resultat kan vara ofullständigt');
      return result;
    };
    const wd=await api('https://www.wikidata.org/',{action:'wbgetentities',ids:q,props:'claims'},'Wikidata');
    const data=wd.entities?.[q]?.claims;
    if(!data||!values(data,'P14728').some(v=>normalizedID(v)===normalizedID(slug)))throw Error('P14728 kunde inte bekräftas på Wikidata. Uppdatera och kontrollera ID.');
    const photos=values(data,'P18').filter(v=>typeof v==='string');
    const cats=values(data,'P373').filter(v=>typeof v==='string');
    const hasP18=!!data.P18?.length;
    async function discover(source,params){
      try{
        const result=await api(commons,{action:'query',prop:'imageinfo',iiprop:'url|extmetadata',iiextmetadatafilter:'LicenseShortName',iiurlwidth:250,...params},source);
        if(result.continue)warnings.push(source+' · första sidan visas');
        if(!result.query?.pages&&!result.batchcomplete)throw Error('ofullständigt svar');
        for(const p of result.query?.pages||[]){
          if(!p.title?.startsWith('File:')||!Number.isSafeInteger(p.pageid)||p.pageid<1){warnings.push(source+' · fil kunde inte läsas');continue;}
          const mid='M'+p.pageid,info=p.imageinfo?.[0];
          if(!files.has(mid))files.set(mid,{mid,title:p.title,sources:new Set(),
            thumb:/^https:\/\/upload\.wikimedia\.org\//.test(info?.thumburl)?info.thumburl:null,
            license:info?.extmetadata?.LicenseShortName?.value});
          files.get(mid).sources.add(source);
        }
      }catch(e){warnings.push(source+' · '+e.message);}
    }
    if(photos.length>10||cats.length>1)warnings.push('Visar högst 10 P18 och första kategorin.');
    if(photos.length)await discover('P18',{titles:photos.slice(0,10).map(t=>'File:'+t).join('|'),redirects:1});
    await discover('P180-sökning',{generator:'search',gsrnamespace:6,gsrsearch:'haswbstatement:P180='+q,gsrlimit:20});
    if(cats.length)await discover('P373',{generator:'categorymembers',gcmtitle:'Category:'+cats[0],gcmtype:'file',gcmlimit:20});
    const list=[...files.values()];
    for(let i=0;i<list.length;i+=15){
      const batch=list.slice(i,i+15);
      try{
        const result=await api(commons,{action:'wbgetentities',ids:batch.map(f=>f.mid).join('|')},'MediaInfo');
        for(const f of batch){
          const entity=result.entities?.[f.mid];
          if(entity?.id===f.mid&&entity.missing==null)Object.assign(f,mediaCheck(entity,q));
          if(f.match==null)warnings.push(f.mid+' · P180 ej verifierat');
        }
      }catch(e){warnings.push('MediaInfo · '+e.message);}
    }
    return {list,warnings,hasP18,cats};
  }
  if(typeof module==='object'&&module.exports){module.exports={mediaCheck,loadCommons,qsLine,checkReturn,fetchReturn,sweItem,sweIndex,shelterOSM,shelterWD,shelterQuery,inRadius,stID,requestJSON,requestLog,osmStatus,point,slugFromURL,normalizedID,parseCoordinateText,pagePoint,nearbyRefs,distance,bbox,classify,parseWD,wdLinkDescriptors,wdQuery,poiQuery,localPOIQuery,globalIDQuery,directMapPOIs,lookupOSM,areaQuery,parseNotes,shape,ringState,locationInShape,boundaryDistance,parseAreas,readOSM};return;}
  if(typeof document==='undefined'||!slugFromURL(location.href))return;
  // Self-contained canvas map; overlays work even when the tile server or site CSP blocks tiles.
  const world=(p,z)=>{const n=256*2**z,lat=Math.max(-85.051129,Math.min(85.051129,p.lat));return {x:(p.lon+180)/360*n,y:(1-Math.asinh(Math.tan(rad(lat)))/Math.PI)/2*n};};
  const unworld=(x,y,z)=>{const n=256*2**z;return {lon:x/n*360-180,lat:Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI};};
  function el(tag,props={},...children){const n=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(v==null)continue;if(k==='class')n.className=v;else if(k==='text')n.textContent=v;else if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else n.setAttribute(k,String(v));}for(const c of children.flat())if(c!=null)n.append(c instanceof Node?c:document.createTextNode(String(c)));return n;}
  const link=(url,label)=>el('a',{href:url,target:'_blank',rel:'noopener noreferrer'},label);
  function makeMap(container){
    const canvas=el('canvas',{'aria-label':'Karta över grillplats, kandidater, ytor och OSM Notes. Dra för att panorera.',tabindex:0});const context=canvas.getContext('2d');const status=el('span',{class:'tile-status'},'');const controls=el('div',{class:'map-controls'});let center=null,zoom=17,model=null,drag=null,tiles=new Map(),pending=false,base=true;
    const layers={gp:true,wd:true,osm:true,area:true,roads:true,notes:true};
    const repaint=()=>{if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;draw();});}};
    function zoomBy(n){zoom=Math.max(11,Math.min(19,zoom+n));repaint();}
    controls.append(el('button',{type:'button',onclick:()=>zoomBy(1),'aria-label':'Zooma in'},'+'),el('button',{type:'button',onclick:()=>zoomBy(-1),'aria-label':'Zooma ut'},'−'),el('button',{type:'button',onclick:()=>{if(model?.p)setCenter(model.p,model.r);},'aria-label':'Centrera på grillplats'},'⌖'));
    const legend=el('div',{class:'legend'});for(const [key,name,color] of [['gp','Andra grillplatser.nu',C.sibling],['wd','Wikidata',C.wd],['osm','OSM-kandidater',C.exact],['area','Ytor',C.area],['roads','Vägar',C.road],['notes','Notes',C.note],['base','OSM-bakgrund','#64748b']]){const checkbox=el('input',{type:'checkbox',checked:'checked',onchange:e=>{if(key==='base')base=e.target.checked;else layers[key]=e.target.checked;repaint();}});const dot=el('span',{class:'dot',style:`background:${color}`});legend.append(el('label',{},checkbox,dot,name));}
    const frame=el('div',{class:'map-frame'},canvas,controls,el('div',{class:'attribution'},status,' ',link('https://www.openstreetmap.org/copyright','© OpenStreetMap contributors')));container.append(frame,legend);
    function setCenter(p,r){center=p;const mpp=2*Math.PI*6378137*Math.cos(rad(p.lat));const w=Math.min(canvas.clientWidth||480,canvas.clientHeight||320);zoom=Math.max(11,Math.min(19,Math.floor(Math.log2(mpp*w/(256*2.35*r)))));repaint();}
    function tile(z,x,y){const n=2**z;if(y<0||y>=n)return null;const tx=((x%n)+n)%n,key=`${z}/${tx}/${y}`;if(tiles.has(key))return tiles.get(key);if(tiles.size>=96)tiles.delete(tiles.keys().next().value);const img=new Image();const t={img,state:'loading'};tiles.set(key,t);img.onload=()=>{t.state='loaded';repaint();};img.onerror=()=>{t.state='failed';repaint();};img.referrerPolicy='strict-origin-when-cross-origin';img.src=`https://tile.openstreetmap.org/${key}.png`;return t;}
    function draw(){const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h||!context)return;const dpr=Math.min(window.devicePixelRatio||1,2);if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}const ctx=context;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);ctx.fillStyle='#e8eee8';ctx.fillRect(0,0,w,h);if(!center){ctx.fillStyle='#344054';ctx.font='14px system-ui';ctx.textAlign='center';ctx.fillText('Kartan visas när koordinater har hittats',w/2,h/2);return;}const c=world(center,zoom),left=c.x-w/2,top=c.y-h/2;const project=p=>{const a=world(p,zoom);return [a.x-left,a.y-top];};
      let failed=0,loaded=0;if(base){for(let x=Math.floor(left/256);x<=Math.floor((left+w)/256);x++)for(let y=Math.floor(top/256);y<=Math.floor((top+h)/256);y++){let t=tile(zoom,x,y);if(t?.state==='loaded'){ctx.drawImage(t.img,x*256-left,y*256-top,256,256);loaded++;}else if(t?.state==='failed')failed++;} }status.textContent=base&&failed&&!loaded?'Bakgrund ej tillgänglig · ':'';
      function line(g,close=false){if(!g.length)return;g.forEach((p,i)=>{const [x,y]=project(p);if(!i)ctx.moveTo(x,y);else ctx.lineTo(x,y);});if(close)ctx.closePath();}
      if(layers.area)for(const a of model?.areas||[]){ctx.beginPath();for(const r of [...a.s.outer,...a.s.inner])line(r,true);ctx.fillStyle=a.state==='inside'?'rgba(0,131,143,.18)':'rgba(116,144,77,.12)';ctx.fill('evenodd');ctx.strokeStyle=a.state==='inside'?C.area:C.near;ctx.lineWidth=2;ctx.stroke();if(a.s.lines.length){ctx.beginPath();for(const r of a.s.lines)line(r);ctx.setLineDash([6,5]);ctx.stroke();ctx.setLineDash([]);}}
      if(layers.roads)for(const road of model?.roads||[]){ctx.beginPath();line(road.g);ctx.strokeStyle='rgba(255,255,255,.75)';ctx.lineWidth=4;ctx.stroke();ctx.strokeStyle='rgba(70,80,91,.76)';ctx.lineWidth=1.6;ctx.stroke();}
      const p=model?.p;if(p){const [x,y]=project(p),mpp=2*Math.PI*6378137*Math.cos(rad(p.lat))/(256*2**zoom);ctx.beginPath();ctx.arc(x,y,model.r/mpp,0,2*Math.PI);ctx.setLineDash([5,4]);ctx.strokeStyle='rgba(194,56,24,.75)';ctx.lineWidth=1.5;ctx.stroke();ctx.setLineDash([]);}
      const marks=[];if(layers.gp)for(const item of model?.siblings||[])if(item.pos)marks.push({p:item.pos,color:C.sibling,label:item.title,shape:'square'});if(layers.wd)for(const item of model?.wd||[])for(const p of item.points)marks.push({p,color:item.exact?C.wd:C.conflict,label:item.q,shape:'square'});if(layers.osm)for(const o of model?.osm||[])if(o.pos)marks.push({p:o.pos,color:C[o.kind],label:`${o.e.type[0].toUpperCase()}${o.e.id}`,shape:'circle'});if(layers.notes)for(const n of model?.notes||[])marks.push({p:n.pos,color:n.status==='open'?C.note:C.closed,label:`#${n.id}`,shape:'diamond'});marks.push(...(model?.extraMarks||[]));if(p)marks.push({p,color:C.gp,label:'Grillplatser.nu',shape:'pin'});
      // Do not jitter coordinates: draw differently sized symbols and leader labels, so exact overlaps remain honest.
      const labelBoxes=[];for(const m of marks){const [x,y]=project(m.p);if(x<-10||y<-10||x>w+10||y>h+10)continue;ctx.strokeStyle='#fff';ctx.fillStyle=m.color;ctx.lineWidth=2;ctx.beginPath();if(m.shape==='square'){ctx.rect(x-7,y-7,14,14);}else if(m.shape==='diamond'){ctx.moveTo(x,y-7);ctx.lineTo(x+7,y);ctx.lineTo(x,y+7);ctx.lineTo(x-7,y);ctx.closePath();}else ctx.arc(x,y,m.shape==='pin'?5:9,0,2*Math.PI);ctx.fill();ctx.stroke();ctx.font='bold 11px system-ui';const tw=ctx.measureText(m.label).width;let yy=y-10;const lx=x+11;for(let i=0;i<5&&labelBoxes.some(b=>lx<b.x+b.w&&lx+tw>b.x&&yy-11<b.y+13&&yy>b.y);i++)yy+=14;if(lx+tw<w&&yy>11&&yy<h){labelBoxes.push({x:lx,y:yy-11,w:tw});ctx.fillStyle='rgba(255,255,255,.88)';ctx.fillRect(lx-2,yy-11,tw+4,14);ctx.fillStyle='#17212a';ctx.textAlign='left';ctx.fillText(m.label,lx,yy);}}
      const mpp=2*Math.PI*6378137*Math.cos(rad(center.lat))/(256*2**zoom),metres=[1000,500,200,100,50,20,10].find(n=>n/mpp<100)||10,px=metres/mpp;ctx.fillStyle='rgba(255,255,255,.85)';ctx.fillRect(9,h-42,px+12,27);ctx.strokeStyle='#27313c';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(15,h-21);ctx.lineTo(15+px,h-21);ctx.stroke();ctx.fillStyle='#27313c';ctx.font='11px system-ui';ctx.textAlign='left';ctx.fillText(`${metres} m`,15,h-27);
    }
    canvas.addEventListener('pointerdown',e=>{if(!center)return;drag={x:e.clientX,y:e.clientY,c:world(center,zoom)};canvas.setPointerCapture(e.pointerId);});canvas.addEventListener('pointermove',e=>{if(!drag)return;center=unworld(drag.c.x-e.clientX+drag.x,drag.c.y-e.clientY+drag.y,zoom);repaint();});for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,()=>{drag=null;});canvas.addEventListener('wheel',e=>{if(!center)return;e.preventDefault();zoomBy(e.deltaY<0?1:-1);},{passive:false});canvas.addEventListener('keydown',e=>{if(!center)return;const c=world(center,zoom),moves={ArrowLeft:[-60,0],ArrowRight:[60,0],ArrowUp:[0,-60],ArrowDown:[0,60]};if(moves[e.key]){e.preventDefault();center=unworld(c.x+moves[e.key][0],c.y+moves[e.key][1],zoom);repaint();}else if(e.key==='+'||e.key==='-'){e.preventDefault();zoomBy(e.key==='+'?1:-1);}});new ResizeObserver(repaint).observe(canvas);return {update(m,reset=false){model=m;if(reset&&m.p)setCenter(m.p,m.r);else repaint();},focus(p){if(p){center=p;zoom=Math.max(zoom,17);repaint();}},refresh:repaint};
  }
  const host=el('div',{id:'gp-link-audit-host'});document.body.append(host);const root=host.attachShadow({mode:'open'});const style=el('style',{},`
    :host{all:initial;font:14px/1.45 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#14251e;position:fixed;right:16px;bottom:16px;z-index:2147483645;}
    *{box-sizing:border-box} button,select,input{font:inherit;color:inherit} button{cursor:pointer;border:1px solid #c8d6ce;background:#fff;border-radius:7px;padding:7px 10px} button:hover{background:#edf5ee} button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,canvas:focus-visible{outline:2px solid #217246;outline-offset:2px} button:disabled{opacity:.5;cursor:wait} a{color:#1b5b9e;text-decoration:underline;overflow-wrap:anywhere} .launch{background:#164f38;color:#fff;border:0;box-shadow:0 3px 14px #0005;font-weight:650;padding:12px 16px}.launch:hover{background:#216747}.panel{display:none;width:min(760px,calc(100vw - 32px));max-height:calc(100dvh - 92px);margin-bottom:10px;background:#f7faf7;border:1px solid #d5e0d6;border-radius:14px;box-shadow:0 12px 40px #0004;overflow:auto;overscroll-behavior:contain}.panel.open{display:block}.header{position:sticky;top:0;z-index:2;background:#164f38;color:white;padding:13px 15px;display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.header h2{font-size:19px;line-height:1.2;margin:0 0 3px}.header p{font-size:12px;margin:0;color:#d9ebe0}.header button{background:transparent;color:#fff;border-color:#95b9a2;padding:3px 9px;font-size:18px}.body{padding:12px}.block{background:white;border:1px solid #dce5dc;border-radius:10px;padding:10px 12px;margin-bottom:10px}.block h3{margin:0 0 6px;font-size:15px}.muted{color:#52605b;font-size:12px}.form{display:flex;flex-wrap:wrap;gap:9px;align-items:end;margin:10px 0}.form label{display:flex;flex-direction:column;gap:3px;font-size:12px;color:#47534d}.form input,.form select{border:1px solid #b9c9bf;border-radius:6px;padding:7px;max-width:125px;background:#fff;font-size:14px}.primary{background:#164f38;color:white;border:0;font-weight:650}.primary:hover{background:#216747}.row{display:flex;align-items:center;justify-content:space-between;gap:12px}.wrap{flex-wrap:wrap}.name{font-weight:650}.status{border-radius:20px;padding:2px 8px;font-size:11px;white-space:nowrap;background:#edf2ed;color:#36523c}.status.error{background:#fce7e7;color:#9e2020}.status.loading{background:#fff0d6;color:#805000}.status.ok{background:#dff3e5;color:#165c38}.list{display:flex;flex-direction:column;gap:0}.item{padding:9px 0;border-top:1px solid #e6ece6;overflow-wrap:anywhere}.item:first-child{border-top:none}.item p{margin:3px 0;font-size:12px}.item .small{padding:3px 7px;font-size:12px;flex-shrink:0}.pill{font-size:11px;border-radius:5px;padding:2px 5px;background:#f0f3f0;color:#34443a;display:inline-block;margin:2px 3px 0 0}.pill.exact{color:#087b4b;background:#e2f5e9}.pill.candidate{color:#815400;background:#fff0d8}.pill.conflict{color:#852057;background:#f9e3f0}.pill.area{color:#00616b;background:#e0f4f4}.pill.note{color:#a72424;background:#fbe7e7}.map-frame{position:relative;overflow:hidden;border:1px solid #d2ded3;border-radius:8px;isolation:isolate}canvas{display:block;width:100%;height:330px;touch-action:none;cursor:grab}canvas:active{cursor:grabbing}.map-controls{position:absolute;top:8px;left:8px;display:flex;flex-direction:column;gap:3px}.map-controls button{height:32px;width:32px;padding:0;font-size:20px;box-shadow:0 1px 5px #0003}.attribution{font-size:10px;background:#fffd;position:absolute;right:0;bottom:0;padding:2px 4px}.legend{display:flex;flex-wrap:wrap;align-items:center;gap:7px 11px;margin-top:8px;font-size:11px}.legend label{display:inline-flex;align-items:center;gap:4px;cursor:pointer}.dot{display:inline-block;width:9px;height:9px;border-radius:50%}.legend input{margin:0}.headline{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px}.headline h3{margin:0}.summary{display:flex;flex-wrap:wrap;gap:5px}.smallprint{font-size:11px;color:#47534d;margin:8px 0 0}.comment{white-space:pre-wrap;max-height:8em;overflow:auto;background:#f8faf8;padding:5px;border-radius:5px}.noresult{color:#52605b;font-size:13px;margin:6px 0}.alert{background:#fff2df;border:1px solid #f1d8ae;padding:8px;border-radius:6px;margin:6px 0;color:#77470b}.danger{color:#9e2020}.footer{margin:0;font-size:11px;color:#52605b}.hidden{display:none!important}@media(max-width:500px){:host{right:7px;bottom:8px}.panel{width:calc(100vw - 14px);max-height:calc(100dvh - 70px)}.body{padding:7px}canvas{height:260px}.header h2{font-size:16px}}`);root.append(style);
  const slug=slugFromURL(location.href), title=document.querySelector('main h1,#main-content h1,h1')?.textContent?.trim()||slug;
  const sourcePoint=pagePoint(document), initial={p:sourcePoint,r:250,siblings:[],wd:[],osm:[],areas:[],roads:[],notes:[]};let model={...initial},run=0,started=false;
  const panel=el('section',{class:'panel','aria-label':'Grillplatsgranskning'}),launch=el('button',{class:'launch',type:'button','aria-expanded':'false'},`Granska grillplats · ${VERSION}`);
  const close=()=>{panel.classList.remove('open');launch.setAttribute('aria-expanded','false');};const header=el('div',{class:'header'},el('div',{},el('h2',{},title),el('p',{},'Grillplatser.nu → Wikidata ↔ OSM')),el('button',{type:'button',onclick:close,'aria-label':'Stäng granskning'},'×'));
  const body=el('div',{class:'body'}),coordText=el('div',{class:'muted'}),summary=el('div',{class:'summary','aria-live':'polite'});
  const lat=el('input',{type:'text',inputmode:'decimal',value:sourcePoint?.lat??'',placeholder:'59.411757','aria-label':'Latitud'}),lon=el('input',{type:'text',inputmode:'decimal',value:sourcePoint?.lon??'',placeholder:'17.913068','aria-label':'Longitud'}),radius=el('select',{'aria-label':'Sökradie'},...[100,250,500,1000].map(r=>el('option',{value:r,...(r===250?{selected:'selected'}:{})},`${r} m`)));
  const reload=el('button',{class:'primary',type:'button',onclick:()=>audit()},'Hämta / uppdatera');const useSource=el('button',{type:'button',onclick:()=>{lat.value=sourcePoint?.lat??'';lon.value=sourcePoint?.lon??'';audit();}},'Sidans position');if(!sourcePoint)useSource.disabled=true;
  const form=el('div',{class:'form'},el('label',{},'Latitud',lat),el('label',{},'Longitud',lon),el('label',{},'Sökradie',radius),reload,useSource);
  const sourceLinks=el('div',{class:'smallprint'},'ID: ',link(GP+encodeURIComponent(slug),slug),' · ',link(WD+'Property:P14728','P14728'),' · ',link('https://wiki.openstreetmap.org/wiki/Sv:Key:ref:grillplatser.nu','ref:grillplatser.nu'));
  const logBody=el('pre',{style:'white-space:pre-wrap;overflow-wrap:anywhere;max-height:210px;overflow:auto;font:12px monospace'});
  showLog=()=>{logBody.textContent=requestLog.join('\n');};
  sourceLinks.append(' · ',link('https://github.com/salgo60/svenska-grillplatser/issues/5','GitHub #5 · status och felrapport'),
    el('details',{},el('summary',{style:'cursor:pointer'},'Visa anropslogg (UTC)'),logBody));
  const siteAreas=[...document.querySelectorAll('a[href]')].filter(a=>{try{return new URL(a.href).hostname==='skyddadnatur.naturvardsverket.se'&&a.textContent.trim().length>0;}catch{return false;}});if(siteAreas.length)sourceLinks.append(el('p',{},'Skyddad natur enligt grillsidan: ',...siteAreas.slice(0,5).map(a=>link(a.href,a.textContent.trim().replace(/\s+/g,' ')))));
  const ident=el('div',{class:'block'},el('h3',{},'Grillplatsens identitet'),sourceLinks,form,coordText,summary);
  const mapWrap=el('div',{class:'block'},el('h3',{},'Kartjämförelse'));const map=makeMap(mapWrap);const mapCaption=el('p',{class:'smallprint'},'Röd punkt = vald grillplats. Brun fyrkant = annan grillplats på grillplatser.nu. Blå = Wikidata. Grön = OSM med matchande ID, orange = kandidat, lila = annat eller motstridigt ID. Streckad cirkel = sökradie. Ytor och väggeometri är hämtade från OSM.');mapWrap.append(mapCaption);
  const sections={};for(const [key,name] of [['siblings','Grillplatser.nu – andra poster nära'],['wd','Wikidata'],['commons','Wikimedia Commons'],['osm','OSM – identitet och kandidater'],['area','OSM – omgivande ytor'],['notes','OSM Notes']]){const status=el('span',{class:'status'},'Ej hämtat'),list=el('div',{class:'list'});sections[key]={status,list,block:el('div',{class:'block'},el('div',{class:'headline'},el('h3',{},name),status),list)};}
  const foot=el('p',{class:'footer'},`v${VERSION} · `,link('https://github.com/salgo60/svenska-grillplatser/issues/5','GitHub #5'),' · Läsning, inga automatiska ändringar. En matchande identifierare bevisar inte rätt koordinat eller fysisk grillplats. OSM-ytor är inte officiella föreskrifter.');
  body.append(ident,mapWrap,...Object.values(sections).map(s=>s.block),foot);panel.append(header,body);root.append(panel,launch);
  launch.addEventListener('click',()=>{if(panel.classList.contains('open'))return close();panel.classList.add('open');launch.setAttribute('aria-expanded','true');map.refresh();if(!started){started=true;audit();}});
  root.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
  const pill=(text,kind='')=>el('span',{class:`pill ${kind}`},text);
  const showOnMap=p=>p?el('button',{type:'button',class:'small',onclick:()=>{map.focus(p);mapWrap.scrollIntoView({block:'nearest',behavior:'smooth'});}},'Visa på karta'):null;
  const row=(heading,p,...other)=>el('div',{class:'item'},el('div',{class:'row'},el('div',{class:'name'},heading),showOnMap(p)),...other);
  const noteText=(text)=>el('div',{class:'noresult'},text);
  const extras=el('div',{class:'legend'}),extraList=el('div',{});
  mapWrap.append(extras,el('p',{class:'smallprint'},'Valfria lager inom sökradien. Första SweTrails-hämtningen läser alla sidor och sparar ett urval i sju dagar. Eldstad innebär inte att en grill finns.'),extraList);
  const controlsBySource={};
  for(const [key,src] of Object.entries(extraSources)){
    const input=el('input',{type:'checkbox',onchange:()=>refreshExtras()});
    controlsBySource[key]=input;
    extras.append(el('label',{},input,el('span',{class:'dot',style:'background:'+src.color}),src.name));
  }
  function refreshExtras(){
    const m=model;
    m.jobs??={};
    for(const [key,input] of Object.entries(controlsBySource)){
      if(!input.checked){delete m.jobs[key];continue;}
      if(m.jobs[key]||!m.p||reload.disabled)continue;
      const job=m.jobs[key]={items:[],busy:true,info:'Hämtar…'};
      const active=()=>model===m&&input.checked&&m.jobs[key]===job;
      const progress=s=>{if(active()){job.info=s;renderExtras();}};
      extraSources[key].load(m.p,m.r,active,progress).then(items=>{
        if(!active()||!items)return;
        job.items=inRadius(items,m.p,m.r);
        if(key!=='swe')job.info='';
      }).catch(e=>{if(active())job.error=e.message;}).finally(()=>{
        if(active()){job.busy=false;renderExtras();}
      });
    }
    renderExtras();
  }
  function renderExtras(){
    const records=[],blocks=[];
    for(const [key,input] of Object.entries(controlsBySource)){
      if(!input.checked)continue;
      const src=extraSources[key],j=model.jobs?.[key];
      const status=!j?(reload.disabled?'Väntar på grundkontroll':'Position saknas'):
        j.error?'Kunde inte kontrolleras · '+j.error:j.busy?j.info:j.items.length+' träffar '+j.info;
      blocks.push(el('h4',{},src.name+' · '+status));
      for(const x of j?.items||[]){
        const other=Object.entries(model.jobs).filter(([k,v])=>k!==key&&v.items.some(y=>y.st.some(id=>x.st.includes(id)))).map(([k])=>extraSources[k].name.split(' · ')[k==='swe'?0:1]);
        const label=x.types.join(' · ');
        records.push({p:x.pos,color:src.color,label:(key==='swe'?'ST ':key==='wdShelter'?'WD ':'OSM ')+x.types[0]+(key==='swe'&&x.types.length>1?' + eld':''),shape:'diamond'});
        blocks.push(row(link(x.url,x.title===x.id?x.id:x.title+' · '+x.id),x.pos,
          el('p',{},pill(label),pill(fmtDist(x.d)),other.length?pill('Samma SweTrails-ID · '+other.join(', ')):null),
          ...x.st.filter(()=>key!=='swe').map(id=>link('https://swetrails.com/sv/map/poi/'+encodeURIComponent(id),'SweTrails · '+id))));
      }
    }
    extraList.replaceChildren(...blocks);
    model.extraMarks=records;
    map.update(model);
  }
  function setStatus(k,text,kind=''){const s=sections[k];s.status.textContent=text;s.status.className=`status ${kind}`;}
  function setList(k,items){sections[k].list.replaceChildren(...items);}
  function error(k,e){setStatus(k,'Kunde inte kontrolleras','error');setList(k,[el('p',{class:'danger'},String(e?.message||e)),noteText('Prova Hämta / uppdatera senare. Ett API-fel betyder inte att objektet saknas.')]);}
  function stamp(k,n){setStatus(k,`${n} träff${n===1?'':'ar'} · ${new Date().toLocaleTimeString('sv-SE',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}`,'ok');}
  function wdSummaryLinks(item){return [...osmStatus(item).map(s=>pill(s)),...wdLinkDescriptors(item).map(d=>pill(link(d.url,d.label),d.kind==='wd'?(item.conflict?'conflict':'exact'):'candidate'))];}
  const paths=el('div',{});
  ident.append(el('details',{},el('summary',{style:'cursor:pointer'},'Länkade data · vem länkar till vem?'),paths,
    el('p',{class:'smallprint'},'Pilarna visar uppgifter i Wikidata och OSM. Närhet är inget ID-samband. Ett gemensamt ID innebär inte att originalwebbplatserna länkar tillbaka.')));
  const tours=el('div',{});
  ident.append(tours);
  function renderTours(){
    tours.replaceChildren();
    const exact=model.wd.filter(i=>i.exact);
    if(!model.wdOK)return;
    const hint=el('p',{class:'smallprint'},'Kontrollera om OSM länkar tillbaka till samma grillplats och Wikidata-objekt. Endast läsning.');
    tours.append(el('h4',{},'Testa rundtur · grillplatser.nu → Wikidata → OSM → grillplatser.nu'),hint);
    if(!exact.length)hint.textContent='Ingen exakt P14728-träff. Rundturen kan inte starta.';
    if(exact.length>1)hint.textContent='Flera QID:n har samma P14728. Granska varje kedja separat.';
    for(const i of exact){
      if(!i.osmRefs.length)tours.append(el('p',{},link(WD+i.q,i.q),' · Kedjan stannar vid Wikidata. Inget konkret OSM-ID i svaret.'));
      for(const ref of i.osmRefs){
        const result=el('div',{}),btn=el('button',{type:'button'},'Testa rundtur');
        const owner=model;
        btn.addEventListener('click',async()=>{
          btn.disabled=true;result.textContent='Läser OSM…';
          try{
            const v=await fetchReturn(ref,slug,i);
            if(model!==owner)return;
            const conflict=i.conflict||v.gp==='konflikt'||v.wd==='konflikt';
            const verdict=conflict?'Motstridiga ID:n':v.complete?'Båda returlänkarna stämmer':v.gp==='OK'?'Tillbaka till rätt grillplats · QID saknas':'Ofullständig rundtur';
            result.replaceChildren(pill(verdict,conflict?'conflict':v.complete?'exact':'candidate'),
              el('p',{},'ref:grillplatser.nu · '+v.gp+' · ',v.refs.length?v.refs.join(', '):'förväntat '+slug),
              el('p',{},'wikidata · '+v.wd+' · ',v.qs.length?v.qs.join(', '):'förväntat '+i.q),
              ...(v.swe?[el('p',{},'SweTrails P12428 ↔ ref:swetrails · '+v.swe+' · '+i.sweIDs.join(', ')+' ↔ '+v.st.join(', '))]:[]),
              el('p',{class:'smallprint'},'OSM läst '+new Date().toISOString()+' · ID-kontroll, ingen fysisk verifiering.'));
          }catch(e){result.textContent='Kunde inte kontrolleras · '+e.message;}
          finally{btn.disabled=false;}
        });
        tours.append(el('div',{class:'item'},link(GP+encodeURIComponent(slug),slug),' → ',link(WD+i.q,i.q),' → ',link(osmURL(ref),osmKey(ref)),' ',btn,result));
      }
    }
  }
  function renderPaths(){
    const lines=[];
    const sw=(id)=>link('https://swetrails.com/sv/map/poi/'+encodeURIComponent(id),'SweTrails · '+id);
    for(const i of model.wd.filter(i=>i.exact)){
      lines.push(el('p',{},link(WD+i.q,i.q),' → ',link(WD+'Property:P14728','P14728'),' → ',link(GP+encodeURIComponent(slug),slug)));
      for(const id of i.sweIDs)lines.push(el('p',{},link(WD+i.q,i.q),' → ',link(WD+'Property:P12428','P12428'),' → ',sw(id)));
    }
    for(const {e,kind} of model.osm.filter(x=>x.kind==='exact')){
      const tags=e.tags||{};
      const path=(key,dest)=>lines.push(el('p',{},link(osmURL(e),osmKey(e)),' → '+key+' → ',dest));
      if(tags['ref:grillplatser.nu']?.split(';').some(v=>normalizedID(v)===slug))path('ref:grillplatser.nu',link(GP+encodeURIComponent(slug),slug));
      for(const q of qids(tags.wikidata))path('wikidata',link(WD+q,q));
      for(const id of (tags['ref:swetrails']||'').split(';').map(stID).filter(Boolean))path('ref:swetrails',sw(id));
    }
    paths.replaceChildren(...(lines.length?lines:['Inga direkta länkar i hämtade resultat ännu.']));
  }
  function updateSummary(){renderPaths();const exactItems=model.wd.filter(i=>i.exact),exact=exactItems.length,osm=model.osm.filter(i=>i.kind==='exact').length,conflict=model.osm.filter(i=>i.kind==='conflict').length;summary.replaceChildren(...(model.wdOK?[pill(`WD ${exact} exakt`,exact?'exact':''),...exactItems.flatMap(wdSummaryLinks)]:[]),...(model.osmOK?[pill(`OSM ${osm} exakt`,osm?'exact':''),pill(`${model.osm.length-osm-conflict} geografiska kandidater`),...(conflict?[pill(`${conflict} annat / motstridigt ID`,'conflict')]:[])]:[]),...(model.areaOK?[pill(`${model.areas.filter(a=>a.state==='inside').length} innehållande ytor`,'area')]:[]),...(model.notesOK?[pill(`${model.notes.filter(n=>n.status==='open').length} öppna Notes`,'note')]:[]));}
  function renderSiblings(){setList('siblings',model.siblings.length?model.siblings.map(i=>row(link(i.url,i.title),i.pos,el('p',{},pill('Annat grillplats-ID','conflict'),pill(i.ref),pill(i.pos?fmtDist(i.d):`cirka ${i.metres} m enligt grillsidan`)),i.problem?el('p',{class:'danger'},i.problem):null)):[noteText('Inga andra poster i sidans lista Fler platser i närheten inom vald radie (avrundade avstånd).')]);const failed=model.siblings.filter(i=>i.problem).length;if(failed)setStatus('siblings',`${model.siblings.length} poster · ${failed} koordinatfel`,'error');else stamp('siblings',model.siblings.length);}
  function commonsView(item,result,box){
    const {list,warnings,hasP18,cats}=result,q=item.q;
    const checks=[],output=el('textarea',{readonly:'',rows:3,'aria-label':'QuickStatements för '+q,style:'width:100%;font:12px monospace'});
    const hint=el('span',{class:'smallprint','aria-live':'polite'});
    function refresh(){
      const lines=checks.filter(c=>c.input.checked).map(c=>c.line);
      output.value=lines.join('\n');
      output.hidden=!lines.length;
      hint.textContent=lines.length?' · '+lines.length+' valda · kopiera till '+(hasP18?'Wikimedia Commons':'Wikidata'):' · välj efter bildgranskning';
    }
    const parts=[el('div',{class:'name'},link(WD+q,q+' · '+item.label),' · '+list.length+' filer')];
    if(item.conflict)parts.push(noteText('Motstridiga ID. Förslag avstängda.'));
    for(const msg of warnings)parts.push(el('div',{class:'alert'},msg));
    if(cats.length)parts.push(link(commons+'wiki/Category:'+encodeURIComponent(cats[0]),'Öppna kategori · '+cats[0]));
    parts.push(el('div',{class:'smallprint'},link(commons+'wiki/Special:MediaSearch?type=image&search='+encodeURIComponent('haswbstatement:P180='+q),'Sök fler bilder på Commons'),' · Sökindex kan släpa efter.'));
    for(const file of list){
      const {mid,title,sources,match,camera,thumb}=file;
      const url=commons+'wiki/Special:Redirect/page/'+mid.slice(1);
      const ref=item.points.length===1?item.points[0]:model.p;
      const d=distance(camera,ref);
      const labels=[...sources].filter(s=>s!=='P180-sökning').map(s=>pill(s==='P373'?'Kategori':s,s==='P18'?'exact':''));
      labels.push(pill(match===true?'P180 ✓':match===false?'P180 saknar '+q:'P180 ej verifierat',match===true?'exact':'candidate'));
      if(match!==true&&!sources.has('P18'))labels.push(pill('Kandidat','candidate'));
      const card=row(link(url,mid+' · '+title.slice(5)),camera,
        el('div',{},...labels,' ',link(commons+'entity/'+mid+'.json','JSON')),
        el('p',{class:'muted'},[file.date||'Datum saknas',file.license||'Se licens på filsidan',
          Number.isFinite(d)?'Kamera → '+(item.points.length===1?'P625':'kartpunkt')+' '+(d<100?d.toFixed(1).replace('.',',')+' m':fmtDist(d)):'Kameraavstånd okänt'].join(' · ')));
      if(thumb){
        const preview=link(url,'');
        preview.append(el('img',{src:thumb,alt:title.slice(5),loading:'lazy',referrerpolicy:'no-referrer',style:'display:block;max-width:100%;max-height:150px;border-radius:6px;margin:6px 0'}));
        card.append(preview);
      }
      const line=!item.conflict&&qsLine(file,q,hasP18);
      if(line){
        const input=el('input',{type:hasP18?'checkbox':'radio',name:'gp-photo-'+q,onchange:refresh});
        checks.push({input,line});
        card.append(el('label',{},input,hasP18?' Jag har granskat motivet · föreslå P180 för '+q:' Föreslå som huvudbild (P18)'));
      }
      parts.push(card);
    }
    if(!list.length&&!warnings.length)parts.push(noteText('Inga bilder hittades i den här sökningen.'));
    if(checks.length){
      const copy=el('button',{type:'button',onclick:async()=>{
        if(!output.value)return;
        output.focus();output.select();
        try{await navigator.clipboard.writeText(output.value);hint.textContent=' · Kopierat';}
        catch{hint.textContent=' · Texten är markerad. Kopiera med ⌘C eller Ctrl+C.';}
      }},'Kopiera');
      refresh();
      parts.push(el('div',{class:'item'},link('https://quickstatements.toolforge.org/','QuickStatements · '+(hasP18?'Wikimedia Commons':'Wikidata')),hint,output,copy));
    }
    box.replaceChildren(...parts);
  }
  async function renderCommons(current){
    const items=model.wd.filter(i=>i.exact);
    if(!items.length){
      setStatus('commons',model.wdOK?'Ingen exakt P14728':'Wikidata ej tillgängligt');
      return;
    }
    const boxes=items.map(i=>el('div',{class:'item'},i.q+' · hämtar…'));
    setList('commons',boxes);
    let partial=false,total=0;
    for(const [index,item] of items.entries()){
      if(!current())return;
      try{
        const result=await loadCommons(item.q,slug,requestJSON,current);
        if(!current())return;
        commonsView(item,result,boxes[index]);
        total+=result.list.length;
        partial||=!!result.warnings.length;
      }catch(e){
        if(!current())return;
        boxes[index].replaceChildren(link(WD+item.q,item.q),noteText('Kontroll misslyckades · '+e.message));
        partial=true;
      }
    }
    if(current())setStatus('commons',total+' bildträffar'+(partial?' · ofullständig kontroll':''),partial?'error':'ok');
  }
  function renderWD(){const items=model.wd.slice().sort((a,b)=>Number(b.exact)-Number(a.exact)||distance(model.p,a.points[0])-distance(model.p,b.points[0]));setList('wd',items.length?items.map(i=>row(link(WD+i.q,i.q+' · '+i.label),i.points[0],el('p',{},pill(i.conflict?'Motstridiga P14728-värden':i.exact?'Exakt P14728':'Annat P14728 – separat kandidat',i.conflict||!i.exact?'conflict':'exact'),...i.refs.map(r=>pill(r))),el('p',{},...osmStatus(i).map(s=>pill(s)),...wdLinkDescriptors(i).filter(d=>d.kind!=='wd').map(d=>pill(link(d.url,d.label),'candidate'))),el('p',{class:'muted'},i.points.length?i.points.map(p=>`${p.lat.toFixed(6)}, ${p.lon.toFixed(6)} · ${fmtDist(distance(model.p,p))}`).join(' | '):'P625 saknas'))):[noteText('Ingen träff på P14728. Det bevisar inte att ett olänkat Wikidata-objekt saknas.')]);if(items.filter(x=>x.exact).length>1)sections.wd.list.prepend(el('p',{class:'alert'},'Flera Wikidata-objekt delar P14728. Kontrollera dubbletter manuellt.'));if(!items.some(x=>x.exact)&&items.length)sections.wd.list.prepend(el('p',{class:'alert'},'Ingen exakt P14728-träff. Närliggande Wikidata-objekt har andra grillplats-ID:n.'));stamp('wd',items.length);}
  function renderOSM(){const items=model.osm;setList('osm',items.length?items.map(i=>row(link(osmURL(i.e),osmKey(i.e)+(i.e.tags?.name?' · '+i.e.tags.name:'')),i.pos,el('p',{},pill(i.label,i.kind),pill(fmtDist(i.d)),...(i.e.auditSources||[]).map(x=>pill(x)),...(i.e.type!=='node'?[pill('OSM bbox-centrum (ungefärlig punkt)')]:[]),...(i.kind==='exact'&&i.d>model.r?[pill('ID-träff utanför sökradien','conflict')]:[])),el('p',{class:'muted'},Object.entries(i.e.tags||{}).filter(([k])=>['amenity','leisure','tourism','fireplace','ref:grillplatser.nu','wikidata','name'].includes(k)).map(([k,v])=>`${k}=${v}`).join(' · ')||'Relevanta taggar saknas'),...(qids(i.e.tags?.wikidata).length?[el('p',{},...qids(i.e.tags.wikidata).map(q=>link(WD+q,q+' ')))]:[]))):[noteText(!model.osmOK?'OSM-kontroll misslyckades – öppna teknisk diagnostik.':model.osmPartial?'Ingen träff i de kontroller som lyckades. Övriga källor kunde inte kontrolleras.':'Ingen OSM-träff med matchande ID eller valda grillplats-/picknicktaggar inom radien.')]);if(items.filter(x=>x.kind==='exact').length>1)sections.osm.list.prepend(el('p',{class:'alert'},'Flera OSM-objekt delar identifierare. Kontrollera dubbletter och geometri manuellt.'));else if(items.length&&!items.some(x=>x.kind==='exact'))sections.osm.list.prepend(el('p',{class:'alert'},'Ingen säker ID-träff. Välj inte närmaste objekt automatiskt.'));stamp('osm',items.length);if(model.osmPartial)setStatus('osm',`${items.length} träffar · delvis kontrollerat`,'loading');if(!model.osmOK)setStatus('osm','Kunde inte kontrolleras','error');if(model.osmDiag?.length){sections.osm.list.prepend(el('details',{class:'smallprint',...(!model.osmOK||model.osmPartial||!items.some(i=>i.kind==='exact')?{open:'open'}:{})},el('summary',{},'Källor & teknisk diagnostik'),...model.osmDiag.map(d=>el('div',{},d)),el('div',{},'Förväntad tagg: ref:grillplatser.nu='+slug),el('div',{},link('https://overpass-turbo.eu/?Q='+encodeURIComponent(globalIDQuery(slug,model.wd.filter(i=>i.exact&&!i.conflict).map(i=>i.q))),'Testa exakt ID i Overpass Turbo'),...(model.p?[' · ',link('https://api.openstreetmap.org/api/0.6/map.json?bbox='+bbox(model.p,Math.min(model.r,500)).join(','),'OSM Map API (JSON)')]:[]))));}}
  const areaType=t=>t.boundary||t.leisure||t.landuse||t.natural||t.historic||'skyddat område';
  function renderAreas(){const names={inside:'Innehåller grillplatsen',boundary:'På / intill gränsen',outside:'Nära men utanför',unknown:'Geometri ofullständig – osäkert'};setList('area',model.areas.length?model.areas.map(a=>{const t=a.e.tags||{},refs=[...qids(t.wikidata).map(q=>link(WD+q,q+' '))];if(t['ref:NVRID'])refs.push(link('https://skyddadnatur.naturvardsverket.se/sknat/?nvrid='+encodeURIComponent(t['ref:NVRID']),'NVRID '+t['ref:NVRID']));return row(link(osmURL(a.e),t.name||osmKey(a.e)),null,el('p',{},pill(names[a.state],a.state==='inside'?'area':a.state==='unknown'?'candidate':''),pill(areaType(t)),pill(`gräns ${fmtDist(a.d)}`)),el('p',{class:'muted'},osmKey(a.e),' ',...refs));}):[noteText('Inga matchande ytor i OSM inom vald radie eller innehållande träffar via is_in.')]);stamp('area',model.areas.length);}
  function renderNotes(truncated){setList('notes',[...(truncated?[el('p',{class:'alert'},'API nådde 100 Notes i sökrutan. Resultatet kan vara ofullständigt; minska radien.')]:[]),...(model.notes.length?model.notes.map(n=>{const latest=n.comments.at(-1),first=n.comments[0];return row(link(OSM+'note/'+n.id,'Note #'+n.id),n.pos,el('p',{},pill(n.status==='open'?'Öppen':n.status==='closed'?'Stängd':n.status,n.status==='open'?'note':''),pill(fmtDist(n.d)),pill(n.date)),first?.text?el('p',{class:'comment'},first.text):null,latest&&latest!==first?el('p',{class:'comment'},`Senast ${latest.date||''}: ${latest.text||latest.action||''}`):null);}):[noteText('Inga synliga öppna eller stängda Notes inom sökradien.')]),el('p',{},link(OSM+`?lat=${model.p.lat}&lon=${model.p.lon}&zoom=18&layers=N`,'Öppna OSM med Notes'),' · ',link(OSM+`note/new?lat=${model.p.lat}&lon=${model.p.lon}#map=18/${model.p.lat}/${model.p.lon}`,'Skapa ny Note manuellt'))]);stamp('notes',model.notes.length);}
  async function audit(){requestLog.length=0;showLog();const id=++run;reload.disabled=true;const r=Number(radius.value)||250;const a=String(lat.value).trim().replace(',','.'),b=String(lon.value).trim().replace(',','.');let p=point(a,b);if((a||b)&&!p){coordText.textContent='Ogiltiga koordinater. Ange både latitud och longitud.';reload.disabled=false;return;}
    const manual=p&&(!sourcePoint||distance(p,sourcePoint)>.01);if(p)p={...p,source:manual?'Manuellt angiven position':sourcePoint?.source||'Manuellt angiven position'};tours.replaceChildren();model={p,r,siblings:[],wd:[],osm:[],areas:[],roads:[],notes:[]};for(const k of Object.keys(sections)){setStatus(k,'Hämtar…','loading');setList(k,[]);}coordText.textContent=p?`${p.source} · ${p.lat}, ${p.lon} · radie ${r} m`:'Koordinater saknas på sidan. Söker exakt P14728 först.';map.update(model,true);updateSummary();refreshExtras();
    const current=()=>id===run;async function task(k,work){try{await work();}catch(e){if(current())error(k,e);}finally{if(current()){map.update(model);updateSummary();}}}
    async function notesAndArea(){if(!model.p){for(const k of ['area','notes']){setStatus(k,'Ingen position');setList(k,[noteText('Ange koordinater och gör en ny kontroll.')]);}return;}const center=model.p;const nt=task('notes',async()=>{const result=await notesSearch(center,r);if(!current())return;model.notes=result.notes;model.notesOK=true;renderNotes(result.truncated);});const at=task('area',async()=>{const result=await overpass(areaQuery(center,r));if(!current())return;Object.assign(model,parseAreas(result,center,r),{areaOK:true});renderAreas();});await Promise.all([nt,at]);}
    const siblingsTask=task('siblings',async()=>{const result=await fetchNearby(document,slug,model.p,r);if(!current())return;model.siblings=result;renderSiblings();});
    // Query Wikidata first so exact QIDs can be used in the OSM identity query. Notes/areas start after the POI query to avoid simultaneous Overpass jobs.
    await task('wd',async()=>{const data=await wdSearch(slug,p,r);if(!current())return;model.wd=data;model.wdOK=true;if(!model.p){const exact=data.filter(x=>x.exact&&!x.conflict);if(exact.length===1&&exact[0].points.length===1){const c=exact[0].points[0];model.p={...c,source:`Wikidata ${exact[0].q} (reservposition, ej verifierad mot grillsidan)`};coordText.textContent=`${model.p.source} · ${c.lat}, ${c.lon} · radie ${r} m`;map.update(model,true);}}renderWD();renderTours();});
    if(!current())return;void renderCommons(current).catch(e=>{if(current())error("commons",e);});const exactQ=model.wd.filter(x=>x.exact&&!x.conflict).map(x=>x.q);await task('osm',async()=>{const result=await lookupOSM(slug,exactQ,model.p,r);if(!current())return;model.osmDiag=result.diag;model.osmPartial=result.partial;model.osm=result.elements.map(e=>{const pos=elementPoint(e),c=classify(e,slug,exactQ);return {e,pos,d:distance(model.p,pos),...c};}).sort((a,b)=>({exact:0,conflict:1,candidate:2}[a.kind]-{exact:0,conflict:1,candidate:2}[b.kind]||a.d-b.d));model.osmOK=result.ok;renderOSM();});if(!current())return;
    await Promise.all([notesAndArea(),siblingsTask]);if(current()){reload.disabled=false;refreshExtras();}
  }
})();
