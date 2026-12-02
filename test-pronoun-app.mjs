import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
class Element {
  constructor(tag='div'){this.tag=tag;this.children=[];this.value='';this.hidden=false;this.checked=false;this.disabled=false;this.textContent='';this.dataset={};this.handlers={};this.classList={add(){}};}
  append(...children){this.children.push(...children);} replaceChildren(...children){this.children=children;if(this.tag==='select')this.value='';}
  addEventListener(event,fn){this.handlers[event]=fn;} focus(){} scrollIntoView(){} setAttribute(){} removeAttribute(){} hasChildNodes(){return this.children.length>0;}
  fire(event){return this.handlers[event]?.({preventDefault(){},target:this});}
}
const elements=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element(m[1]==='training-tense'?'select':'div')]));
const radios=[...html.matchAll(/name="mode" value="([^"]+)"/g)].map(m=>Object.assign(new Element('radio'),{value:m[1]}));
radios[0].checked=true;
const tabs=['dictionary','conjugation','training','stats'].map(tab=>Object.assign(new Element('button'),{dataset:{tab}}));
const $=id=>elements.get(id);const selectMode=value=>{radios.forEach(r=>r.checked=r.value===value);return radios.find(r=>r.checked).fire('change');};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{languages:['fr-FR']}});
globalThis.document={documentElement:{},getElementById:$,createElement:t=>new Element(t),createDocumentFragment:()=>new Element('fragment'),querySelector:q=>q.includes(':checked')?radios.find(r=>r.checked):radios.find(r=>q.includes(`value="${r.value}"`)),querySelectorAll:q=>q==='nav button'?tabs:q==='input[name=mode]'?radios:[]};
globalThis.location={pathname:'/kongbu/',search:'?class=1'};globalThis.confirm=()=>true;
const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
const vocabulary=[{id:2,l1:['apprendre'],l2:['배우다']},{id:5,l1:['écouter'],l2:['듣다']}];
const conjugations={groups:[{id:100,classId:1,nom:'Indicatif'},{id:101,classId:1,nom:'Groupe exclu'},{id:102,classId:1,nom:'Groupe vide'}],temps:[{id:1,nom:'Présent',groupId:100},{id:3,nom:'Futur'},{id:4,nom:'Vide',groupId:101,trainingExcluded:true}],conjugaisons:[{wordId:2,temps:[{tempsId:1,l1:["j'apprends","tu apprends","il apprend","nous apprenons", ""],l2:['배워요','배워요','배웁니다','','배우니']},{tempsId:3,l1:["j'apprendrai"],l2:['배울 거예요']}]},{wordId:5,temps:[]}]};
for(const w of vocabulary){w.classId=1;w.conjugable=true;}for(const t of conjugations.temps)t.classId=1;
const classes=[{id:1,name:'Coréen',conjugationByPronoun:true,l1:{name:'Français',code:'fr',ignoreCase:true,ignoreAccents:true},l2:{name:'Coréen',code:'ko',ignoreCase:true,ignoreAccents:false},features:{vocabulary:true,conjugation:true,revision:true}}];
let exclusions=[];
globalThis.fetch=async url=>({ok:true,json:async()=>url.includes('/locales/')?JSON.parse(readFileSync(new URL(url,import.meta.url),'utf8')):url.includes('classes')?classes:url.includes('vocabulary')?vocabulary:url.includes('exclusions')?exclusions:url.includes('revision')?{categories:[],fiches:[]}:conjugations});
const settle=()=>new Promise(r=>setImmediate(r));const payload=()=>JSON.parse([...storage.values()][0]);

await import('./app.js');await settle();await settle();
tabs.find(t=>t.dataset.tab==='training').fire('click');await selectMode('conj-tense');await settle();$('training-tense').value='1';await $('start').fire('click');await settle();
const expected={"j'apprends":'배워요','tu apprends':'배워요','il apprend':'배웁니다'};
const prompt=$('prompt').textContent;assert.ok(Object.hasOwn(expected,prompt));
$('answer').value=expected[prompt]==='배워요'?'배웁니다':'배워요';$('answer-form').fire('submit');
assert.equal(payload().conjugationStats[`2/1:l1:${prompt}`].errors,1);assert.equal(payload().conjugationSessions['conj-tense:1'].result.correct,false);assert.equal(payload().conjugationSessions['conj-tense:1'].pronounPairs,true);assert.match($('feedback').textContent,new RegExp(expected[prompt]));
tabs.find(t=>t.dataset.tab==='stats').fire('click');await settle();await settle();const row=$('conjugation-stats-list').children[0].children[0];assert.equal(row.children[0].textContent,prompt);assert.equal(row.children[1].textContent,expected[prompt]);
tabs.find(t=>t.dataset.tab==='conjugation').fire('click');await settle();await settle();const list=$('conjugation-results').children[0].children[0].children[1].children[1];const rows=list.children[0].children[1].children[0].children[1].children[0];assert.equal(rows.className,'conjugation-pronoun-pairs');assert.equal(rows.children.length,5);assert.equal(rows.children[3].children[0].textContent,'nous apprenons');assert.equal(rows.children[3].children[1].textContent,'—');assert.equal(rows.children[4].children[0].textContent,'—');assert.equal(rows.children[4].children[1].textContent,'배우니');
$('conjugation-search').value='nous apprenons';$('conjugation-search').fire('input');assert.equal($('conjugation-results').children[0].children.length,1);
console.log('Public app: paired validation, exact statistics, saved mode, row rendering, incomplete forms remain searchable: OK');

// Click Next through a single selected tense and its three distinct prompts.
tabs.find(t=>t.dataset.tab==='training').fire('click');await settle();
const visited=[ $('prompt').textContent ];
for(let i=0;i<8;i++){
  $('next').fire('click');const next=$('prompt').textContent;
  assert.ok(Object.hasOwn(expected,next));assert.notEqual(next,visited.at(-1));visited.push(next);
  $('answer').value=expected[next];$('answer-form').fire('submit');
  assert.equal(payload().conjugationSessions['conj-tense:1'].result.correct,true);
}
assert.equal(new Set(visited.slice(0,3)).size,3);
assert.equal(payload().conjugationSessions['conj-tense:1'].scheduler.version,3);
console.log('Public app: Next rotates all three pronouns without shuffling manually: OK');
