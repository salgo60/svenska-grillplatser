const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes=[],calls=[];
class Node{
 constructor(tag){this.tag=tag;this.children=[];nodes.push(this)}
 value='';clientWidth=700;clientHeight=400;classList={contains:()=>false,add(){},remove(){}};
 append(...a){this.children.push(...a)}
 prepend(...a){this.children.unshift(...a)}
 replaceChildren(...a){this.children=a}
 addEventListener(k,f){this[k]=f}
 setAttribute(k,v){this[k]=v}
 getContext(){return null}
 attachShadow(){return new Node('root')}
 get textContent(){return this.children.map(x=>typeof x==='string'?x:x.textContent).join('')}
 set textContent(t){this.children=[t]}
}
const document={body:new Node('body'),createElement:t=>new Node(t),createTextNode:t=>{let n=new Node('text');n.textContent=t;return n},querySelectorAll:()=>[],querySelector:()=>null,addEventListener(){}};
const window={};
window.GM_xmlhttpRequest=o=>{const reply=b=>queueMicrotask(()=>o.onload({status:200,responseText:JSON.stringify(b)}));if(o.url.includes('query.wikidata.org'))return reply({results:{bindings:[{item:{value:'http://www.wikidata.org/entity/Q121296284'},itemLabel:{value:'Akalla gård grillplats väster'},ref:{value:'Akalla-gard-grillplats-vaster'},osmNode:{value:'3438823713'},noWay:{value:'true'},noteProperty:{value:'P11693'},noteURL:{value:'https://www.openstreetmap.org/note/4398703'},coord:{value:'Point(17.913068 59.411757)'}},{item:{value:'http://www.wikidata.org/entity/Q2'},itemLabel:{value:'Akalla gård'},ref:{value:'Akalla-gard-1'},coord:{value:'Point(17.9147 59.4119)'}}]}});if(o.url.includes('notes.json'))return reply({features:[{geometry:{coordinates:[17.9132,59.4118]},properties:{id:123,status:'open',date_created:'2026-01-01',comments:[{text:'<img src=x onerror=alert(1)> Testanteckning'}]}}]});if(decodeURIComponent(o.data).includes('is_in'))return reply({elements:[{type:'way',id:10,tags:{leisure:'park',name:'Testpark'},geometry:[{lat:59.410,lon:17.910},{lat:59.410,lon:17.915},{lat:59.413,lon:17.915},{lat:59.413,lon:17.910},{lat:59.410,lon:17.910}]},{type:'way',id:11,tags:{highway:'residential'},geometry:[{lat:59.409,lon:17.9139},{lat:59.414,lon:17.9139}]}]});reply({elements:[{type:'node',id:3438823713,lat:59.411757,lon:17.913068,tags:{leisure:'firepit','ref:grillplatser.nu':'Akalla-gard-grillplats-vaster',wikidata:'Q121296284'}},{type:'node',id:99,lat:59.4119,lon:17.9147,tags:{leisure:'firepit','ref:grillplatser.nu':'Akalla-gard-1',wikidata:'Q2'}},{type:'node',id:100,lat:59.4118,lon:17.9133,tags:{leisure:'firepit'}}]});};
function GM_xmlhttpRequest(o){
 calls.push(o.url);
 const sendMedia=d=>o.onload({status:200,responseText:JSON.stringify(d)});
 const claim=value=>({rank:'normal',mainsnak:{datavalue:{value}}});
 if(o.url.includes('www.wikidata.org/w/'))return sendMedia({entities:{Q121296284:{claims:{P14728:[claim('Akalla-gard-grillplats-vaster')],P18:[claim('Foto.jpg'),claim('Foto2.jpg')]}}}});
 if(o.url.includes('commons.wikimedia.org/')){
   if(o.url.includes('wbgetentities'))return sendMedia({entities:{M101:{id:'M101',statements:{P180:[claim({id:'Q121296284'})]}},M102:{id:'M102',statements:{P180:[claim({id:'Q2'})]}}}});
   return sendMedia({query:{pages:[{pageid:101,title:'File:Foto.jpg'},{pageid:102,title:'File:Foto2.jpg'}]}});
 }
 const send=d=>o.onload({status:200,responseText:JSON.stringify(d)});
 if(o.url.includes('swetrails.com'))return send({page:0,totalPages:1,items:[{latitude:59.411757,longitude:17.913068,urlId:'Test',type:['ShelterWind','Firepit']}]});
 if(decodeURIComponent(o.url).includes('P31'))return send({results:{bindings:[{item:{value:'Q42'},coord:{value:'Point(17.913068 59.411757)'},type:{value:'Q1797440'}}]}});
 if(decodeURIComponent(o.url).includes('shelter_type'))return send({elements:[{type:'node',id:98,lat:59.411757,lon:17.913068,tags:{amenity:'shelter',shelter_type:'lean_to'}}]});
 return window.GM_xmlhttpRequest(o);
}
const url='https://grillplatser.nu/Grillplats/Visa/Akalla-gard-grillplats-vaster';
vm.runInNewContext(fs.readFileSync(__dirname+'/grillplatser-audit.user.js','utf8'),{window,document,Node,URL,location:new URL(url),ResizeObserver:class{observe(){}},requestAnimationFrame(){},GM_xmlhttpRequest,setTimeout,console});
const wait=()=>new Promise(r=>setImmediate(r));
(async()=>{
 const find=(tag,re)=>nodes.find(x=>x.tag===tag&&re.test(x.textContent));
 find('button',/Granska grillplats/).click();await wait();
 assert.ok(!calls.some(u=>/swetrails|shelter_type|P31/.test(u)));
 await find('button',/^Testa rundtur$/).click();
 assert.ok(find('div',/Båda returlänkarna stämmer/));
 const labels=nodes.filter(n=>n.tag==='label'&&/Vindskydd ·|SweTrails ·/.test(n.textContent));
 assert.equal(labels.length,3);
 for(const l of labels){let c=l.children[0];c.checked=true;c.change();await wait()}
 const root=nodes.find(x=>x.tag==='root');
 for(const word of ['Vindskydd · Eldstad/grillplats','lean_to','Q42'])assert.ok(root.textContent.includes(word),word);
 for(const l of labels){let c=l.children[0];c.checked=false;c.change()}
 assert.ok(!root.textContent.includes('Vindskydd · Eldstad/grillplats'));
 assert.ok(root.textContent.includes('P180 ✓'),root.textContent.slice(-1200));
 assert.equal(nodes.filter(n=>n.tag==='textarea').length,1);
 const check=find('label',/Jag har granskat/).children[0],out=nodes.find(n=>n.tag==='textarea');
 assert.ok(out.hidden);check.checked=true;check.change();assert.equal(out.value,'M102\tP180\tQ121296284');
 check.checked=false;check.change();assert.equal(out.value,'');
 console.log('PASS: Commons view, check and clear P180');
 console.log('PASS: off by default, roundtrip, 3 layers, hide');
})();
