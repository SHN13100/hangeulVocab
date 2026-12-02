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
const conjugations={groups:[{id:100,classId:1,nom:'Indicatif'},{id:101,classId:1,nom:'Groupe exclu'},{id:102,classId:1,nom:'Groupe vide'}],temps:[{id:1,nom:'Présent',groupId:100},{id:3,nom:'Futur'},{id:4,nom:'Vide',groupId:101,trainingExcluded:true}],conjugaisons:[{wordId:2,temps:[{tempsId:1,l1:["j'apprends"],l2:['배워요']},{tempsId:3,l1:["j'apprendrai"],l2:['배울 거예요']}]},{wordId:5,temps:[]}]};
for(const w of vocabulary){w.classId=1;w.conjugable=true;}for(const t of conjugations.temps)t.classId=1;
const classes=[{id:1,name:'Coréen',l1:{name:'Français',code:'fr',ignoreCase:true,ignoreAccents:true},l2:{name:'Coréen',code:'ko',ignoreCase:true,ignoreAccents:false},features:{vocabulary:true,conjugation:true,revision:true}}];
let exclusions=[];
globalThis.fetch=async url=>({ok:true,json:async()=>url.includes('/locales/')?JSON.parse(readFileSync(new URL(url,import.meta.url),'utf8')):url.includes('classes')?classes:url.includes('vocabulary')?vocabulary:url.includes('exclusions')?exclusions:url.includes('revision')?{categories:[],fiches:[]}:conjugations});
const settle=()=>new Promise(r=>setImmediate(r));const payload=()=>JSON.parse([...storage.values()][0]);

await import('./app.js');await settle();await settle();
tabs.find(t=>t.dataset.tab==='training').fire('click');await selectMode('conj-tense');await settle();
const choices=$('training-tense').children;
assert.equal(choices.length,2);assert.equal(choices[0].tag,'optgroup');assert.equal(choices[0].label,'Indicatif');assert.equal(choices[0].children[0].value,'1');assert.equal(choices[1].tag,'option');assert.equal(choices[1].value,'3');
$('training-tense').value='1';await $('start').fire('click');await settle();
assert.equal($('quiz-tense').textContent,'Indicatif — Présent');assert.equal($('prompt').textContent,"j'apprends");$('answer').value='wrong';$('answer-form').fire('submit');assert.equal(payload().conjugationStats["2/1:l1:j'apprends"].errors,1);
tabs.find(t=>t.dataset.tab==='stats').fire('click');await settle();await settle();assert.match($('conjugation-stats-list').children[0].children[0].children[0].children[0].textContent,/Indicatif — Présent/);
tabs.find(t=>t.dataset.tab==='conjugation').fire('click');await settle();await settle();
const entry=$('conjugation-results').children[0].children[0];const group=entry.children[1];const list=group.children[1];assert.equal(list.children.length,2);assert.equal(list.children[0].className,'conjugation-category');assert.equal(list.children[0].children[0].textContent,'Indicatif');assert.equal(list.children[0].children[1].children[0].children[0].textContent,'Présent');assert.equal(list.children[1].className,'conjugation-tense');assert.equal(list.children[1].children[0].textContent,'Futur');
$('conjugation-search').value='배워요';$('conjugation-search').fire('input');assert.equal($('conjugation-results').children[0].children[0].children[1].children[1].children[0].open,true);
console.log('Grouped public resources, search, optgroup picker, excluded/empty groups, training and statistics: OK');
