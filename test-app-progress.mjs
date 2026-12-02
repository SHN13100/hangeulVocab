import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
class Element {
  constructor(tag='div'){this.tag=tag;this.children=[];this.value='';this.hidden=false;this.checked=false;this.disabled=false;this.textContent='';this.dataset={};this.handlers={};this.classList={add(){}};}
  append(...children){this.children.push(...children);} replaceChildren(...children){this.children=children;if(this.tag==='select')this.value='';}
  addEventListener(event,fn){this.handlers[event]=fn;} focus(){} scrollIntoView(){} setAttribute(k,v){this[k]=v;} removeAttribute(k){delete this[k];} hasChildNodes(){return this.children.length>0;}
  fire(event){return this.handlers[event]?.({preventDefault(){},target:this});}
}
const elements=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element(m[1]==='training-tense'?'select':'div')]));
const radios=[...html.matchAll(/name="mode" value="([^"]+)"/g)].map(m=>Object.assign(new Element('radio'),{value:m[1]}));
for(const radio of radios){
  let checked=false;
  Object.defineProperty(radio,'checked',{get:()=>checked,set:value=>{if(value)for(const other of radios)if(other!==radio)other.checked=false;checked=!!value;}});
}
radios[0].checked=true;
const tabs=['resources','dictionary','conjugation','revision','training','training-vocabulary','training-conjugation','stats'].map(tab=>Object.assign(new Element('button'),{dataset:{tab}}));
const $=id=>elements.get(id);const selectMode=value=>{radios.forEach(r=>r.checked=r.value===value);return radios.find(r=>r.checked).fire('change');};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{languages:['fr-FR']}});
globalThis.document={documentElement:{},getElementById:$,createElement:t=>new Element(t),createDocumentFragment:()=>new Element('fragment'),querySelector:q=>q.includes(':checked')?radios.find(r=>r.checked):radios.find(r=>q.includes(`value="${r.value}"`)),querySelectorAll:q=>q==='nav button'?tabs:q==='input[name=mode]'?radios:[]};
globalThis.location={pathname:'/kongbu/',search:'?class=1'};globalThis.confirm=()=>true;
const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
const vocabulary=[{id:2,l1:['apprendre'],l2:['배우다']},{id:5,l1:['écouter'],l2:['듣다']}];
const conjugations={temps:[{id:1,nom:'Présent'},{id:3,nom:'Futur'},{id:4,nom:'Vide'}],conjugaisons:[{wordId:2,temps:[{tempsId:1,l1:["j'apprends"],l2:['배워요']},{tempsId:3,l1:["j'apprendrai"],l2:['배울 거예요']}]},{wordId:5,temps:[]}]};
for(const w of vocabulary){w.classId=1;w.conjugable=true;}for(const t of conjugations.temps)t.classId=1;
const classes=[{id:1,name:'Coréen',l1:{name:'Français',code:'fr',ignoreCase:true,ignoreAccents:true},l2:{name:'Coréen',code:'ko',ignoreCase:true,ignoreAccents:false},features:{vocabulary:true,conjugation:true,revision:true}}];
globalThis.fetch=async url=>({ok:true,json:async()=>url.includes('/locales/')?JSON.parse(readFileSync(new URL(url,import.meta.url),'utf8')):url.includes('classes')?classes:url.includes('vocabulary')?vocabulary:url.includes('exclusions')?[]:url.includes('revision')?{categories:[],fiches:[]}:conjugations});
const settle=()=>new Promise(r=>setImmediate(r));const payload=()=>JSON.parse(storage.get("kongbu-progress:v1:/kongbu/:class:1"));


const current={version:3,classId:1,stats:{'2:l1:apprendre':{errors:3,streak:1},'5:l2:듣다':{errors:2,streak:0}},mode:'l1',activeTab:'training',trainingGroup:'vocabulary',quizOpen:true,conjugationStats:{'2/3:l1:apprendre':{errors:4,streak:1}},conjugationSessions:{},sessions:{l1:{scheduler:{version:2,queue:[{id:5,lang:'l1'}],pending:[],baseCount:1,last:2,position:1},current:{id:2,lang:'l1',variant:'apprendre'},answer:'wrong',result:{correct:false,points:3},correctCount:0,wrongCount:1}}};
const key='kongbu-progress:v1:/kongbu/:class:1';storage.set(key,JSON.stringify(current));
await import('./app.js?current-progress');await settle();await settle();
assert.equal($('prompt').textContent,'apprendre');assert.equal($('feedback').hidden,false);assert.equal($('prompt').lang,'fr');assert.equal($('answer').lang,'ko');
assert.equal(payload().version,3);assert.equal(payload().stats['2:l1:apprendre'].errors,3);assert.equal(payload().stats['2:l1:apprendre'].streak,1);assert.equal(payload().conjugationStats['2/3:l1:apprendre'].errors,4);
$('next').fire('click');assert.equal($('prompt').textContent,'écouter');assert.equal(payload().stats['2:l1:apprendre'].errors,3);
await import('./app.js?new-reload');await settle();await settle();assert.equal($('prompt').textContent,'écouter');assert.equal(payload().stats['2:l1:apprendre'].errors,3);
console.log('Reprise exacte de la sauvegarde actuelle : OK');

// The app normally navigates to a new document when switching classes. Test the
// independent boot in a mocked DOM; class 2 has no conjugation features.
classes.push({id:2,name:'Test libre',l1:{name:'toto',ignoreCase:true,ignoreAccents:false},l2:{name:'tata',ignoreCase:true,ignoreAccents:false},features:{vocabulary:true,conjugation:false,revision:false}});
vocabulary.push({id:99,classId:2,conjugable:false,l1:['France'],l2:['Paris']});
const before=storage.get('kongbu-progress:v1:/kongbu/:class:1');
const secondKey='kongbu-progress:v1:/kongbu/:class:2';const secondSaved={version:3,classId:2,stats:{'99:l1:France':{errors:2,streak:1}},mode:'l1',sessions:{},conjugationStats:{},conjugationSessions:{},activeTab:'dictionary',quizOpen:false};storage.set(secondKey,JSON.stringify(secondSaved));
location.search='?class=2';await import('./app.js?second-class');await settle();await settle();
const second=()=>JSON.parse(storage.get('kongbu-progress:v1:/kongbu/:class:2'));
assert.equal(second().classId,2);assert.deepEqual(second().stats,secondSaved.stats);assert.equal($('mode-label-l1').textContent,'toto → tata');assert.equal(tabs.find(b=>b.dataset.tab==='conjugation').hidden,true);
await $('start').fire('click');await settle();assert.equal($('prompt').textContent,'France');$('answer').value='Wrong';$('answer-form').fire('submit');assert.equal(second().stats['99:l1:France'].errors,3);assert.equal(storage.get('kongbu-progress:v1:/kongbu/:class:1'),before);
await import('./app.js?second-reload');await settle();await settle();assert.equal(second().stats['99:l1:France'].errors,3);
// A current export may be imported, but an unsupported version or other class may not.
const importFile=async data=>{const target=$('import-file');target.files=[{text:async()=>JSON.stringify(data)}];await target.fire('change');await settle();};
const saved=second(),savedRaw=storage.get(secondKey);
await importFile({...saved,version:2});assert.equal(storage.get(secondKey),savedRaw);
await importFile({...saved,classId:1});assert.equal(storage.get(secondKey),savedRaw);
await importFile({...saved,classId:undefined});assert.equal(storage.get(secondKey),savedRaw);
await importFile(saved);assert.deepEqual(second().stats,saved.stats);
console.log('Current format imports and rejection of unsupported formats or class IDs: OK');
// Homepage does not touch any progress and loads one complete data snapshot.
const snapshot=[...storage];const calls=[];const previousFetch=fetch;globalThis.fetch=async url=>{calls.push(url);return previousFetch(url);};location.search='';await import('./app.js?home');await settle();assert.deepEqual(calls,['./locales/fr.json','./data/classes.json','./data/vocabulary.json','./data/conjugations.json','./data/revision.json','./data/exclusions.json']);assert.deepEqual([...storage],snapshot);assert.equal($('class-list').children.length,2);
console.log('Deuxième classe et accueil : progression indépendante, fonctionnalités et noms libres : OK');
// Archived classes remain in the data catalog for integrity checks, but cannot be opened.
classes[1].archived=true;
location.search='?class=2';calls.length=0;await import('./app.js?archived');await settle();await settle();
assert.deepEqual(calls,['./locales/fr.json','./data/classes.json','./data/vocabulary.json','./data/conjugations.json','./data/revision.json','./data/exclusions.json']);assert.equal($('class-list').children.length,1);assert.deepEqual([...storage],snapshot);
console.log('Archived class excluded from picker and direct URL; progress untouched: OK');
