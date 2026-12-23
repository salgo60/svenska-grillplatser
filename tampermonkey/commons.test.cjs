const {test}=require('node:test'), assert=require('node:assert/strict');
const {loadCommons,qsLine,mediaCheck,distance}=require('./grillplatser-audit.user.js');
const q='Q142903059',slug='Jagarkullen-vedforrad',mid='M199933162';
const claim=value=>({rank:'normal',mainsnak:{datavalue:{value}}});
const file={title:'File:Järvaleden Jägarkullen 2026 september 19-62.jpg',pageid:199933162,imageinfo:[{thumburl:'https://upload.wikimedia.org/test.jpg',extmetadata:{LicenseShortName:{value:'CC0'}}}]};
function setup({photo=true,match=true,fail='',category=false}={}){
 return async url=>{
  const u=new URL(url),p=u.searchParams,gen=p.get('generator');
  if(u.hostname==='www.wikidata.org')return {entities:{[q]:{claims:{P14728:[claim(slug)],P18:photo?[claim(file.title.slice(5))]:[],P373:category?[claim('Jägarkullen')]:[]}}}};
  if(fail&&[gen,p.get('action')].includes(fail))throw Error('HTTP 429');
  if(p.get('action')==='wbgetentities')return {entities:{[mid]:{id:mid,statements:{P180:[claim({id:'Q121434409'}),...(match?[claim({id:q})]:[])],P1259:[claim({latitude:59.423919,longitude:17.865411})],P571:[claim({time:'+2026-09-20T00:00:00Z',precision:11})]}}}};
  if(gen==='search'){assert.equal(p.get('gsrsearch'),'haswbstatement:P180='+q);if(!match)return {batchcomplete:true}}
  return {query:{pages:[file]}};
 };
}
const run=opts=>loadCommons(q,slug,setup(opts));
test('Jägarkullen · same M-ID via three paths, 4.7 m, no duplicate',async()=>{
 const {list,warnings,hasP18}=await run({category:true});assert.deepEqual(warnings,[]);assert.equal(list.length,1);
 const f=list[0];assert.equal(f.sources.size,3);assert.equal(f.date,'2026-09-20');assert.equal(f.license,'CC0');assert.equal(f.match,true);assert.equal(distance(f.camera,{lat:59.42388,lon:17.86538}).toFixed(1),'4.7');assert.equal(qsLine(f,q,hasP18),'');
});
test('P18 only',async()=>assert.equal(qsLine((await run({match:false})).list[0],q,true),mid+'\tP180\t'+q));
test('P180 only',async()=>assert.equal(qsLine((await run({photo:false})).list[0],q,false),q+'\tP18\t"'+file.title.slice(5)+'"'));
test('category only',async()=>assert.equal(qsLine((await run({photo:false,match:false,category:true})).list[0],q,false),''));
test('missing MediaInfo is not a negative',async()=>{const r=await run({fail:'wbgetentities'});assert.ok(r.warnings.length);assert.equal(qsLine(r.list[0],q,true),'')});
test('index failure retains P18, checks statements',async()=>{const r=await run({fail:'search'});assert.ok(r.warnings.length);assert.equal(r.list[0].match,true)});
test('different place ID rejected',()=>assert.rejects(loadCommons(q,'S-Sabysjon-SV-Jarvafaltet',setup()),/P14728/));
test('unknown value and deprecated',()=>{for(const entry of [{mainsnak:{snaktype:'somevalue'}},{...claim({id:q}),rank:'deprecated'}])assert.equal(qsLine({mid,sources:new Set(['P18']),...mediaCheck({statements:{P180:[entry]}},q)},q,true),'')});
test('unsafe file names',()=>assert.equal(qsLine({mid,match:true,title:'File:A"\nCREATE'},q,false),''));
