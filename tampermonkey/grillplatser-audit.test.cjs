const {test} = require('node:test');
const assert = require('node:assert/strict');
const a=require('./grillplatser-audit.user.js');
const slug='Akalla-gard-grillplats-vaster', sibling='Akalla-gard-1', center={lat:59.411757,lon:17.913068};
const obj=(tags)=>({type:'node',id:3438823713,tags});
const poly=(a,b,c,d)=>[{lat:a,lon:b},{lat:a,lon:d},{lat:c,lon:d},{lat:c,lon:b},{lat:a,lon:b}];
test('current page path and canonical identifier',()=>{assert.equal(a.slugFromURL('https://grillplatser.nu/Grillplats/Visa/'+slug+'?x=1'),slug);assert.equal(a.normalizedID('https://grillplatser.nu/Grillplats/Visa/'+slug),slug);assert.equal(a.slugFromURL('https://example.org/Grillplats/Visa/'+slug),null);});
test('observed coordinate text, commas and invalid input',()=>{assert.deepEqual(a.parseCoordinateText('N 59.411757 E 17.913068'),center);assert.deepEqual(a.parseCoordinateText('N 59,411757 Ö 17,913068'),center);assert.equal(a.point('',17),null);assert.equal(a.parseCoordinateText('N 99.1 E 17.9'),null);});
test('both IDs agree',()=>assert.equal(a.classify(obj({'ref:grillplatser.nu':slug,wikidata:'Q121296284'}),slug,['Q121296284']).kind,'exact'));
test('an exact OSM ref is sufficient even with Wikidata unavailable',()=>assert.equal(a.classify(obj({'ref:grillplatser.nu':slug}),slug,[]).kind,'exact'));
test('other grill site ID is excluded from exact match despite nearby or identical QID',()=>assert.equal(a.classify(obj({'ref:grillplatser.nu':sibling,wikidata:'Q121296284'}),slug,['Q121296284']).kind,'conflict'));
test('another Wikidata QID on exact grill ID is a conflict',()=>assert.equal(a.classify(obj({'ref:grillplatser.nu':slug,wikidata:'Q222'}),slug,['Q121296284']).kind,'conflict'));
test('no automatic nearest-neighbour match',()=>assert.equal(a.classify(obj({leisure:'firepit'}),slug,['Q121296284']).kind,'candidate'));
test('WD parsing keeps distinct P14728 identities, handles absent coordinate and multiple values',()=>{const out=a.parseWD({results:{bindings:[{item:{value:'http://www.wikidata.org/entity/Q121296284'},ref:{value:slug},coord:{value:'Point(17.913068 59.411757)'}},{item:{value:'http://www.wikidata.org/entity/Q2'},ref:{value:sibling}},{item:{value:'http://www.wikidata.org/entity/Q121296284'},ref:{value:sibling}} ]}},slug);assert.equal(out.length,2);assert.equal(out[0].exact,true);assert.equal(out[0].conflict,true);assert.deepEqual(out[0].points,[center]);assert.equal(out[1].exact,false);});
test('exact and nearby query separated; area queries include containing areas and roads',()=>{assert.match(a.wdQuery(slug,center,250),/wdt:P14728/);assert.match(a.poiQuery(slug,['Q121296284'],center,250),/ref:grillplatser.nu/);assert.match(a.poiQuery(slug,['Q121296284'],center,250),/Q121296284/);assert.match(a.areaQuery(center,250),/is_in\(59.411757,17.913068\)/);assert.match(a.areaQuery(center,250),/\["highway"\]/);});
test('contains point in a closed way',()=>{const s=a.shape({type:'way',geometry:poly(59,17,60,18)});assert.equal(a.locationInShape(center,s),'inside');assert.equal(a.locationInShape({lat:60.5,lon:18.5},s),'outside');});
test('multipolygon fragments are assembled; holes excluded',()=>{const outer=poly(59,17,60,18),inner=poly(59.4,17.9,59.42,17.93);const s=a.shape({type:'relation',members:[{type:'way',role:'outer',geometry:outer.slice(0,3)},{type:'way',role:'outer',geometry:outer.slice(2).reverse()},{type:'way',role:'inner',geometry:inner}]});assert.equal(s.incomplete,false);assert.equal(a.locationInShape(center,s),'outside');assert.equal(a.locationInShape({lat:59.45,lon:17.95},s),'inside');});
test('incomplete polygon never claimed as containing',()=>{const s=a.shape({type:'relation',members:[{type:'way',role:'outer',geometry:poly(59,17,60,18).slice(0,3)}]});assert.equal(a.locationInShape(center,s),'unknown');});
test('closed and open Notes: circular radius, not rectangular bbox',()=>{const data={features:[{geometry:{coordinates:[17.913068,59.411757]},properties:{id:123,status:'open',comments:[]}},{geometry:{coordinates:[17.913068,59.412]},properties:{id:124,status:'closed',comments:[]}},{geometry:{coordinates:[17.93,59.43]},properties:{id:125,status:'open'}}]};const n=a.parseNotes(data,center,250);assert.deepEqual(n.notes.map(x=>x.id),['123','124']);});
test('API errors are not empty results',()=>{assert.throws(()=>a.readOSM({elements:[],remark:'runtime error'}));assert.throws(()=>a.parseWD({},slug));assert.throws(()=>a.parseNotes({},center,250));assert.deepEqual(a.readOSM({elements:[]}),[]);});
test('nearby distinct site records are selected, not merged',()=>{const one={href:'https://grillplatser.nu/Grillplats/Visa/'+sibling,textContent:'Akalla gård',querySelectorAll:()=>[]};const two={href:'https://grillplatser.nu/Grillplats/Visa/Husby-konsthall',textContent:'Husby konsthall',querySelectorAll:()=>[]};one.parentElement={textContent:'Akalla gård Grillplats 0.1 km bort',querySelectorAll:()=>[one]};two.parentElement={textContent:'Husby konsthall Grillplats 0.7 km bort',querySelectorAll:()=>[two]};const doc={querySelectorAll:()=>[one,two]};assert.deepEqual(a.nearbyRefs(doc,slug,250).map(x=>x.ref),[sibling]);});
const exactNode={type:'node',id:3438823713,lat:center.lat,lon:center.lon,tags:{'ref:grillplatser.nu':slug}};
const otherNode={type:'node',id:88,lat:center.lat+0.0001,lon:center.lon+0.0001,tags:{'ref:grillplatser.nu':sibling}};
test('direct map reads ref even without a grill tag or successful Wikidata search',()=>{const result=a.directMapPOIs({elements:[exactNode,otherNode,{type:'node',id:3,lat:center.lat,lon:center.lon,tags:{amenity:'bench'}}]},slug,[],center,250);assert.deepEqual(result.map(x=>x.id),[3438823713,88]);assert.equal(a.classify(result[0],slug,[]).kind,'exact');assert.equal(a.classify(result[1],slug,[]).kind,'conflict');});
test('direct Map API ways reconstruct approximate geometry from nodes',()=>{const result=a.directMapPOIs({elements:[{type:'node',id:1,lat:center.lat,lon:center.lon},{type:'node',id:2,lat:center.lat+.0001,lon:center.lon+.0001},{type:'way',id:3,nodes:[1,2],tags:{'ref:grillplatser.nu':slug}}]},slug,[],center,250);assert.equal(result.length,1);assert.equal(result[0].geometry.length,2);});
test('local exact ref bypasses global Overpass and direct map',async()=>{let calls=0;const out=await a.lookupOSM(slug,[],center,250,{op:async q=>{calls++;assert.ok(q.includes('(around:250,'));return [exactNode];},map:async()=>{throw Error('must not fetch');}});assert.equal(calls,1);assert.equal(out.elements[0].id,3438823713);assert.equal(out.ok,true);assert.equal(out.partial,false);assert.deepEqual(out.elements[0].auditSources,['Overpass lokal']);});
test('Overpass timeout does not hide an OSM Map API ref match',async()=>{let calls=0;const out=await a.lookupOSM(slug,[],center,250,{op:async()=>{calls++;throw Error('Timeout');},map:async(s,qs,p,r)=>{assert.equal(s,slug);assert.equal(r,250);return [exactNode,otherNode];}});assert.equal(calls,1);assert.equal(out.elements.length,2);assert.equal(out.ok,true);assert.equal(out.partial,false);assert.deepEqual(out.elements[0].auditSources,['OSM Map API']);assert.ok(out.diag.some(x=>x.includes('Timeout')));});
test('local zero matches, direct map rescues exact ID',async()=>{const out=await a.lookupOSM(slug,[],center,250,{op:async()=>[],map:async()=>[exactNode]});assert.equal(out.elements.length,1);assert.equal(out.scope.globalAttempted,false);});
test('local and direct zero trigger separate exact global query',async()=>{let calls=0;const out=await a.lookupOSM(slug,[],center,250,{op:async q=>{calls++;if(calls===1)return [otherNode];assert.ok(q.includes('ref:grillplatser.nu'));assert.ok(!q.includes('around:'));return [exactNode];},map:async()=>[otherNode]});assert.equal(out.elements.length,2);assert.equal(calls,2);assert.equal(out.scope.globalOK,true);assert.equal(out.partial,false);});
test('all OSM sources fail: not a missing-object result',async()=>{const bad=async()=>{throw Error('HTTP 429');};const out=await a.lookupOSM(slug,[],center,250,{op:bad,map:bad});assert.equal(out.ok,false);assert.equal(out.partial,true);assert.equal(out.elements.length,0);assert.ok(out.diag.some(x=>x.includes('429')));});
test('fallback scope bounded to 500m and partial if requested radius is larger',async()=>{const out=await a.lookupOSM(slug,[],center,1000,{op:async()=>{throw Error('Timeout');},map:async(s,qs,p,r)=>{assert.equal(r,500);return [exactNode];}});assert.equal(out.ok,true);assert.equal(out.partial,true);assert.equal(out.scope.scopedRadius,500);});
test('WD claims P11693, P10689 and P402 yield deduplicated clickable OSM links, not verified objects',()=>{const row={item:{value:'http://www.wikidata.org/entity/Q121296284'},ref:{value:slug},osmNode:{value:'3438823713'},osmWay:{value:'12'},osmRelation:{value:'99'}};const wd=a.parseWD({results:{bindings:[row,row]}},slug)[0];assert.equal(wd.osmRefs.length,3);const links=a.wdLinkDescriptors(wd);assert.equal(links[0].url,'https://www.wikidata.org/wiki/Q121296284');assert.equal(links[1].url,'https://www.openstreetmap.org/node/3438823713');assert.ok(links.slice(1).every(l=>l.label.includes('ej verifierat')));assert.match(a.wdQuery(slug,center,250),/wdt:P11693/);});
test('without WD OSM claims create only independent QID lookup link, never a fabricated OSM ID',()=>{const links=a.wdLinkDescriptors({q:'Q121296284',osmRefs:[]});assert.equal(links.length,2);assert.equal(links[1].url,'https://osm.wikidata.link/tagged/api/item/Q121296284');assert.deepEqual(a.wdLinkDescriptors({q:'invalid'}),[]);});

function sample(overrides){
  const row={item:{value:'http://www.wikidata.org/entity/Q129652935'},ref:{value:slug},...overrides};
  return a.parseWD({results:{bindings:[row,row]}},slug)[0];
}
test('Slite: novalue with PROV note is not a node, way remains valid',()=>{
  const item=sample({noNode:{value:'true'},osmWay:{value:'123'},noteProperty:{value:'P11693'},noteURL:{value:'https://www.openstreetmap.org/note/4398703'}});
  assert.deepEqual(a.osmStatus(item),['P11693 · inget värde','P402 · uppgift saknas']);
  assert.deepEqual(item.osmRefs.map(x=>x.type),['way']);
  assert.deepEqual(a.wdLinkDescriptors(item).filter(x=>x.kind==='note').map(x=>x.url),['https://www.openstreetmap.org/note/4398703']);
  assert.match(a.wdQuery(slug,center,250),/prov:wasDerivedFrom\/pr:P854/);
});
test('somevalue as bnode or skolem URI never produces a numeric link',()=>{
  const item=sample({osmNode:{type:'bnode',value:'123'},osmRelation:{type:'uri',value:'http://www.wikidata.org/.well-known/genid/abc'},noteProperty:{value:'P402'},noteURL:{value:'https://badopenstreetmap.org/note/42'}});
  assert.equal(item.osmRefs.length+item.noteRefs.length,0);
  assert.deepEqual(a.osmStatus(item),['P11693 · okänt värde','P10689 · uppgift saknas','P402 · okänt värde']);
});
test('408 then 200 logs both attempts without query parameters',async t=>{
  let count=0;
  t.after(()=>delete global.GM_xmlhttpRequest);
  global.GM_xmlhttpRequest=o=>o.onload({status:++count===1?408:200,responseText:'{}'});
  await a.requestJSON('https://overpass-api.de/api/interpreter?data=secret');
  assert.equal(count,2);
  assert.match(a.requestLog[0],/UTC .*GET .*2\/2 .*HTTP 200 .*ms/);
  assert.match(a.requestLog[2],/HTTP 408/);
  assert.ok(!a.requestLog.join('').includes('secret'));
});
test('429 and Retry-After stop retries',async t=>{
  let count=0;
  t.after(()=>delete global.GM_xmlhttpRequest);
  for(const status of [429,503]){
    global.GM_xmlhttpRequest=o=>{count++;o.onload({status,responseHeaders:status===503?'Retry-After: 60':''});};
    await assert.rejects(a.requestJSON('https://api.openstreetmap.org/api/0.6/map.json'),/HTTP/);
  }
  assert.equal(count,2);
});

test('Slite: current node and its PROV source remain separate',()=>{
  const item=sample({osmNode:{value:'14512501778'},noteProperty:{value:'P11693'},noteURL:{value:'https://www.openstreetmap.org/note/4398703'}});
  const links=a.wdLinkDescriptors(item);
  assert.equal(links.find(x=>x.kind==='osm').url,'https://www.openstreetmap.org/node/14512501778');
  assert.equal(links.find(x=>x.kind==='note').url,'https://www.openstreetmap.org/note/4398703');
  assert.equal(item.osmRefs.length,1);
});

const herrenas={poiId:67,urlId:'Herrenäs_Vindskydd',title:'Herrenäs Vindskydd',latitude:59.1159,longitude:12.18625,type:['ShelterWind','Firepit','Toilet','PicnicOther']};
test('Herrenäs has both types but one POI',()=>{
  const x=a.sweItem(herrenas);
  assert.deepEqual(x.types,['Vindskydd','Eldstad/grillplats']);
  assert.ok(x.url.endsWith('Herren%C3%A4s_Vindskydd'));
  assert.equal(a.stID('poi/Herren%C3%A4s_Vindskydd'),x.id);
  assert.equal(a.inRadius([x],x.pos,100).length,1);
  assert.equal(a.inRadius([x],center,1000).length,0);
});
test('Separate SweTrails types, removed and unrelated POIs',()=>{
  for(const type of ['ShelterWind','Firepit'])assert.equal(a.sweItem({...herrenas,type:[type]}).types.length,1);
  for(const type of [['NotExisting','Firepit'],['ShelterUnknown'],['PicnicOther']])assert.equal(a.sweItem({...herrenas,type}),null);
});
test('OSM filters bus stops, reads centres and refs',()=>{
  const elements=['lean_to','picnic_shelter','weather_shelter','public_transport'].map((s,i)=>({type:'way',id:i+1,center,tags:{amenity:'shelter',shelter_type:s,'ref:swetrails':'poi/Lovön_Vindskydd'}}));
  const result=a.shelterOSM({elements});
  assert.equal(result.length,3);assert.equal(result[0].st[0],'Lovön_Vindskydd');
  assert.throws(()=>a.shelterOSM({remark:'timeout'}));
});
test('WD shelter classes, no project-only or duplicate matches',()=>{
  const bindings=['Q1797440','Q96357537','Q832778'].map((type,i)=>({item:{value:i===2?'Q2':'Q1'},coord:{value:'Point(12 59)'},type:{value:type},st:{value:'Lovön_Vindskydd'}}));
  const found=a.shelterWD({results:{bindings}});
  assert.equal(found.length,1);assert.equal(found[0].types.length,2);
  assert.ok(a.shelterQuery(center,250).includes('wd:Q1797440'));
});
test('Wikidata P12428 never counts as OSM identity',()=>{
  const item=sample({sweID:{value:'Herrenäs_Vindskydd'}});
  assert.deepEqual(item.sweIDs,['Herrenäs_Vindskydd']);assert.equal(item.osmRefs.length,0);
});
test('Swedish paging, deduplication and cache hit',async t=>{
  let cache,calls=0;
  global.GM_getValue=()=>cache;global.GM_setValue=(k,v)=>cache=v;
  t.after(()=>{delete global.GM_getValue;delete global.GM_setValue});
  const get=async url=>{assert.ok(url.includes('language=sv'));return {items:[herrenas],page:calls++,totalPages:2}};
  for(let i=0;i<2;i++)assert.equal((await a.sweIndex(()=>true,()=>{},get,async()=>{})).length,1);
  assert.equal(calls,2);
});
test('disabled and aborted SweTrails fetches stop, partial index rejected',async()=>{
  let calls=0;
  const get=async()=>({page:calls++,items:[herrenas],totalPages:2});
  assert.equal(await a.sweIndex(()=>false,()=>{},get),null);assert.equal(calls,0);
  assert.equal(await a.sweIndex(()=>!calls,()=>{},get),null);assert.equal(calls,1);
  await assert.rejects(a.sweIndex(()=>true,()=>{},async()=>({items:[]})),/Ofullständigt/);
});

test('Round trip checks the requested OSM ID and both return links',async()=>{
  const item={q:'Q121296284',sweIDs:['Example']},ref={type:'node',id:'3438823713'};
  const tags={wikidata:item.q,'ref:grillplatser.nu':slug,'ref:swetrails':'poi/Example'};
  const v=await a.fetchReturn(ref,slug,item,async url=>{
    assert.equal(url,'https://api.openstreetmap.org/api/0.6/node/3438823713.json');
    return {elements:[{...ref,tags}]};
  });
  assert.equal(v.complete,true);assert.equal(v.swe,'samma ID');
  await assert.rejects(a.fetchReturn(ref,slug,item,async()=>({elements:[{...ref,id:42,tags}]})),/saknas/);
});
test('Missing link, contradicting ref, duplicate QID and API failure are distinct',async()=>{
  const i={q:'Q1',sweIDs:[]};
  const check=(ref,wd)=>a.checkReturn({tags:{'ref:grillplatser.nu':ref,wikidata:wd}},slug,i);
  assert.equal(check(slug,'').wd,'saknas');assert.equal(check(slug,'Q1;Q2').wd,'konflikt');
  assert.equal(check(slug+';other','Q1').gp,'konflikt');assert.equal(check('',i.q).complete,false);
  await assert.rejects(a.fetchReturn({type:'way',id:'1'},slug,i,async()=>{throw Error('HTTP 429')}),/429/);
});
